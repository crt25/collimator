/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { APIRequestContext, Locator, Page } from "@playwright/test";
import { expect } from "../../helpers";
import { adminHeaders } from "./solve-submit-helpers";
import { TaskFormReferenceSolutionsPageModel } from "./task-form-reference-solutions-page-model";
import {
  isResponse,
  saveErrorText,
  saveSuccess,
  solutionsPath,
  taskPath,
} from "./task-form-submit-helpers";
import {
  addEntry,
  createStoredTaskWithSolutions,
  openEditor,
  openReferenceSolutions,
  removeButton,
  expectIds,
  routeSolveApp,
  saveInEditor,
  SolveApp,
  StoredEntry,
} from "./reference-solution-editing-helpers";

export {
  addEntry,
  createStoredTaskWithSolutions,
  openEditor,
  openReferenceSolutions,
  removeButton,
  expectIds,
  routeSolveApp,
  saveInEditor,
  isResponse,
  saveErrorText,
  saveSuccess,
  taskPath,
};
export type { SolveApp, StoredEntry };
export {
  captureSent,
  entryOf,
  filesRequired,
  makeSolveTests,
  titleRequired,
  descriptionRequired,
  unique,
  expectKnownDefect,
  openDirtyForm,
  dragEntry,
  modalOf,
} from "./reference-solution-editing-helpers";
export {
  adminPage,
  createLessonWithTasks,
  failRequests,
  holdRequests,
  hash,
  readStored,
} from "./task-form-submit-helpers";
export { countRequests } from "./task-form-fields-helpers";

export { adminHeaders };
export const duplicateText =
  "Duplicate reference solutions detected. Please ensure all reference solutions are unique.";
export const quitTitle = "Attention: you may lose your work!";

export type StoredReferenceSolution = {
  id: number;
  title: string;
  description: string;
  isInitial: boolean;
  fileText: string;
  tests: {
    identifier: string | null;
    name: string;
    contextName: string | null;
    passed: boolean;
  }[];
};

export type StoredTask = {
  title: string;
  description: string;
  type: string;
  isPublic: boolean;
  solutions: StoredReferenceSolution[];
};

/** The task as the admin reads it with its reference solutions. */
export const readStoredTask = async (
  request: APIRequestContext,
  apiURL: string,
  taskId: number,
): Promise<StoredTask> => {
  const response = await request.get(`${apiURL}${solutionsPath(taskId)}`, {
    headers: adminHeaders(),
  });
  expect(response.status()).toBe(200);
  const stored = await response.json();

  return {
    title: stored.title,
    description: stored.description,
    type: stored.type,
    isPublic: stored.isPublic,
    solutions: (
      stored.referenceSolutions as {
        id: number;
        title: string;
        description: string;
        isInitial: boolean;
        solution: string;
        tests: StoredReferenceSolution["tests"];
      }[]
    ).map((solution) => ({
      id: solution.id,
      title: solution.title,
      description: solution.description,
      isInitial: solution.isInitial,
      fileText: Buffer.from(solution.solution, "base64").toString("utf-8"),
      tests: solution.tests.map(
        ({ identifier, name, contextName, passed }) => ({
          identifier,
          name,
          contextName,
          passed,
        }),
      ),
    })),
  };
};

/** The stored solutions which are not the initial one, ordered by title. */
export const readExtraSolutions = async (
  request: APIRequestContext,
  apiURL: string,
  taskId: number,
): Promise<StoredReferenceSolution[]> =>
  (await readStoredTask(request, apiURL, taskId)).solutions
    .filter((solution) => !solution.isInitial)
    .sort((a, b) => a.title.localeCompare(b.title));

/**
 * Adds an entry with the stand-in editor: the title and the description are
 * typed, the editor is opened and saved with the content (and the tests) the
 * stand-in answers with at that moment. Returns the id of the entry.
 */
export const addCreatedEntry = async (
  page: Page,
  model: TaskFormReferenceSolutionsPageModel,
  app: SolveApp,
  entry: {
    title: string;
    description?: string;
    content: string;
    failedTests?: SolveApp["settings"]["failedTests"];
    passedTests?: SolveApp["settings"]["passedTests"];
  },
): Promise<number> => {
  const id = await addEntry(model);

  await model.fillReferenceSolution(id, {
    title: entry.title,
    description: entry.description ?? `${entry.title} description`,
  });
  app.settings.content = entry.content;
  app.settings.failedTests = entry.failedTests ?? [];
  app.settings.passedTests = entry.passedTests ?? [];
  await openEditor(page, model, id);
  await saveInEditor(page);
  await expect(model.getEditSolutionButton(id)).toHaveText(
    "Edit reference solution in external application",
  );

  return id;
};

/** Clicks Save and returns the response of the save request. */
export const save = async (
  page: Page,
  model: TaskFormReferenceSolutionsPageModel,
  taskId: number,
) => {
  const response = page.waitForResponse(isResponse("PATCH", taskPath(taskId)));
  await model.submitButton.click();

  return response;
};

/** The task with its solutions, opened as the stored task of a test. */
export const openStoredSolutions = async (
  page: Page,
  baseURL: string,
  request: APIRequestContext,
  apiURL: string,
  count: number,
) => {
  const stored = await createStoredTaskWithSolutions(request, apiURL, count);
  const model = await openReferenceSolutions(
    page,
    baseURL,
    stored.taskId,
    stored.entries,
  );

  return { model, ...stored };
};

/**
 * Opens a task with `count` stored entries and removes the last one shown, so
 * that the form is dirty. Typing alone does not make the form dirty (known
 * defect, see the tests of the editing of the entries).
 */
export const openFormWithRemoval = async (
  page: Page,
  baseURL: string,
  request: APIRequestContext,
  apiURL: string,
  count: number,
) => {
  const opened = await openStoredSolutions(
    page,
    baseURL,
    request,
    apiURL,
    count + 1,
  );
  const kept = opened.entries.slice(0, count);
  const removed = opened.entries[count];

  await removeButton(page, removed.id).click();
  await expectIds(
    opened.model,
    kept.map((entry) => entry.id),
  );
  await expect(opened.model.submitButton).toBeEnabled();

  return { ...opened, kept, removed };
};

/** The link of the breadcrumb which leaves the form. */
export const tasksLink = (page: Page): Locator =>
  page.getByRole("link", { name: "Tasks" });

export const question = (page: Page): Locator =>
  page.getByTestId("confirmation-modal");

/** The error texts of the form which are not empty. */
export const errorTexts = (page: Page): Locator =>
  page
    .getByTestId("task-reference-solutions-form")
    .locator('[data-part="error-text"]')
    .filter({ hasText: /\S/ });
