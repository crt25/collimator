/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { createHash } from "crypto";
import {
  APIRequestContext,
  Browser,
  Locator,
  Page,
  Request,
  Response,
} from "@playwright/test";
import { expect } from "../../helpers";
import { useAdminUser } from "../../authentication-helpers";
import { adminUser } from "../../setup/seeding/user";
import { createClass } from "../classes/class-management";
import { createSession } from "../sessions/session-management";
import { SessionListPageModel } from "../sessions/session-list-page-model";
import checkXPositionWithAssertion from "../sessions/tasks/scratch/check-x-position-with-assertion";
import { adminHeaders } from "./solve-submit-helpers";
import {
  createStoredTask,
  openCreateForm,
  openDetailForm,
  saveSuccess,
  unique,
} from "./task-form-fields-helpers";
import { TaskFormFieldsPageModel } from "./task-form-fields-page-model";
import {
  EditorSettings,
  editorStubHtml,
  EditorTest,
} from "./task-form-submit-stub-app";

export { saveSuccess, unique, createStoredTask };

export const fileRequiredText = "A task file is required before saving.";
export const saveErrorText =
  "An error occurred while saving the task. Try again later.";
export const genericErrorText =
  "An unexpected error occurred. Please try again later.";
export const inLessonWithStudentsText =
  "Cannot perform this action because the task is currently in use by one or more lessons or classes with students.";
export const otherUsersLessonText =
  "Cannot perform this action because the task is currently in use by one or more other users' lessons.";

export const tasksPath = "/api/v0/tasks";
export const taskPath = (id: number) => `${tasksPath}/${id}`;
export const solutionsPath = (id: number) =>
  `${tasksPath}/${id}/with-reference-solutions`;
export const downloadPath = (id: number) => `${tasksPath}/${id}/download`;

export const makeTests = (
  name: string,
  failed: number,
  passed: number,
): { failed: EditorTest[]; passed: EditorTest[] } => ({
  failed: Array.from({ length: failed }, (_, index) => ({
    identifier: `${name}-failed-${index}`,
    name: `${name} failed ${index}`,
    contextName: `${name} context`,
  })),
  passed: Array.from({ length: passed }, (_, index) => ({
    identifier: `${name}-passed-${index}`,
    name: `${name} passed ${index}`,
    contextName: `${name} context`,
  })),
});

/**
 * The editor the test controls: what it returns on `getTask` is read when its
 * document is served, so change `settings` before the modal is opened. `log`
 * holds every request the editor received, in order.
 */
export type Editor = {
  settings: EditorSettings;
  log: { method: string; useDefaultTask?: boolean; task?: string | null }[];
};

export const routeEditor = async (
  page: Page,
  settings: Partial<EditorSettings> = {},
): Promise<Editor> => {
  const editor: Editor = {
    settings: {
      taskContent: `task bytes ${Date.now()}`,
      solutionContent: `solution bytes ${Date.now()}`,
      passedTests: [],
      failedTests: [],
      ...settings,
    },
    log: [],
  };

  const serve = (route: Parameters<Parameters<Page["route"]>[1]>[0]) =>
    route.fulfill({
      contentType: "text/html",
      body: editorStubHtml(editor.settings),
    });

  await page.route("**/scratch/edit*", serve);
  await page.route("**/jupyter/lab/index.html*", serve);
  await page.route("**/__editor-log", async (route) => {
    editor.log.push(route.request().postDataJSON());
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: "{}",
    });
  });

  return editor;
};

/** Opens the editor of the form and saves what it returns into the form. */
export const saveFromEditor = async (form: TaskFormFieldsPageModel) => {
  await form.openEditTaskModal();
  await form.saveTask();
};

export const createFormWithFile = async (
  page: Page,
  baseURL: string,
  title: string,
  options: { settings?: Partial<EditorSettings> } = {},
) => {
  const editor = await routeEditor(page, options.settings);
  const form = await openCreateForm(page, baseURL);
  await form.inputs.title.fill(title);
  await form.inputs.description.fill(`${title} description`);
  await saveFromEditor(form);

  return { form, editor };
};

