/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { APIRequestContext, Locator, Page, Request } from "@playwright/test";
import { expect } from "../../helpers";
import {
  createError,
  createStoredClass,
  createStoredTasks,
  unique,
} from "./session-form-fields-helpers";
import { SessionFormFieldsPageModel } from "./session-form-fields-page-model";
import { SessionListPageModel } from "./session-list-page-model";

export {
  answerWith,
  connectivityText,
  countRequests,
  genericLoadText,
  holdAnswer,
  jsonAnswer,
} from "../robustness/data-loading-helpers";
export type { Answer } from "../robustness/data-loading-helpers";
export { chooseFrench } from "../task/task-view-helpers";
export { breadcrumb, spinner, tab } from "../task/task-detail-pages-helpers";
export { readLesson, readLessons } from "./copy-lesson-helpers";
export {
  createError,
  createStoredClass,
  createStoredTasks,
  openCreateForm,
  unique,
} from "./session-form-fields-helpers";
export { expectNotShown, toasts } from "./session-update-helpers";

export const createdText = "Lesson created successfully";
export const returnText = "Return to Lesson List";
export const leaveQuestion = "Attention: you may lose your work!";

export type CreateSetup = {
  classId: number;
  className: string;
  taskIds: number[];
  taskTitles: string[];
};

/** A class and three tasks, through the API. */
export const createCreateSetup = async (
  request: APIRequestContext,
  apiURL: string,
): Promise<CreateSetup> => {
  const className = unique("create class");
  const classId = await createStoredClass(request, apiURL, className);
  const taskTitles = [
    unique("create task a"),
    unique("create task b"),
    unique("create task c"),
  ];
  const taskIds = await createStoredTasks(request, apiURL, taskTitles);

  return { classId, className, taskIds, taskTitles };
};

export const lessonsPath = (classId: number | string) =>
  `/api/v0/classes/${classId}/sessions`;

export const createRoute = (classId: number | string) =>
  `/class/${classId}/session/create`;

export const isCreateOf =
  (classId: number | string) =>
  (request: Request): boolean =>
    request.method() === "POST" &&
    new URL(request.url()).pathname === lessonsPath(classId);

/**
 * Goes to a route of the app without loading the page: the server of the fast
 * stack answers a direct request to the create route with the lesson list, and
 * to a class id which is not a number with "Cannot GET".
 */
export const pushRoute = (page: Page, route: string): Promise<void> =>
  page.evaluate(
    (target) =>
      (
        window as unknown as {
          next: { router: { push: (url: string) => void } };
        }
      ).next.router.push(target),
    route,
  );

export type LessonValues = {
  title: string;
  description: string;
  anonymous: boolean;
  taskIds?: number[];
};

/** Fills the whole form: the tasks are added in the order given. */
export const fillLesson = async (
  form: SessionFormFieldsPageModel,
  values: LessonValues,
): Promise<void> => {
  await form.inputs.title.fill(values.title);
  await form.inputs.description.fill(values.description);
  await form.setSessionSharingType(values.anonymous);
  const taskIds = values.taskIds ?? [];
  for (const taskId of taskIds) {
    await form.setTask(taskId.toString());
  }
  await expect(form.selectedItems).toHaveCount(taskIds.length);
};

/** Fills the form with values of its own and returns them. */
export const fillUnique = async (
  form: SessionFormFieldsPageModel,
  options: { anonymous?: boolean; taskIds?: number[] } = {},
): Promise<Required<LessonValues>> => {
  const values = {
    title: unique("new lesson"),
    description: "A description of the new lesson.",
    anonymous: options.anonymous ?? false,
    taskIds: options.taskIds ?? [],
  };
  await fillLesson(form, values);

  return values;
};

/** Submits and returns what the browser sent to create the lesson. */
export const submitAndRead = async (
  page: Page,
  form: SessionFormFieldsPageModel,
  classId: number,
): Promise<{ body: Record<string, unknown>; id: number }> => {
  const response = page.waitForResponse((candidate) =>
    isCreateOf(classId)(candidate.request()),
  );
  await form.submitButton.click();
  const answered = await response;

  return {
    body: answered.request().postDataJSON(),
    id: (await answered.json()).id,
  };
};

export const errorToast = (page: Page): Locator => page.getByText(createError);
export const successToast = (page: Page): Locator =>
  page.getByText(createdText);
export const returnAction = (page: Page): Locator =>
  page.getByTestId("go-back-to-session-list");

/** The list of lessons of the class, as the page shows it. */
export const openList = async (
  page: Page,
  baseURL: string,
  classId: number,
): Promise<SessionListPageModel> => {
  await page.goto(`${baseURL}/class/${classId}/session`);

  return SessionListPageModel.create(page);
};

export const escapeRegExp = (text: string): string =>
  text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
