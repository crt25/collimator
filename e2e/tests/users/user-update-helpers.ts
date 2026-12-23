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
import { UserFormPageModel } from "./user-form-page-model";

export {
  failRequests,
  holdRequests,
  expectNotShown,
  countRequests,
  emailInvalid,
  emailOfLength,
  emailRequired,
  emailTooLong,
  errorTexts,
  nameRequired,
  nameTooLong,
  suffix,
  usersPath,
} from "./user-create-helpers";
export type { StoredUser } from "./user-create-helpers";
export { expectKnownDefect } from "../task/task-form-fields-helpers";
export {
  answerWith,
  connectivityText,
  genericLoadText,
  holdAnswer,
  jsonAnswer,
} from "../robustness/data-loading-helpers";
export { pushRoute } from "../sessions/session-create-helpers";
export { breadcrumb, spinner, tab } from "../task/task-detail-pages-helpers";
export { toasts } from "../sessions/session-update-helpers";
export { chooseFrench } from "../task/solve-load-helpers";
export { rowOf } from "./user-list-helpers";

export const adminId = adminUser.id;

export const successText = "Successfully saved changes";
export const failureText =
  "There was an error saving the changes. Please try to save again!";
export const pristineHint = "No changes to save";

const unique = (prefix: string): string =>
  `${prefix} ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** A name which no other user has (users stay in the database). */
export const uniqueName = (): string => unique("uu");

export const uniqueEmail = (): string =>
  `${unique("uu").replace(" ", ".")}@example.com`;

export type StoredAccount = {
  id: number;
  name: string | null;
  email: string;
  type: "ADMIN" | "TEACHER";
  oidcSub: string | null;
};

export const userPath = (id: number | string): string => `/api/v0/users/${id}`;

/** Creates a user through the API. */
export const createStoredAccount = async (
  request: APIRequestContext,
  apiURL: string,
  user: { name?: string; email?: string; type?: "ADMIN" | "TEACHER" } = {},
): Promise<StoredAccount> => {
  const response = await request.post(`${apiURL}/api/v0/users`, {
    headers: adminHeaders(),
    data: {
      name: user.name ?? uniqueName(),
      email: user.email ?? uniqueEmail(),
      authenticationProvider: "MICROSOFT",
      type: user.type ?? "TEACHER",
    },
  });
  expect(response.status()).toBe(201);

  return response.json();
};

/** The user as the backend stores it. */
export const readUser = async (
  request: APIRequestContext,
  apiURL: string,
  id: number | string,
): Promise<StoredAccount> => {
  const response = await request.get(`${apiURL}${userPath(id)}`, {
    headers: adminHeaders(),
  });
  expect(response.status()).toBe(200);

  return response.json();
};

export const deleteStoredAccount = async (
  request: APIRequestContext,
  apiURL: string,
  id: number,
): Promise<void> => {
  const response = await request.delete(`${apiURL}${userPath(id)}`, {
    headers: adminHeaders(),
  });
  expect(response.ok()).toBe(true);
};

/** Opens the detail page of the user and waits for its form. */
export const openDetail = async (
  page: Page,
  baseURL: string,
  id: number | string,
): Promise<UserFormPageModel> => {
  await page.goto(`${baseURL}/user/${id}/detail`);

  return UserFormPageModel.create(page);
};

export const isPatchOf =
  (id: number) =>
  (request: Request): boolean =>
    request.method() === "PATCH" &&
    new URL(request.url()).pathname === userPath(id);

/** Clicks Save and returns the answer of the PATCH. */
export const saveUser = async (
  page: Page,
  form: UserFormPageModel,
  id: number,
): Promise<Response> => {
  const response = page.waitForResponse((candidate) =>
    isPatchOf(id)(candidate.request()),
  );
  await form.submitButton.click();

  return response;
};

/** The marks "Edited" at the label of the name and of the email. */
export const nameBadge = (form: UserFormPageModel): Locator =>
  form.form.locator("label").filter({ hasText: /^Name/ }).getByText("Edited");

export const emailBadge = (form: UserFormPageModel): Locator =>
  form.form
    .locator("label")
    .filter({ hasText: /^Email address/ })
    .getByText("Edited");

export const roleBadge = (form: UserFormPageModel): Locator =>
  form.form
    .locator('[data-scope="select"][data-part="label"]')
    .getByText("Edited");

export const anyBadge = (form: UserFormPageModel): Locator =>
  form.form.getByText("Edited", { exact: true });

/** The page heading: the paragraph which carries the name. */
export const userHeading = (page: Page, name: string): Locator =>
  page.getByRole("paragraph").filter({
    hasText: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`),
  });

/** The title of the browser tab: the name of the application, then the page. */
export const browserTitle = (name: string): RegExp =>
  new RegExp(
    "^\\S+ - User - " + name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "$",
  );

/** Marks the document, so that a later read shows whether the page was loaded again. */
export const markDocument = (page: Page): Promise<void> =>
  page.evaluate(() => {
    (window as unknown as { keptDocument: boolean }).keptDocument = true;
  });

export const isDocumentKept = (page: Page): Promise<boolean> =>
  page.evaluate(
    () =>
      (window as unknown as { keptDocument?: boolean }).keptDocument === true,
  );