export const isRequest = (method: string, path: string) => (request: Request) =>
  request.method() === method && new URL(request.url()).pathname === path;

export const isResponse =
  (method: string, path: string) => (response: Response) =>
    isRequest(method, path)(response.request());

/** The text parts of a multipart request. */
export const textParts = (request: Request): Record<string, string> => {
  const body = request.postData() ?? "";
  const parts: Record<string, string> = {};

  for (const match of body.matchAll(
    /Content-Disposition: form-data; name="([^"]+)"\r?\n\r?\n([^\r\n]*)\r?\n/g,
  )) {
    parts[match[1]] = match[2];
  }

  return parts;
};

export const referenceSolutionsSent = (
  request: Request,
): { id: number | null; isInitial: boolean; tests: EditorTest[] }[] =>
  JSON.parse(textParts(request).referenceSolutions);

export const hash = (value: string | Buffer) =>
  createHash("sha256").update(value).digest("hex");

export type StoredSolution = {
  id: number;
  isInitial: boolean;
  fileText: string;
  fileHash: string;
  tests: { name: string; passed: boolean }[];
};

export const readStored = async (
  request: APIRequestContext,
  apiURL: string,
  taskId: number,
) => {
  const headers = adminHeaders();
  const task = await request.get(`${apiURL}${taskPath(taskId)}`, { headers });
  const withSolutions = await request.get(`${apiURL}${solutionsPath(taskId)}`, {
    headers,
  });
  const file = await request.get(`${apiURL}${downloadPath(taskId)}`, {
    headers,
  });
  expect(task.status()).toBe(200);
  expect(withSolutions.status()).toBe(200);
  expect(file.status()).toBe(200);

  const stored = await task.json();
  const solutions: StoredSolution[] = (
    await withSolutions.json()
  ).referenceSolutions.map(
    (solution: {
      id: number;
      isInitial: boolean;
      solution: string;
      tests: { name: string; passed: boolean }[];
    }) => ({
      id: solution.id,
      isInitial: solution.isInitial,
      fileText: Buffer.from(solution.solution, "base64").toString("utf-8"),
      fileHash: hash(Buffer.from(solution.solution, "base64")),
      tests: solution.tests.map(({ name, passed }) => ({ name, passed })),
    }),
  );

  return {
    task: stored as { title: string; type: string; isPublic: boolean },
    solutions,
    fileText: (await file.body()).toString("utf-8"),
    fileHash: hash(await file.body()),
  };
};

/** Adds a reference solution which is not the initial one, through the API. */
export const addReferenceSolution = async (
  request: APIRequestContext,
  apiURL: string,
  taskId: number,
  title: string,
) => {
  const before = await readStored(request, apiURL, taskId);
  const withSolutions = await (
    await request.get(`${apiURL}${solutionsPath(taskId)}`, {
      headers: adminHeaders(),
    })
  ).json();
  const solutions = withSolutions.referenceSolutions as {
    id: number;
    title: string;
    description: string;
    isInitial: boolean;
    solution: string;
  }[];
  const { template } = checkXPositionWithAssertion;

  const form = new FormData();
  form.append("title", before.task.title);
  form.append("description", withSolutions.description);
  form.append("type", before.task.type);
  form.append("isPublic", String(before.task.isPublic));
  form.append(
    "taskFile",
    new Blob([new Uint8Array(await template())]),
    "task.sb3",
  );
  form.append(
    "referenceSolutions",
    JSON.stringify([
      ...solutions.map((solution) => ({
        id: solution.id,
        title: solution.title,
        description: solution.description,
        isInitial: solution.isInitial,
        tests: [],
      })),
      { id: null, title, description: title, isInitial: false, tests: [] },
    ]),
  );
  for (const solution of solutions) {
    form.append(
      "referenceSolutionsFiles",
      new Blob([new Uint8Array(Buffer.from(solution.solution, "base64"))]),
      "solution.sb3",
    );
  }
  form.append(
    "referenceSolutionsFiles",
    new Blob([
      new Uint8Array(
        await checkXPositionWithAssertion.solutions.incorrect[0](),
      ),
    ]),
    "extra.sb3",
  );

  const response = await request.patch(`${apiURL}${taskPath(taskId)}`, {
    headers: adminHeaders(),
    multipart: form,
  });
  expect(response.status(), await response.text()).toBe(200);
};

