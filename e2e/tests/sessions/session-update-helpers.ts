/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { APIRequestContext, Locator, Page, Request } from "@playwright/test";
import { expect } from "../../helpers";
import { adminHeaders } from "../task/solve-submit-helpers";
import {
  createStoredClass,
  createStoredLesson,
  createStoredTasks,
  saveError,
  saveSuccess,
  StoredLesson,
  unique,
} from "./session-form-fields-helpers";
import { SessionFormFieldsPageModel } from "./session-form-fields-page-model";

export {
  answerWith,
  connectivityText,
  genericLoadText,
  holdAnswer,
  makeGate,
  blockExternalHosts,
} from "../robustness/data-loading-helpers";
export { closeStudents } from "../task/solve-submit-helpers";
export {
  countRequests,
  createStoredClass,
  createStoredLesson,
  expectKnownDefect,
  joinLessonAsStudent,
  saveError,
  saveSuccess,
  unique,
} from "./session-form-fields-helpers";
export type { StoredLesson } from "./session-form-fields-helpers";
export { breadcrumb, spinner, tab } from "../task/task-detail-pages-helpers";

export const lockedTitle = "Lesson is locked";
export const lockedDescription =
  "This lesson has enrolled students. You cannot remove existing tasks or change the sharing type.";
export const viewOnlyTitle = "View only";

export type UpdateSetup = StoredLesson & {
  className: string;
  taskTitles: string[];
  // all tasks of the setup: the first two are in the lesson
  allTaskIds: number[];
};

export const classPath = (classId: number | string) =>
  `/api/v0/classes/${classId}`;
export const lessonPath = (
  classId: number | string,
  sessionId: number | string,
) => `${classPath(classId)}/sessions/${sessionId}`;
export const detailRoute = (lesson: {
  classId: number | string;
  sessionId: number | string;
}) => `/class/${lesson.classId}/session/${lesson.sessionId}/detail`;

/** Creates a class with three tasks and a lesson with the first two, through the API. */
export const createUpdateSetup = async (
  request: APIRequestContext,
  apiURL: string,
  options: {
    isAnonymous?: boolean;
    title?: string;
    description?: string;
  } = {},
): Promise<UpdateSetup> => {
  const className = unique("update class");
  const classId = await createStoredClass(request, apiURL, className);
  const taskTitles = [
    unique("update task a"),
    unique("update task b"),
    unique("update task c"),
  ];
  const allTaskIds = await createStoredTasks(request, apiURL, taskTitles);
  const lesson = await createStoredLesson(request, apiURL, {
    classId,
    title: options.title ?? unique("update lesson"),
    description: options.description,
    taskIds: [allTaskIds[0], allTaskIds[1]],
    isAnonymous: options.isAnonymous ?? true,
  });

  return { ...lesson, className, taskTitles, allTaskIds };
};

export type ReadLesson = {
  title: string;
  description: string;
  isAnonymous: boolean;
  tasks: { id: number }[];
};

/** The lesson as the backend stores it. */
export const readLesson = async (
  request: APIRequestContext,
  apiURL: string,
  lesson: { classId: number; sessionId: number },
): Promise<ReadLesson> => {
  const response = await request.get(
    `${apiURL}${lessonPath(lesson.classId, lesson.sessionId)}`,
    { headers: adminHeaders() },
  );
  expect(response.status()).toBe(200);

  return response.json();
};

/** Changes the lesson behind the back of the page, through the API. */
export const patchLesson = async (
  request: APIRequestContext,
  apiURL: string,
  lesson: { classId: number; sessionId: number },
  data: Record<string, unknown>,
): Promise<void> => {
  const response = await request.patch(
    `${apiURL}${lessonPath(lesson.classId, lesson.sessionId)}`,
    { headers: adminHeaders(), data },
  );
  expect(response.status()).toBe(200);
};

/** Starts the lesson, after which it can no longer be changed. */
export const startLesson = async (
  request: APIRequestContext,
  apiURL: string,
  lesson: { classId: number; sessionId: number },
): Promise<void> => {
  const response = await request.post(
    `${apiURL}${lessonPath(lesson.classId, lesson.sessionId)}/start`,
    { headers: adminHeaders() },
  );
  expect(response.status()).toBe(201);
};

/** Opens the detail page of the lesson and waits for its form. */
export const openDetail = async (
  page: Page,
  baseURL: string,
  lesson: { classId: number; sessionId: number },
): Promise<SessionFormFieldsPageModel> => {
  await page.goto(`${baseURL}${detailRoute(lesson)}`);

  return SessionFormFieldsPageModel.create(page);
};

export const isPatchOf =
  (lesson: { classId: number; sessionId: number }) =>
  (request: Request): boolean =>
    request.method() === "PATCH" &&
    new URL(request.url()).pathname ===
      lessonPath(lesson.classId, lesson.sessionId);

export const isGetOf =
  (lesson: { classId: number; sessionId: number }) =>
  (request: Request): boolean =>
    request.method() === "GET" &&
    new URL(request.url()).pathname ===
      lessonPath(lesson.classId, lesson.sessionId);

/** The heading of the page: the paragraph that carries the lesson title. */
export const heading = (page: Page, title: string): Locator =>
  page
    .getByRole("paragraph")
    .filter({ hasText: new RegExp(`^${escapeRegExp(title)}$`) });

export const escapeRegExp = (text: string): string =>
  text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const successToast = (page: Page): Locator =>
  page.getByText(saveSuccess);
export const errorToast = (page: Page): Locator => page.getByText(saveError);

/** Clicks Save and returns the answer of the PATCH. */
export const saveLesson = async (
  page: Page,
  form: SessionFormFieldsPageModel,
  lesson: { classId: number; sessionId: number },
) => {
  const response = page.waitForResponse((candidate) =>
    isPatchOf(lesson)(candidate.request()),
  );
  await form.submitButton.click();

  return response;
};

/** Marks the document, so that a later read shows whether the page was loaded again. */
export const markDocument = (page: Page) =>
  page.evaluate(() => {
    (window as unknown as { keptDocument: boolean }).keptDocument = true;
  });

export const isDocumentKept = (page: Page) =>
  page.evaluate(
    () =>
      (window as unknown as { keptDocument?: boolean }).keptDocument === true,
  );

/** Counts the toasts with the text. */
export const toasts = (page: Page, text: string): Locator =>
  page
    .locator('[data-scope="toast"][data-part="root"]')
    .filter({ hasText: text });

/** Looks once: call it after something which shows that the page has handled the action. */
export const expectNotShown = async (locator: Locator) => {
  expect(await locator.count()).toBe(0);
};

/** The title of the browser tab: the name of the application, then the page. */
export const browserTitle = (title: string): RegExp =>
  new RegExp(`^\\S+ - Lesson - ${escapeRegExp(title)}$`);
