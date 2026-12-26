/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { APIRequestContext, Browser, Locator, Page } from "@playwright/test";
import { expect } from "../../helpers";
import { useAdminUser } from "../../authentication-helpers";
import { BridgeApp, routeBridgeApp } from "./embedded-app-bridge-helpers";
import {
  adminHeaders,
  joinAsStudent,
  Lesson,
  solutionWithAssertion,
} from "./solve-submit-helpers";
import {
  nicknameOf,
  readyForNextSubmit,
  solutionPath,
  submitRealSolution,
} from "./submission-list-helpers";
import { taskFilePath } from "./solve-load-helpers";
import {
  getSolutionsControllerDownloadOneV0Url,
  getSolutionsControllerFindCurrentAnalysesV0Url,
} from "@/api/collimator/generated/endpoints/solutions/solutions";

export const noSolutionText = "No solution found.";
export const loadErrorText =
  "An error occurred while loading this content. Please try again later.";
export const unreachableText =
  "The server could not be reached. Please check your internet connection and try again.";

/** A student whose work the backend has stored and analysed. */
export type StoredStudent = {
  studentId: number;
  nickname: string;
  hash: string;
  /** The bytes of the stored file as the backend serves them. */
  text: string;
  /** The name of the assertion in the project: it is drawn by the app. */
  name: string;
};

type Analysis = {
  studentId: number;
  solutionHash: string;
  isLatest: boolean;
};

/** The analyses of the task as the backend answers the teacher's page. */
export const analysesOf = async (
  request: APIRequestContext,
  apiURL: string,
  lesson: Lesson,
  taskId = lesson.taskIds[0],
): Promise<Analysis[]> => {
  const response = await request.get(
    `${apiURL}${getSolutionsControllerFindCurrentAnalysesV0Url(lesson.classId, lesson.sessionId, taskId)}`,
    { headers: adminHeaders() },
  );

  if (!response.ok()) {
    return [];
  }

  return (await response.json()).studentAnalyses as Analysis[];
};

/** Waits until the backend has analysed the file as the latest of the student. */
export const waitForLatestAnalysis = (
  request: APIRequestContext,
  apiURL: string,
  lesson: Lesson,
  studentId: number,
  hash: string,
  taskId = lesson.taskIds[0],
) =>
  expect
    .poll(
      async () =>
        (await analysesOf(request, apiURL, lesson, taskId)).some(
          (analysis) =>
            analysis.studentId === studentId &&
            analysis.solutionHash === hash &&
            analysis.isLatest,
        ),
      {
        message: "the backend did not analyse the solution",
        timeout: 30_000,
      },
    )
    .toBe(true);

/** The bytes of a stored solution, as text (the same way the app reads them). */
export const storedText = async (
  request: APIRequestContext,
  apiURL: string,
  lesson: Lesson,
  hash: string,
  taskId = lesson.taskIds[0],
): Promise<string> => {
  const response = await request.get(
    `${apiURL}${getSolutionsControllerDownloadOneV0Url(lesson.classId, lesson.sessionId, taskId, hash)}`,
    { headers: adminHeaders() },
  );
  expect(response.status()).toBe(200);

  return response.text();
};

/** The bytes of the file of the task, as text. */
export const taskText = async (
  request: APIRequestContext,
  apiURL: string,
  taskId: number,
): Promise<string> => {
  const response = await request.get(`${apiURL}${taskFilePath(taskId)}`, {
    headers: adminHeaders(),
  });
  expect(response.status()).toBe(200);

  return response.text();
};

/** A name which no other test uses. */
export const uniqueName = (label: string): string =>
  `${label} ${Date.now()} ${Math.random().toString(36).slice(2, 6)}`;

/** A passing project whose assertion has this name. */
export const solutionNamed = (name: string): Promise<Buffer> =>
  solutionWithAssertion({ expected: "10", name });

/** A file which no other test stores: its name is made unique. */
export const uniqueSolution = (label: string): Promise<Buffer> =>
  solutionNamed(uniqueName(label));

/** What a student page shows about the work which was just stored. */
export const describeStored = async (
  request: APIRequestContext,
  apiURL: string,
  lesson: Lesson,
  page: Page,
  stored: { studentId: number; hash: string },
  name: string,
): Promise<StoredStudent> => {
  await waitForLatestAnalysis(
    request,
    apiURL,
    lesson,
    stored.studentId,
    stored.hash,
  );

  return {
    ...stored,
    name,
    nickname: await nicknameOf(page),
    text: await storedText(request, apiURL, lesson, stored.hash),
  };
};

/**
 * A new anonymous student who submits the file with the real app (the backend
 * analyses only real project files). The page of the student stays open.
 */
export const submitAsNewStudent = async (
  browser: Browser,
  lesson: Lesson,
  solution: Buffer,
): Promise<{ page: Page; studentId: number; hash: string }> => {
  const page = await joinAsStudent(browser, lesson);
  const stored = await submitRealSolution(page, lesson, solution);

  return { page, ...stored };
};

