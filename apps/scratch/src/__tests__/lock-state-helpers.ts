import { Buffer } from "buffer";
import JSZip from "jszip";
import { ScratchCrtConfig } from "../types/scratch-vm-custom";
import { ScratchEditorPage } from "./page-objects/scratch-editor";
import tasks from "./tasks";
import type { MockMessageEvent } from "./mock-message-event";
import type { Locator, Page } from "playwright/test";

declare global {
  interface Window {
    MockMessageEvent: typeof MockMessageEvent;
    postedMessages: { message: unknown; options: unknown }[];
  }
}

type Variables = { [id: string]: [string, unknown] };

export interface TaskParts {
  /** variables per target name, as in project.json: id -> [name, value] */
  variables?: { [targetName: string]: Variables };
  /** lists per target name, as in project.json: id -> [name, items] */
  lists?: { [targetName: string]: Variables };
  /** the task to start from, the assertion task has the assertions extension */
  base?: "test" | "assertion";
  /** stage monitors, as in project.json */
  monitors?: object[];
  /** names of targets whose own blocks are removed first, so that added ones overlap nothing */
  emptyTargets?: string[];
  /** blocks per target name, added to the ones of the task */
  blocks?: { [targetName: string]: { [blockId: string]: unknown } };
  /** the content of crt.json, or a string to write it as it is. undefined removes the file */
  crt?: object | string | null;
}

/** The test task with variables, lists and a crt.json of our choice. */
export const buildTask = async ({
  variables = {},
  lists = {},
  blocks = {},
  emptyTargets = [],
  base = "test",
  monitors,
  crt,
}: TaskParts): Promise<Buffer> => {
  const zip = await JSZip.loadAsync(
    await (base === "assertion" ? tasks.assertionTask : tasks.testTask).file,
  );
  const project = JSON.parse(await zip.file("project.json")!.async("string"));
  const target = (
    name: string,
  ): { variables: object; lists: object; blocks: object } =>
    project.targets.find((t: { name: string }) => t.name === name);

  for (const [name, vars] of Object.entries(variables)) {
    target(name).variables = { ...target(name).variables, ...vars };
  }

  for (const [name, items] of Object.entries(lists)) {
    target(name).lists = { ...target(name).lists, ...items };
  }

  for (const name of emptyTargets) {
    target(name).blocks = {};
  }

  for (const [name, targetBlocks] of Object.entries(blocks)) {
    Object.assign(target(name).blocks, targetBlocks);
  }

  if (monitors) {
    project.monitors = monitors;
  }

  zip.file("project.json", JSON.stringify(project));

  if (crt === null) {
    zip.remove("crt.json");
  } else if (crt !== undefined) {
    // getTask runs the project and waits for the assertions, at most the execution time
    zip.file(
      "crt.json",
      typeof crt === "string"
        ? crt
        : JSON.stringify({ maximumExecutionTimeInMs: 3000, ...crt }),
    );
  }

  return zip.generateAsync({ type: "nodebuffer" });
};

let counter = 0;
let rpcId = 100;

type Answer = { error?: string; result?: unknown };

/** Sends loadTask or loadSubmission and resolves with the answer of the app. */
const sendLoad = async (
  page: Page,
  method: "loadTask" | "loadSubmission",
  task: Buffer,
  submission?: string,
): Promise<Answer> => {
  const id = rpcId++;
  const url = `https://example.com/lock-state-${counter++}.sb3`;

  await page.route(url, (route) =>
    route.fulfill({
      body: task,
      contentType: "application/x.scratch.sb3",
      status: 200,
    }),
  );

  await page.evaluate(
    async ({ url, id, method, submission }) => {
      const task = await fetch(url).then((response) => response.blob());

      window.dispatchEvent(
        new window.MockMessageEvent(window.parent, {
          id,
          method,
          params: {
            task,
            language: "en",
            ...(submission === undefined
              ? {}
              : { submission: new Blob([submission]) }),
          },
        }),
      );
    },
    { url, id, method, submission },
  );

  const handle = await page.waitForFunction(
    (id) =>
      window.postedMessages.find(
        (m) => (m.message as { id?: number }).id === id,
      ),
    id,
  );

  return (await handle.jsonValue())!.message as Answer;
};

/** Sends loadTask with the given file. Resolves with the response of the app. */
export const loadTaskFile = (page: Page, file: Buffer): Promise<Answer> =>
  sendLoad(page, "loadTask", file);

