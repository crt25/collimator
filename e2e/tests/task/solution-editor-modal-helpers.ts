/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { APIRequestContext, Browser, Locator, Page } from "@playwright/test";
import { expect } from "../../helpers";
import { createAnonymousSubmission } from "../sessions/submission-management";
import { BridgeApp, routeBridgeApp } from "./embedded-app-bridge-helpers";
import {
  createStoredTaskWithSolutions,
  openReferenceSolutions,
  addEntry,
} from "./reference-solution-editing-helpers";
import {
  adminHeaders,
  Lesson,
  solutionWithAssertion,
  task,
} from "./solve-submit-helpers";
import { TaskFormReferenceSolutionsPageModel } from "./task-form-reference-solutions-page-model";

export { BridgeApp };

export const quitTitle = "Attention: you may lose your work!";
export const quitBody =
  "You are about to leave the task editing interface without saving. Are you sure this is what you want?";
export const quitButton = "Yes, I don't need to save.";

/** The dialog around the app and the buttons in it. */
export const modalLocators = (page: Page) => {
  const modal = page.getByTestId("task-modal");

  return {
    modal,
    frame: modal.locator("iframe"),
    reset: modal.getByTestId("reset-button"),
    import: modal.getByTestId("import-button"),
    export: modal.getByTestId("export-button"),
    cancel: modal.getByTestId("cancel-button"),
    save: modal.getByTestId("save-button"),
    question: page.getByTestId("confirmation-modal"),
    questionTitle: page.getByTestId("confirmation-modal").getByRole("heading"),
    questionBody: page.getByTestId("confirmation-modal").locator("p"),
    questionConfirm: page
      .getByTestId("confirmation-modal")
      .getByTestId("confirm-button"),
    questionCancel: page
      .getByTestId("confirmation-modal")
      .getByTestId("cancel-button"),
  };
};

export type PrepareOptions = {
  stored: boolean;
  /** How many stored entries the task has (default: one for a stored entry). */
  count?: number;
  /** Runs after the app is routed and before the page is opened. */
  before?: (app: BridgeApp) => void;
};

export type OpenedModal = ReturnType<typeof modalLocators> & {
  app: BridgeApp;
  model: TaskFormReferenceSolutionsPageModel;
  taskId: number;
  /** The id of the entry the modal is opened for. */
  id: number;
  /** What the stored entry holds, when it is a stored one. */
  content: string | null;
  /** All stored entries as shown on the page. */
  entries: { id: number; content: string }[];
  /** Opens the dialog of the entry (it must be closed). */
  open: () => Promise<void>;
};

/**
 * The reference solutions page of a task with the stand-in app routed before
 * the page is opened. With `stored` the entry has a file in the backend, else
 * it is a new one without a file.
 */
export const prepareModal = async (
  page: Page,
  baseURL: string,
  request: APIRequestContext,
  apiURL: string,
  options: PrepareOptions,
): Promise<OpenedModal> => {
  const app = await routeBridgeApp(page);
  options.before?.(app);
  const locators = modalLocators(page);
  const created = await createStoredTaskWithSolutions(
    request,
    apiURL,
    options.count ?? (options.stored ? 1 : 0),
  );
  const model = await openReferenceSolutions(
    page,
    baseURL,
    created.taskId,
    created.entries,
  );
  const id = options.stored ? created.entries[0].id : await addEntry(model);

  return {
    ...locators,
    app,
    model,
    taskId: created.taskId,
    id,
    content: options.stored ? created.entries[0].content : null,
    entries: created.entries,
    open: async () => {
      await model.getEditSolutionButton(id).click();
      await expect(locators.modal).toBeVisible();
    },
  };
};

/** The dialog opened and loaded: Save is enabled. */
export const openLoadedModal = async (
  page: Page,
  baseURL: string,
  request: APIRequestContext,
  apiURL: string,
  options: PrepareOptions = { stored: false },
): Promise<OpenedModal> => {
  const opened = await prepareModal(page, baseURL, request, apiURL, options);

  await opened.open();
  await expect(opened.save).toBeEnabled();

  return opened;
};

/** The toasts which are shown now. */
export const toasts = (page: Page): Locator =>
  page.locator('[data-scope="toast"][data-part="root"]');

/** Starts to choose a file in the chooser which the Import button opens. */
export const chooseFile = async (
  page: Page,
  opened: { import: Locator },
  file: { name: string; mimeType: string; buffer: Buffer },
) => {
  const chooser = page.waitForEvent("filechooser");
  await opened.import.click();
  await (await chooser).setFiles(file);
};

/**
 * A student whose stored work the teacher's page shows (made with the real app,
 * the backend analyses only real project files), and the page of that work with
 * the stand-in app routed. The inline app is document 0, the one of the dialog
 * which the expand button opens is document 1.
 */
export const openStudentSolution = async (
  browser: Browser,
  page: Page,
  request: APIRequestContext,
  apiURL: string,
  baseURL: string,
  lesson: Lesson,
): Promise<BridgeApp> => {
  const studentIds = async (): Promise<number[]> => {
    const analyses = await request.get(
      `${apiURL}/api/v0/classes/${lesson.classId}/sessions/${lesson.sessionId}/task/${lesson.taskIds[0]}/solutions/current-analyses`,
      { headers: adminHeaders() },
    );

    return (
      (await analyses.json()).studentAnalyses as { studentId: number }[]
    ).map((analysis) => analysis.studentId);
  };
  const before = await studentIds();
  await createAnonymousSubmission(browser, lesson.link, task, () =>
    solutionWithAssertion({ expected: "10", name: `viewed ${Date.now()}` }),
  );

  // the backend analyses the stored work after the upload
  let mine: number | undefined;
  await expect(async () => {
    mine = (await studentIds()).find((id) => !before.includes(id));
    expect(mine, "the student of the new work").toBeDefined();
  }).toPass({ timeout: 30_000 });

  const app = await routeBridgeApp(page);
  await page.goto(
    `${baseURL}/class/${lesson.classId}/session/${lesson.sessionId}/task/${lesson.taskIds[0]}/student/${mine}`,
  );
  await app.waitForRequests("loadSubmission", 1, 0);

  return app;
};

/** Presses the expand button of the inline app and waits for the dialog. */
export const expandApp = async (page: Page) => {
  await page.locator("iframe").locator("xpath=../../button").click();
  await expect(page.getByTestId("task-modal")).toBeVisible();
};