/** Stores work of a new student and waits for its analysis; closes the student. */
export const storeStudent = async (
  browser: Browser,
  request: APIRequestContext,
  apiURL: string,
  lesson: Lesson,
): Promise<StoredStudent> => {
  const name = uniqueName("stored");
  const { page, ...stored } = await submitAsNewStudent(
    browser,
    lesson,
    await solutionNamed(name),
  );
  const described = await describeStored(
    request,
    apiURL,
    lesson,
    page,
    stored,
    name,
  );
  await page.context().close();

  return described;
};

/** The next submission of a student who is still on the page. */
export const submitAgain = async (
  page: Page,
  lesson: Lesson,
  solution: Buffer,
): Promise<{ studentId: number; hash: string }> => {
  await readyForNextSubmit(page);

  return submitRealSolution(page, lesson, solution);
};

const sharedStudents = new Map<string, Promise<StoredStudent>>();

/**
 * One student with stored work per spec file and project, for the tests which
 * only look at the page. The first test which asks for it makes it.
 */
export const getSharedStudent = (
  browser: Browser,
  request: APIRequestContext,
  apiURL: string,
  lesson: Lesson,
  testInfo: { file: string; project: { name: string } },
): Promise<StoredStudent> => {
  const key = `${testInfo.project.name} ${testInfo.file}`;
  let student = sharedStudents.get(key);
  if (!student) {
    student = storeStudent(browser, request, apiURL, lesson);
    student.catch(() => sharedStudents.delete(key));
    sharedStudents.set(key, student);
  }

  return student;
};

/** A student who joined and has stored nothing. */
export const joinWithoutWork = async (
  browser: Browser,
  lesson: Lesson,
): Promise<{ page: Page; studentId: number; nickname: string }> => {
  const page = await joinAsStudent(browser, lesson, { stub: true });
  const studentId = await page.evaluate(() => {
    const state = JSON.parse(localStorage.getItem("authenticationState")!);

    return state.studentId as number;
  });

  return { page, studentId, nickname: await nicknameOf(page) };
};

/**
 * Opens the page of one student's work as the teacher with the stand-in app
 * routed for every mode. The first document is the inline app, the second one
 * the app of the dialog.
 */
export const openViewer = async (
  page: Page,
  baseURL: string,
  lesson: Lesson,
  studentId: number,
  options: {
    taskId?: number;
    /** Runs after the stand-in is routed and before the page is opened. */
    before?: (app: BridgeApp) => void | Promise<void>;
  } = {},
): Promise<BridgeApp> => {
  const { taskId = lesson.taskIds[0], before } = options;
  await useAdminUser(page.context());
  const app = await routeBridgeApp(page);
  await before?.(app);
  await page.goto(`${baseURL}${solutionPath(lesson, studentId, taskId)}`);

  return app;
};

/** The same page, without a stand-in: the real app answers. */
export const openViewerWithRealApp = async (
  page: Page,
  baseURL: string,
  lesson: Lesson,
  studentId: number,
  taskId = lesson.taskIds[0],
) => {
  await useAdminUser(page.context());
  await page.goto(`${baseURL}${solutionPath(lesson, studentId, taskId)}`);
};

/**
 * Waits until a document of the stand-in (the inline app is 0, the app of the
 * dialog 1) has been asked to load a solution that often. The stand-in itself
 * counts all documents when the one asked for does not exist yet.
 */
export const waitForLoads = (app: BridgeApp, document: number, count: number) =>
  expect
    .poll(() =>
      app.documents().length > document
        ? app.requests("loadSubmission", document).length
        : 0,
    )
    .toBeGreaterThanOrEqual(count);

/** The button on top of the inline app which opens the dialog. */
export const expandButton = (page: Page): Locator =>
  page.locator("iframe").locator("xpath=../../button");

export const modal = (page: Page) => {
  const dialog = page.getByTestId("task-modal");

  return {
    dialog,
    title: dialog.getByRole("heading"),
    frame: dialog.locator("iframe"),
    reset: dialog.getByTestId("reset-button"),
    cancel: dialog.getByTestId("cancel-button"),
    save: dialog.getByTestId("save-button"),
    import: dialog.getByTestId("import-button"),
    export: dialog.getByTestId("export-button"),
  };
};

/** The toasts which are shown now. */
export const toastsOf = (page: Page): Locator =>
  page.locator('[data-scope="toast"][data-part="root"]');

export const tabIds = [
  "task-instance-details-tab",
  "task-instance-reference-solutions-tab",
  "task-instance-student-results-tab",
  "task-instance-analysis-tab",
  "task-instance-dissimilar-solutions-tab",
  "task-instance-dissimilar-pairs-tab",
  "task-instance-showcase-tab",
];