export const openStoredTask = async (
  page: Page,
  baseURL: string,
  request: APIRequestContext,
  apiURL: string,
  options: { isPublic?: boolean; extraSolution?: boolean } = {},
) => {
  const title = unique("stored task");
  const taskId = await createStoredTask(request, apiURL, {
    title,
    description: "A stored description.",
    isPublic: options.isPublic,
  });

  if (options.extraSolution) {
    await addReferenceSolution(request, apiURL, taskId, "extra");
  }

  const form = await openDetailForm(page, baseURL, taskId);

  return { form, taskId, title };
};

/**
 * Answers the requests of the method to the path with the status, or drops the
 * connection. `times` limits how many requests are answered this way.
 */
export const failRequests = async (
  page: Page,
  method: string,
  path: string,
  how: { status: number; body?: Record<string, unknown> } | "abort",
  times = Infinity,
) => {
  let remaining = times;

  await page.route(
    (url) => url.pathname === path,
    (route) => {
      if (route.request().method() !== method || remaining <= 0) {
        return route.fallback();
      }
      remaining--;

      if (how === "abort") {
        return route.abort();
      }

      return route.fulfill({
        status: how.status,
        contentType: "application/json",
        headers: { "Access-Control-Allow-Origin": "*" },
        body: JSON.stringify(how.body ?? { message: "refused by the test" }),
      });
    },
  );
};

/** Lets the requests through only after `release` was called. */
export const holdRequests = async (
  page: Page,
  method: string,
  path: string,
): Promise<{ release: () => void }> => {
  let release = (): void => {};
  const held = new Promise<void>((resolve) => (release = resolve));

  await page.route(
    (url) => url.pathname === path,
    async (route) => {
      if (route.request().method() !== method) {
        return route.fallback();
      }
      await held;
      await route.continue();
    },
  );

  return { release };
};

/**
 * Toasts disappear on their own, so a retrying assertion would wait until a
 * wrong one is gone. This looks once: call it after something which shows that
 * the page has handled the action.
 */
export const expectNotShown = async (locator: Locator) => {
  expect(await locator.count()).toBe(0);
};

export const findTasks = async (
  request: APIRequestContext,
  apiURL: string,
  title: string,
): Promise<
  { id: number; title: string; isPublic: boolean; type: string }[]
> => {
  const response = await request.get(`${apiURL}${tasksPath}`, {
    headers: adminHeaders(),
  });
  expect(response.status()).toBe(200);
  const body = await response.json();
  const tasks = body as {
    id: number;
    title: string;
    isPublic: boolean;
    type: string;
  }[];

  return tasks.filter((found) => found.title === title);
};

/** A lesson of the admin with the given tasks, built through the UI. */
export const createLessonWithTasks = async (
  page: Page,
  baseURL: string,
  taskIds: number[],
  isAnonymous = true,
) => {
  const suffix = Date.now();
  const { id: classId } = await createClass(baseURL, page, {
    name: `submit class ${suffix}`,
    teacherId: adminUser.id,
  });
  const { id: sessionId } = await createSession(baseURL, page, {
    classId,
    name: `submit session ${suffix}`,
    description: "A description.",
    taskIds,
    isAnonymous,
  });

  await page.goto(`${baseURL}/class/${classId}/session`);
  const list = await SessionListPageModel.create(page);
  const link = await list.getSessionLink(sessionId);

  return { classId, sessionId, taskIds, link };
};

export const adminPage = async (browser: Browser) => {
  const context = await browser.newContext();
  await useAdminUser(context);

  return { context, page: await context.newPage() };
};
