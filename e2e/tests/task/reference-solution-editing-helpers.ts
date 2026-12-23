/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { APIRequestContext, Locator, Page } from "@playwright/test";
import { expect } from "../../helpers";
import checkXPositionWithAssertion from "../sessions/tasks/scratch/check-x-position-with-assertion";
import { adminHeaders } from "./solve-submit-helpers";
import { captureSent, Sent, SentSolution } from "./task-editor-dialogs-helpers";
import { TaskFormReferenceSolutionsPageModel } from "./task-form-reference-solutions-page-model";
import { taskPath, unique } from "./task-form-submit-helpers";
import {
  SolveBehaviour,
  SolveSettings,
  solveStubHtml,
  SolveTest,
} from "./reference-solution-editing-stub-app";

export { captureSent, unique, taskPath };
export { expectKnownDefect } from "./task-form-fields-helpers";
export type { Sent, SentSolution };

export const titleRequired = "Title is a required field";
export const descriptionRequired = "Description is a required field";
export const filesRequired =
  "Please create a reference solution in the external application for each entry before saving.";
export const createButtonText =
  "Create reference solution in external application";
export const editButtonText = "Edit reference solution in external application";

export type StoredEntry = {
  id: number;
  title: string;
  description: string;
  content: string;
};

/**
 * Creates a task through the API with the initial solution and the given
 * reference solutions. Every solution gets a file of its own (the backend
 * rejects equal files), and the ids are read back from the backend.
 */
export const createStoredTaskWithSolutions = async (
  request: APIRequestContext,
  apiURL: string,
  count: number,
  options: { prefix?: string } = {},
): Promise<{ taskId: number; title: string; entries: StoredEntry[] }> => {
  const title = unique("reference task");
  const prefix = options.prefix ?? "entry";
  const stamp = Date.now();
  const wanted = Array.from({ length: count }, (_, index) => ({
    title: `${prefix} ${index + 1} title ${stamp}`,
    description: `${prefix} ${index + 1} description ${stamp}`,
    content: `${prefix} ${index + 1} file ${stamp}`,
  }));

  const form = new FormData();
  form.append("title", title);
  form.append("description", "A stored description.");
  form.append("type", "SCRATCH");
  form.append("isPublic", "false");
  form.append(
    "taskFile",
    new Blob([new Uint8Array(await checkXPositionWithAssertion.template())], {
      type: checkXPositionWithAssertion.mimeType.template,
    }),
    "task.sb3",
  );
  form.append(
    "referenceSolutions",
    JSON.stringify([
      { title: "initial", description: "initial", isInitial: true, tests: [] },
      ...wanted.map((entry) => ({
        title: entry.title,
        description: entry.description,
        isInitial: false,
        tests: [],
      })),
    ]),
  );
  form.append(
    "referenceSolutionsFiles",
    new Blob(
      [
        new Uint8Array(
          await checkXPositionWithAssertion.solutions.correct[0](),
        ),
      ],
      { type: checkXPositionWithAssertion.mimeType.solution },
    ),
    "solution.sb3",
  );
  for (const entry of wanted) {
    form.append(
      "referenceSolutionsFiles",
      new Blob([entry.content], { type: "application/json" }),
      "solution.json",
    );
  }

  const response = await request.post(`${apiURL}/api/v0/tasks`, {
    headers: adminHeaders(),
    multipart: form,
  });
  expect(response.status(), await response.text()).toBe(201);
  const taskId: number = (await response.json()).id;

  const stored = await (
    await request.get(`${apiURL}${taskPath(taskId)}/with-reference-solutions`, {
      headers: adminHeaders(),
    })
  ).json();
  const entries: StoredEntry[] = (
    stored.referenceSolutions as {
      id: number;
      title: string;
      description: string;
      isInitial: boolean;
      solution: string;
    }[]
  )
    .filter((solution) => !solution.isInitial)
    .map((solution) => ({
      id: solution.id,
      title: solution.title,
      description: solution.description,
      content: Buffer.from(solution.solution, "base64").toString("utf-8"),
    }));

  expect(entries).toHaveLength(count);

  return { taskId, title, entries };
};