/** Asks the app for the task (what "Save" sends to the backend) and returns the saved zip. */
export const getSavedTaskZip = async (
  page: Page,
  timeoutMs = 20_000,
): Promise<JSZip> => {
  const id = rpcId++;

  await page.evaluate((id) => {
    window.dispatchEvent(
      new window.MockMessageEvent(window.parent, { id, method: "getTask" }),
    );
  }, id);

  // the Blob does not survive the serialization of the message, so it is read in the page
  const base64 = await page.evaluate(
    async ({ id, timeoutMs }) => {
      const deadline = Date.now() + timeoutMs;

      const answer = await new Promise<{
        error?: string;
        result?: { file: Blob };
      }>((resolve, reject) => {
        const poll = (): void => {
          const message = window.postedMessages.find(
            (m) => (m.message as { id?: number }).id === id,
          )?.message as { error?: string; result?: { file: Blob } } | undefined;

          if (message) {
            resolve(message);
          } else if (Date.now() > deadline) {
            reject(
              new Error(`getTask was not answered within ${timeoutMs} ms`),
            );
          } else {
            setTimeout(poll, 50);
          }
        };

        poll();
      });

      if (!answer.result) {
        throw new Error(`getTask failed: ${JSON.stringify(answer.error)}`);
      }

      const bytes = new Uint8Array(await answer.result.file.arrayBuffer());
      let binary = "";
      bytes.forEach((b) => (binary += String.fromCharCode(b)));
      return btoa(binary);
    },
    { id, timeoutMs },
  );

  return JSZip.loadAsync(Buffer.from(base64, "base64"));
};

/** The crt.json of the saved task. */
export const getSavedCrtConfig = async (
  page: Page,
  timeoutMs?: number,
): Promise<ScratchCrtConfig> =>
  JSON.parse(
    await (await getSavedTaskZip(page, timeoutMs))
      .file("crt.json")!
      .async("string"),
  );

/** The project.json of the saved task. */
export const getSavedProject = async (
  page: Page,
): Promise<{
  targets: {
    name: string;
    variables: { [id: string]: [string, unknown] };
    lists: { [id: string]: [string, unknown[]] };
  }[];
}> =>
  JSON.parse(
    await (await getSavedTaskZip(page)).file("project.json")!.async("string"),
  );

/** A top level "set (variable) to 0" block. */
export const setVariableBlock = (
  variableName: string,
  variableId: string,
  y = 100,
): object => ({
  opcode: "data_setvariableto",
  next: null,
  parent: null,
  inputs: { VALUE: [1, [10, "0"]] },
  fields: { VARIABLE: [variableName, variableId] },
  shadow: false,
  topLevel: true,
  x: 150,
  y,
});

/** Sends loadSubmission with a task and a submission (a project.json string). Resolves with the answer. */
export const loadSubmissionFile = (
  page: Page,
  task: Buffer,
  submission: string,
): Promise<Answer> => sendLoad(page, "loadSubmission", task, submission);

/** Opens /edit or /solve with the parent window mocked, ready for loadTask. */
export const openRoute = async (
  page: Page,
  baseURL: string,
  route: "edit" | "solve",
): Promise<void> => {
  await page.addInitScript(() => {
    window.postedMessages = [];
    // @ts-expect-error - we mock the parent window
    window.parent = {
      postMessage: (message: unknown, options: unknown): void => {
        window.postedMessages.push({ message, options });
      },
    };
  });
  await page.goto(`${baseURL}/${route}`);
  await page.waitForSelector(ScratchEditorPage.zoomResetButtonSelector);
  await page.addStyleTag({ content: "nextjs-portal { display: none; }" });
};

/** The project.json of a task with extra blocks on a target: what a student saved as a submission. */
export const submissionWithBlocks = async (
  task: Buffer,
  targetName: string,
  blocks: { [blockId: string]: unknown },
): Promise<string> => {
  const zip = await JSZip.loadAsync(task);
  const project = JSON.parse(await zip.file("project.json")!.async("string"));
  const target = project.targets.find(
    (t: { name: string }) => t.name === targetName,
  );

  Object.assign(target.blocks, blocks);

  return JSON.stringify(project);
};

/** A top level variable reporter. */
export const variableReporterBlock = (
  variableName: string,
  variableId: string,
  y = 100,
): object => ({
  opcode: "data_variable",
  next: null,
  parent: null,
  inputs: {},
  fields: { VARIABLE: [variableName, variableId] },
  shadow: false,
  topLevel: true,
  x: 150,
  y,
});

/** Opens the Variables category of the palette. */
export const openVariablesCategory = async (page: Page): Promise<void> => {
  await page
    .locator("[class*='scratchCategoryMenuItem']")
    .filter({ hasText: "Variables" })
    .first()
    .click();
};

/** The reporter of a variable or list in the palette. */
export const paletteReporter = (page: Page, variableId: string): Locator =>
  page.locator(`g.blocklyDraggable[data-id='${variableId}']`);

/** The lock button on the reporter of a variable or list in the palette. */
export const lockButton = (page: Page, variableId: string): Locator =>
  paletteReporter(page, variableId).locator("g.variable-lock-button");
