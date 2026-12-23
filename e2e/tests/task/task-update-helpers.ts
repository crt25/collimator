/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { APIRequestContext, Page, Request } from "@playwright/test";
import { expect } from "../../helpers";
import { adminHeaders } from "./solve-submit-helpers";
import {
  addReferenceSolution,
  createStoredTask,
  downloadPath,
  hash,
  solutionsPath,
  taskPath,
  tasksPath,
  unique,
} from "./task-form-submit-helpers";

export { downloadPath, hash, solutionsPath, taskPath, tasksPath, unique };

export type Part = { name: string; fileName?: string; body: Buffer };

/** The parts of a multipart request, in the order they were sent. */
export const multipartParts = (request: Request): Part[] => {
  const body = request.postDataBuffer();
  expect(body, "the request has a body").not.toBeNull();
  const content = body!;
  const lineEnd = content.indexOf("\r\n");
  const delimiter = content.subarray(0, lineEnd);
  const parts: Part[] = [];
  let position = 0;

  for (;;) {
    const start = position + delimiter.length;
    if (content.subarray(start, start + 2).toString() === "--") {
      break;
    }
    const next = content.indexOf(delimiter, start);
    if (next === -1) {
      break;
    }
    const chunk = content.subarray(start + 2, next - 2);
    const split = chunk.indexOf("\r\n\r\n");
    const head = chunk.subarray(0, split).toString();
    parts.push({
      name: /name="([^"]*)"/.exec(head)![1],
      fileName: /filename="([^"]*)"/.exec(head)?.[1],
      body: chunk.subarray(split + 4),
    });
    position = next;
  }

  return parts;
};

export type SentSolutionEntry = {
  id: number | null;
  title: string;
  description: string;
  isInitial: boolean;
};

/** What a task update sent, split by the fields of the form. */
export const sentUpdate = (request: Request) => {
  const parts = multipartParts(request);
  const text = (name: string): string | undefined =>
    parts
      .find((part) => part.name === name && part.fileName === undefined)
      ?.body.toString();
  const files = (name: string): Buffer[] =>
    parts.filter((part) => part.name === name).map((part) => part.body);

  return {
    names: parts.map((part) => part.name),
    text,
    taskFile: files("taskFile")[0],
    taskFiles: files("taskFile"),
    solutionFiles: files("referenceSolutionsFiles"),
    solutions: JSON.parse(
      text("referenceSolutions") ?? "[]",
    ) as SentSolutionEntry[],
  };
};

export const isGet = (path: string) => (request: Request) =>
  request.method() === "GET" && new URL(request.url()).pathname === path;

/**
 * Counts the GET requests which leave the page, per path. Read `count` after
 * something has shown that the page has handled the action.
 */
export const countGets = (page: Page, path: string): { count: number } => {
  const counter = { count: 0 };
  page.on("request", (request) => {
    if (isGet(path)(request)) {
      counter.count++;
    }
  });

  return counter;
};

/**
 * Holds the GET requests of the path while the gate is closed, and lets them
 * through when it is opened. Requests sent while it is open are not touched.
 */
export const gateGets = async (page: Page, path: string) => {
  let closed = false;
  let release: () => void = () => {};
  let opened: Promise<void> = Promise.resolve();
  const gate = { held: 0 };

  await page.route(
    (url) => url.pathname === path,
    async (route) => {
      if (route.request().method() !== "GET" || !closed) {
        return route.fallback();
      }
      gate.held++;
      await opened;
      await route.continue();
    },
  );

  return {
    gate,
    close: () => {
      closed = true;
      opened = new Promise<void>((resolve) => (release = resolve));
    },
    open: () => {
      closed = false;
      release();
    },
  };
};

export type StoredFiles = {
  title: string;
  description: string;
  type: string;
  isPublic: boolean;
  taskFile: Buffer;
  solutions: {
    id: number;
    title: string;
    description: string;
    isInitial: boolean;
    file: Buffer;
  }[];
};