export const referenceSolutionsPath = (taskId: number) =>
  `/task/${taskId}/reference-solutions`;

/**
 * Opens the page of the task and waits until its form is there. The backend
 * hands the stored entries out in an order which differs between requests, so
 * when the stored entries are given they are put in place into the order the
 * page shows them in (the page does not sort them).
 */
export const openReferenceSolutions = async (
  page: Page,
  baseURL: string,
  taskId: number,
  entries?: { id: number }[],
) => {
  await page.goto(`${baseURL}${referenceSolutionsPath(taskId)}`);
  const model = await TaskFormReferenceSolutionsPageModel.create(page);

  if (entries) {
    await expect
      .poll(async () => (await model.getAllSolutionsIds()).length)
      .toBe(entries.length);
    const shown = await model.getAllSolutionsIds();
    entries.sort((a, b) => shown.indexOf(a.id) - shown.indexOf(b.id));
  }

  return model;
};

/** The ids of the entries shown, in the order shown, with retries. */
export const expectIds = (
  model: TaskFormReferenceSolutionsPageModel,
  ids: number[],
) => expect.poll(() => model.getAllSolutionsIds()).toEqual(ids);

export const entryOf = (page: Page, id: number): Locator =>
  page.getByTestId(`solution-${id}`);

export const removeButton = (page: Page, id: number): Locator =>
  page.getByTestId(`remove-task-${id}`);

export const saveInput = (model: TaskFormReferenceSolutionsPageModel) =>
  model.submitButton;

/** Clicks Add and returns the id of the entry that was appended. */
export const addEntry = async (
  model: TaskFormReferenceSolutionsPageModel,
): Promise<number> => {
  const before = await model.getAllSolutionsIds();
  await model.addReferenceSolution();
  await expect
    .poll(async () => (await model.getAllSolutionsIds()).length)
    .toBe(before.length + 1);

  return (await model.lastSolutionId()) as number;
};

/**
 * Drags the entry onto the other one with the mouse in small steps (the sensor
 * of the list starts a drag after 5 pixels). The entry is taken at its title
 * label, where no input takes the press.
 */
export const dragEntry = async (page: Page, fromId: number, toId: number) => {
  // the entries are tall: show all of them, a mouse outside the page does nothing
  await page.setViewportSize({
    width: page.viewportSize()?.width ?? 1280,
    height: 2400,
  });
  const handle = page.getByTestId(`reference-solution-${fromId}-title`);
  const target = entryOf(page, toId);
  // the layout follows the new size before the positions are read
  await expect(handle).toBeInViewport();
  await expect(target).toBeInViewport();
  const from = await handle.boundingBox();
  const to = await target.boundingBox();

  if (!from || !to) {
    throw new Error("the entries have no position");
  }

  const startX = from.x + from.width / 2;
  const startY = from.y + from.height / 2;
  const movesUp = to.y < from.y;
  const endY = movesUp ? to.y + 10 : to.y + to.height - 10;

  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(startX, startY + (movesUp ? -10 : 10), { steps: 5 });
  await page.mouse.move(startX, endY, { steps: 30 });
  await page.mouse.up();
};

export type SolveApp = {
  settings: SolveSettings;
  log: SolveEntry[];
  entries: (method: string) => SolveEntry[];
  behave: (behaviour: SolveBehaviour) => void;
};

export type SolveEntry = {
  documentId: string;
  method: string;
  language?: string;
  task?: string | null;
  taskHash?: string | null;
  submission?: string | null;
  submissionHash?: string | null;
  submissionType?: string | null;
};

