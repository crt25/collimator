import { Buffer } from "buffer";
import JSZip from "jszip";
import type { Page } from "playwright/test";

export type RpcMessage = {
  jsonrpc: string;
  id: number;
  method: string;
  result?: unknown;
  error?: string;
  params?: unknown;
};

let fileIndex = 1000;

/** Sends one request to the app, as the platform would, and waits for the response with the same id and method. */
export const sendRpc = async (
  pwPage: Page,
  request: { id: number; method: string; params?: unknown },
): Promise<RpcMessage> => {
  await pwPage.evaluate((request) => {
    window.dispatchEvent(new window.MockMessageEvent(window.parent, request));
  }, request);

  return waitForResponse(pwPage, request.id, request.method);
};

/** Waits for the response of the app to a request: the message with the same id and method. */
export const waitForResponse = async (
  pwPage: Page,
  id: number,
  method: string,
): Promise<RpcMessage> => {
  await pwPage.waitForFunction(
    ({ id, method }) =>
      window.postedMessages.some((m) => {
        const message = m.message as { id?: number; method?: string };

        return message.id === id && message.method === method;
      }),
    { id, method },
  );

  return pwPage.evaluate(
    ({ id, method }) =>
      window.postedMessages.find((m) => {
        const message = m.message as { id?: number; method?: string };

        return message.id === id && message.method === method;
      })!.message as RpcMessage,
    { id, method },
  );
};

/**
 * Sends a task to the app as the platform does: the zip is served from a fake url, fetched into a
 * blob inside the page, and sent with the given method and parameters next to the blob.
 * `helpers.loadTask` does the same with fixed parameters.
 */
export const sendTask = async (
  pwPage: Page,
  file: Buffer | Promise<Buffer>,
  options: {
    method?: "loadTask" | "importTask";
    params?: Record<string, unknown>;
    id?: number;
    /** send the request without a task, as the platform does to open the default task */
    omitTask?: boolean;
  } = {},
): Promise<RpcMessage> => {
  const {
    method = "loadTask",
    params = {},
    id = 0,
    omitTask = false,
  } = options;
  const url = `https://example.com/rpc-${(fileIndex += 1)}.sb3`;
  const body = await file;

  await pwPage.route(url, (route) =>
    route.fulfill({
      body,
      contentType: "application/x.scratch.sb3",
      status: 200,
    }),
  );

  await pwPage.evaluate(
    async ({ url, id, method, params, omitTask }) => {
      const task = omitTask
        ? undefined
        : await fetch(url).then((response) => response.blob());

      window.dispatchEvent(
        new window.MockMessageEvent(window.parent, {
          id,
          method,
          params: { ...(task ? { task } : {}), language: "en", ...params },
        }),
      );
    },
    { url, id, method, params, omitTask },
  );

  return waitForResponse(pwPage, id, method);
};

/** The app-initiated messages posted so far with the given method. */
export const countPosted = (pwPage: Page, method: string): Promise<number> =>
  pwPage.evaluate(
    (method) =>
      window.postedMessages.filter(
        (m) => (m.message as { method?: string }).method === method,
      ).length,
    method,
  );

/** Waits until the app has posted at least `count` messages with the given method (events it starts itself). */
export const waitForPostedCount = (
  pwPage: Page,
  method: string,
  count: number,
): Promise<unknown> =>
  pwPage.waitForFunction(
    ({ method, count }) =>
      window.postedMessages.filter(
        (m) => (m.message as { method?: string }).method === method,
      ).length >= count,
    { method, count },
  );

/** The `params.locale` of every task-started activity posted so far, in order. */
export const taskStartedLocales = (pwPage: Page): Promise<string[]> =>
  pwPage.evaluate(() =>
    window.postedMessages
      .filter(
        (m) => (m.message as { method?: string }).method === "postTaskStarted",
      )
      .map((m) => (m.message as { params: { locale: string } }).params.locale),
  );

/** Asks the app to export the task and returns the exported zip. */
export const exportedZip = async (pwPage: Page, id: number): Promise<JSZip> => {
  const response = await sendRpc(pwPage, { id, method: "exportTask" });

  if (response.error !== undefined) {
    throw new Error(`exportTask failed: ${response.error}`);
  }

  return JSZip.loadAsync(await postedBlobBytes(pwPage, id, "exportTask"));
};

/** The bytes of the `result.file` blob of a message the app posted. A blob does not survive the trip from the page, so it is read inside the page. */
export const postedBlobBytes = async (
  pwPage: Page,
  id: number,
  method: string,
): Promise<Buffer> => {
  const bytes = await pwPage.evaluate(
    async ({ id, method }) => {
      const posted = window.postedMessages.find((m) => {
        const message = m.message as { id?: number; method?: string };

        return message.id === id && message.method === method;
      })!.message as { result: { file: Blob } };

      return Array.from(new Uint8Array(await posted.result.file.arrayBuffer()));
    },
    { id, method },
  );

  return Buffer.from(bytes);
};

/** Asks the app to export the task and returns the `crt.json` inside the exported zip. */
export const exportedCrtConfig = async (
  pwPage: Page,
  id: number,
): Promise<Record<string, unknown>> => {
  const zip = await exportedZip(pwPage, id);

  return JSON.parse(await zip.file("crt.json")!.async("string")) as Record<
    string,
    unknown
  >;
};

/** The project of the `result.file` of a submission the app posted: a json text, not a zip. */
export const submittedProject = async (
  pwPage: Page,
  id: number,
): Promise<{
  targets: {
    name: string;
    x?: number;
    blocks: Record<string, { opcode: string }>;
  }[];
}> =>
  JSON.parse(
    (await postedBlobBytes(pwPage, id, "getSubmission")).toString("utf-8"),
  );

/**
 * Sends a submission over a task, as the platform does to show a student's work: the zip of the
 * task is served from a fake url, the submission is the project json of a getSubmission result.
 */
export const sendSubmission = async (
  pwPage: Page,
  taskFile: Buffer | Promise<Buffer>,
  submissionJson: string,
  options: { id?: number; subTaskId?: string } = {},
): Promise<RpcMessage> => {
  const { id = 0, subTaskId } = options;
  const url = `https://example.com/rpc-${(fileIndex += 1)}.sb3`;
  const body = await taskFile;

  await pwPage.route(url, (route) =>
    route.fulfill({
      body,
      contentType: "application/x.scratch.sb3",
      status: 200,
    }),
  );

  await pwPage.evaluate(
    async ({ url, id, submissionJson, subTaskId }) => {
      const task = await fetch(url).then((response) => response.blob());
      const submission = new Blob([submissionJson], {
        type: "application/json",
      });

      window.dispatchEvent(
        new window.MockMessageEvent(window.parent, {
          id,
          method: "loadSubmission",
          params: { task, submission, language: "en", subTaskId },
        }),
      );
    },
    { url, id, submissionJson, subTaskId },
  );

  return waitForResponse(pwPage, id, "loadSubmission");
};