/** The task as the admin reads it: fields, file and solutions with their bytes. */
export const readFiles = async (
  request: APIRequestContext,
  apiURL: string,
  taskId: number,
): Promise<StoredFiles> => {
  const headers = adminHeaders();
  const record = await request.get(`${apiURL}${solutionsPath(taskId)}`, {
    headers,
  });
  const file = await request.get(`${apiURL}${downloadPath(taskId)}`, {
    headers,
  });
  expect(record.status()).toBe(200);
  expect(file.status()).toBe(200);
  const stored = await record.json();

  return {
    title: stored.title,
    description: stored.description,
    type: stored.type,
    isPublic: stored.isPublic,
    taskFile: await file.body(),
    solutions: (
      stored.referenceSolutions as {
        id: number;
        title: string;
        description: string;
        isInitial: boolean;
        solution: string;
      }[]
    ).map((solution) => ({
      id: solution.id,
      title: solution.title,
      description: solution.description,
      isInitial: solution.isInitial,
      file: Buffer.from(solution.solution, "base64"),
    })),
  };
};

/**
 * Updates the stored task through the API as another client would, keeping
 * what is not given: a new task file, new bytes for solutions by id, a title.
 */
export const updateElsewhere = async (
  request: APIRequestContext,
  apiURL: string,
  taskId: number,
  changes: {
    title?: string;
    taskFile?: Buffer;
    solutionFiles?: Record<number, Buffer>;
  },
) => {
  const stored = await readFiles(request, apiURL, taskId);
  const form = new FormData();
  form.append("title", changes.title ?? stored.title);
  form.append("description", stored.description);
  form.append("type", stored.type);
  form.append("isPublic", String(stored.isPublic));
  form.append(
    "taskFile",
    new Blob([new Uint8Array(changes.taskFile ?? stored.taskFile)]),
    "task.sb3",
  );
  form.append(
    "referenceSolutions",
    JSON.stringify(
      stored.solutions.map((solution) => ({
        id: solution.id,
        title: solution.title,
        description: solution.description,
        isInitial: solution.isInitial,
        tests: [],
      })),
    ),
  );
  for (const solution of stored.solutions) {
    form.append(
      "referenceSolutionsFiles",
      new Blob([
        new Uint8Array(changes.solutionFiles?.[solution.id] ?? solution.file),
      ]),
      "solution.sb3",
    );
  }

  const response = await request.patch(`${apiURL}${taskPath(taskId)}`, {
    headers: adminHeaders(),
    multipart: form,
  });
  expect(response.status(), await response.text()).toBe(200);
};

/** The same bytes with one byte flipped: same size, other content. */
export const flipByte = (bytes: Buffer): Buffer => {
  const copy = Buffer.from(bytes);
  copy[copy.length - 1] = copy[copy.length - 1] ^ 0xff;

  return copy;
};

/**
 * A task through the API which has one solution and it is not the initial one.
 * The create refuses such a task, so it is made by an update which drops the
 * initial solution.
 */
export const createTaskWithoutInitial = async (
  request: APIRequestContext,
  apiURL: string,
): Promise<{ taskId: number; title: string; solutionId: number }> => {
  const title = unique("no initial task");
  const taskId = await createStoredTask(request, apiURL, {
    title,
    description: "A stored description.",
  });
  await addReferenceSolution(request, apiURL, taskId, "only extra");
  const stored = await readFiles(request, apiURL, taskId);
  const extra = stored.solutions.find((solution) => !solution.isInitial)!;

  const form = new FormData();
  form.append("title", stored.title);
  form.append("description", stored.description);
  form.append("type", stored.type);
  form.append("isPublic", String(stored.isPublic));
  form.append(
    "taskFile",
    new Blob([new Uint8Array(stored.taskFile)]),
    "task.sb3",
  );
  form.append(
    "referenceSolutions",
    JSON.stringify([
      {
        id: extra.id,
        title: extra.title,
        description: extra.description,
        isInitial: false,
        tests: [],
      },
    ]),
  );
  form.append(
    "referenceSolutionsFiles",
    new Blob([new Uint8Array(extra.file)]),
  );
  const response = await request.patch(`${apiURL}${taskPath(taskId)}`, {
    headers: adminHeaders(),
    multipart: form,
  });
  expect(response.status(), await response.text()).toBe(200);
  const after = await readFiles(request, apiURL, taskId);
  expect(after.solutions.map((solution) => solution.id)).toEqual([extra.id]);

  return { taskId, title, solutionId: extra.id };
};

/**
 * Comes back to the window until every path was requested again; a focus
 * shortly after the last request is not followed by a new one.
 */
export const refocusAll = async (page: Page, paths: string[]) => {
  await expect(async () => {
    const responses = paths.map((path) =>
      page.waitForResponse((response) => isGet(path)(response.request()), {
        timeout: 1000,
      }),
    );
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await Promise.all(responses);
  }).toPass();
};
