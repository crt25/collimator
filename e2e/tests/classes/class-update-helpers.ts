import {
  APIRequestContext,
  Locator,
  Page,
  Request,
  Response,
} from "@playwright/test";
import { expect } from "../../helpers";
import { adminUser } from "../../setup/seeding/user";
import { adminHeaders } from "../task/solve-submit-helpers";
import { ClassFormPageModel } from "./class-form-page-model";

export {
  failRequests,
  holdRequests,
  expectNotShown,
} from "../task/task-form-submit-helpers";
export {
  countRequests,
  expectKnownDefect,
} from "../task/task-form-fields-helpers";
export {
  answerWith,
  connectivityText,
  genericLoadText,
  focusUntil,
  holdAnswer,
  jsonAnswer,
} from "../robustness/data-loading-helpers";
export { pushRoute } from "../sessions/session-create-helpers";
export { breadcrumb, spinner, tab } from "../task/task-detail-pages-helpers";
export { toasts, heading } from "../sessions/session-update-helpers";
export {
  createUser,
  leaveModal,
  leaveQuestion,
  nameRequired,
  nameTooLong,
  pristineHint,
  readClass,
  readClasses,
  teacherValue,
  uniqueName,
  errorTexts,
  suffix,
} from "./class-create-helpers";
export type { StoredClass, StoredUser } from "./class-create-helpers";

export const adminId = adminUser.id;
export const adminName = adminUser.name;

export const successText = "Successfully saved changes";
export const failureText =
  "There was an error saving the changes. Please try to save again!";

export const classPath = (id: number | string): string =>
  `/api/v0/classes/${id}`;

/** Creates a class through the API (the form would not take every name). */
export const createStoredClass = async (
  request: APIRequestContext,
  apiURL: string,
  name: string,
  teacherId: number = adminId,
): Promise<number> => {
  const response = await request.post(`${apiURL}/api/v0/classes`, {
    headers: adminHeaders(),
    data: { name, teacherId },
    maxRetries: 3,
  });
  expect(response.status()).toBe(201);

  return (await response.json()).id;
};

/** Changes a class through the API, as another browser tab would. */
export const patchStoredClass = async (
  request: APIRequestContext,
  apiURL: string,
  id: number,
  data: { name: string; teacherId: number },
): Promise<void> => {
  const response = await request.patch(`${apiURL}${classPath(id)}`, {
    headers: adminHeaders(),
    data,
    maxRetries: 3,
  });
  expect(response.status()).toBe(200);
};

/** Opens the detail page of the class and waits for its form. */
export const openDetail = async (
  page: Page,
  baseURL: string,
  id: number,
): Promise<ClassFormPageModel> => {
  await page.goto(`${baseURL}/class/${id}/detail`);

  return ClassFormPageModel.create(page);
};

export const isPatchOf =
  (id: number) =>
  (request: Request): boolean =>
    request.method() === "PATCH" &&
    new URL(request.url()).pathname === classPath(id);

export const isGetOf =
  (id: number) =>
  (request: Request): boolean =>
    request.method() === "GET" &&
    new URL(request.url()).pathname === classPath(id);

/** Clicks Save and returns the answer of the PATCH. */
export const saveClass = async (
  page: Page,
  form: ClassFormPageModel,
  id: number,
): Promise<Response> => {
  const response = page.waitForResponse((candidate) =>
    isPatchOf(id)(candidate.request()),
  );
  await form.submitButton.click();

  return response;
};

/** The marks "Edited" at the label of the name and of the teacher. */
export const nameBadge = (form: ClassFormPageModel): Locator =>
  form
    .getForm()
    .locator("label")
    .filter({ hasText: /^Name/ })
    .getByText("Edited");

export const teacherBadge = (form: ClassFormPageModel): Locator =>
  form
    .getForm()
    .locator('[data-scope="select"][data-part="label"]')
    .getByText("Edited");

/** The text of the selected teacher in the select. */
export const teacherText = (form: ClassFormPageModel): Locator =>
  form.getForm().locator('[data-scope="select"][data-part="value-text"]');

/** Chooses a teacher by user id through the select. */
export const chooseTeacher = async (
  form: ClassFormPageModel,
  userId: number,
): Promise<void> => {
  await form.setTeacher(String(userId));
  await expect(form.getForm().locator('select[name="teacherId"]')).toHaveValue(
    String(userId),
  );
};

/** The page heading: the paragraph which carries the class name. */
export const classHeading = (page: Page, name: string): Locator =>
  page.getByRole("paragraph").filter({ hasText: new RegExp(`^${name}$`) });

/** The title of the browser tab: the name of the application, then the page. */
export const browserTitle = (name: string): RegExp =>
  new RegExp("^\\S+ - Class - " + name + "$");