/** Serves the stand-in solve app in place of the real one for the page. */
export const routeSolveApp = async (
  page: Page,
  settings: Partial<SolveSettings> = {},
): Promise<SolveApp> => {
  const app: SolveApp = {
    settings: {
      behaviour: "ok",
      content: `modal content ${Date.now()}`,
      passedTests: [],
      failedTests: [],
      ...settings,
    },
    log: [],
    entries: (method) => app.log.filter((entry) => entry.method === method),
    behave: (behaviour) => {
      app.settings.behaviour = behaviour;
    },
  };

  await page.route("**/scratch/solve*", (route) =>
    route.fulfill({ contentType: "text/html", body: solveStubHtml }),
  );
  await page.route("**/__solve-log", async (route) => {
    app.log.push(route.request().postDataJSON());
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: "{}",
    });
  });
  await page.route("**/__solve-settings", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(app.settings),
    }),
  );

  return app;
};

export const modalOf = (page: Page) => ({
  modal: page.getByTestId("task-modal"),
  save: page.getByTestId("task-modal").getByTestId("save-button"),
  cancel: page.getByTestId("task-modal").getByTestId("cancel-button"),
  confirm: page.getByTestId("confirm-button"),
});

/** Opens the editor of the entry and waits until the stand-in has loaded it. */
export const openEditor = async (
  page: Page,
  model: TaskFormReferenceSolutionsPageModel,
  id: number,
) => {
  const modal = modalOf(page);
  await model.getEditSolutionButton(id).click();
  await expect(modal.modal).toBeVisible();
  await expect(modal.save).toBeEnabled();

  return modal;
};

/** Saves in the open editor and waits until it is closed. */
export const saveInEditor = async (page: Page) => {
  const modal = modalOf(page);
  await modal.save.click();
  await expect(modal.modal).toHaveCount(0);
};

export const makeSolveTests = (
  name: string,
  failed: number,
  passed: number,
): { failed: SolveTest[]; passed: SolveTest[] } => ({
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
 * A page with the stored entries of a task, made dirty by removing one more
 * entry which was stored after them. Typing into a stored entry does not
 * enable Save by itself (see the tests of the list), so the tests of Save and
 * of the validation start from a form which is dirty for another reason.
 */
export const openDirtyForm = async (
  page: Page,
  baseURL: string,
  request: APIRequestContext,
  apiURL: string,
  count: number,
) => {
  const stored = await createStoredTaskWithSolutions(
    request,
    apiURL,
    count + 1,
  );
  const model = await openReferenceSolutions(
    page,
    baseURL,
    stored.taskId,
    stored.entries,
  );
  const entries = stored.entries.slice(0, count);
  const removed = stored.entries[count];

  await removeButton(page, removed.id).click();
  await expectIds(
    model,
    entries.map((entry) => entry.id),
  );
  await expect(model.submitButton).toBeEnabled();

  return { model, entries, taskId: stored.taskId };
};

/** The ids of the stored entries (without the initial one) as the backend lists them. */
export const readStoredOrder = async (
  request: APIRequestContext,
  apiURL: string,
  taskId: number,
): Promise<number[]> => {
  const stored = await (
    await request.get(`${apiURL}${taskPath(taskId)}/with-reference-solutions`, {
      headers: adminHeaders(),
    })
  ).json();

  return (stored.referenceSolutions as { id: number; isInitial: boolean }[])
    .filter((solution) => !solution.isInitial)
    .map((solution) => solution.id);
};

/**
 * Opens the editor right after a drag. The list swallows a click for a moment
 * after a drop, so the click is repeated until the editor shows.
 */
export const openEditorAfterDrag = async (
  page: Page,
  model: TaskFormReferenceSolutionsPageModel,
  id: number,
) => {
  const modal = modalOf(page);

  await expect(async () => {
    if (!(await modal.modal.isVisible())) {
      await model.getEditSolutionButton(id).click();
    }
    await expect(modal.modal).toBeVisible({ timeout: 1500 });
  }).toPass();
  await expect(modal.save).toBeEnabled();

  return modal;
};
