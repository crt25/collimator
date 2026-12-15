import { Buffer } from "buffer";
import JSZip from "jszip";
import { ScratchCrtConfig } from "../types/scratch-vm-custom";
import type { Page } from "playwright/test";
import type { TestTask } from "./tasks";

// The requests the platform sends to the app and the task variants the pen
// tests need.

let fileIndex = 1000;

export type RpcMessage = {
  jsonrpc: string;
  id: number;
  method: string;
  result?: unknown;
  error?: string;
  params?: unknown;
};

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

export type Project = {
  targets: {
    name: string;
    costumes: { assetId: string; dataFormat: string; md5ext?: string }[];
    sounds?: { assetId: string; dataFormat: string }[];
    [key: string]: unknown;
  }[];
  extensions?: string[];
  [key: string]: unknown;
};

/**
 * A copy of an existing task with its files changed.
 * - `project` and `crt` change the parsed `project.json` and `crt.json`.
 * - `rawFiles` writes a file with the given text (to build a file that is not json).
 * - `removeFiles` deletes files, `renameFiles` moves them (old name to new name).
 */
export const changedTask = (
  base: TestTask,
  changes: {
    project?: (project: Project) => void;
    crt?: (crt: ScratchCrtConfig) => void;
    rawFiles?: Record<string, string>;
    removeFiles?: string[];
    renameFiles?: Record<string, string>;
  },
): TestTask => ({
  ...base,
  file: (async (): Promise<Buffer> => {
    const zip = await JSZip.loadAsync(await base.file);

    if (changes.project) {
      const project = JSON.parse(
        await zip.file("project.json")!.async("string"),
      ) as Project;
      changes.project(project);
      zip.file("project.json", JSON.stringify(project));
    }

    if (changes.crt) {
      const crt = JSON.parse(
        await zip.file("crt.json")!.async("string"),
      ) as ScratchCrtConfig;
      changes.crt(crt);
      zip.file("crt.json", JSON.stringify(crt));
    }

    for (const [name, content] of Object.entries(changes.rawFiles ?? {})) {
      zip.file(name, content);
    }

    for (const [from, to] of Object.entries(changes.renameFiles ?? {})) {
      const content = await zip.file(from)!.async("nodebuffer");
      zip.remove(from);
      zip.file(to, content);
    }

    for (const name of changes.removeFiles ?? []) {
      zip.remove(name);
    }

    return zip.generateAsync({ type: "nodebuffer" });
  })(),
});
