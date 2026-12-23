import { APIRequestContext, Locator, Page, Response } from "@playwright/test";
import { expect } from "../../helpers";
import { adminUser } from "../../setup/seeding/user";
import { adminHeaders } from "../task/solve-submit-helpers";
import { ClassFormPageModel } from "./class-form-page-model";
import { ClassListPageModel } from "./class-list-page-model";

export {
  failRequests,
  holdRequests,
  expectNotShown,
} from "../task/task-form-submit-helpers";
export {
  countRequests,
  expectKnownDefect,
} from "../task/task-form-fields-helpers";
export { chooseFrench } from "../task/solve-load-helpers";
export {
  answerWith,
  genericLoadText,
  holdAnswer,
  jsonAnswer,
  spinner,
} from "../robustness/data-loading-helpers";
export { toasts } from "../sessions/session-update-helpers";

export const classesPath = "/api/v0/classes";
export const usersPath = "/api/v0/users";

export const successText = "Class created successfully";
export const returnText = "Return to Class List";
export const failureText =
  "There was an error creating the new Class. Please try to save again!";
export const leaveQuestion = "Attention: you may lose your work!";
export const nameRequired = "Name is a required field";
export const teacherRequired = "teacherId is a required field";
export const nameTooLong = "Name must be at most 60 characters";
export const pristineHint = "No changes to save";

export const suffix = (): string =>
  `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** A class name which no other class has (classes stay in the database). */
export const uniqueName = (): string => `cc ${suffix()}`;

export type StoredUser = {
  id: number;
  name: string | null;
  email: string;
  type: string;
};

export type StoredClass = {
  id: number;
  name: string;
  teacher: { id: number; name: string | null };
};

/** Creates a user through the API. Users cannot be deleted: names are unique. */
export const createUser = async (
  request: APIRequestContext,
  apiURL: string,
  user: { name: string; email?: string; type?: string },
): Promise<StoredUser> => {
  const email = user.email ?? `cc.${suffix()}@example.com`;
  const response = await request.post(`${apiURL}${usersPath}`, {
    headers: adminHeaders(),
    data: {
      name: user.name,
      email,
      authenticationProvider: "MICROSOFT",
      type: user.type ?? "TEACHER",
    },
    // a connection reset before the request left is retried
    maxRetries: 3,
  });
  expect(response.status()).toBe(201);

  return response.json();
};

export const readClass = async (
  request: APIRequestContext,
  apiURL: string,
  id: number,
): Promise<StoredClass> => {
  const response = await request.get(`${apiURL}${classesPath}/${id}`, {
    headers: adminHeaders(),
  });
  expect(response.status()).toBe(200);

  return response.json();
};

export const readClasses = async (
  request: APIRequestContext,
  apiURL: string,
  name: string,
): Promise<StoredClass[]> => {
  const response = await request.get(`${apiURL}${classesPath}`, {
    headers: adminHeaders(),
  });
  expect(response.status()).toBe(200);
  const classes: StoredClass[] = await response.json();

  return classes.filter((klass) => klass.name === name);
};

export const adminId = adminUser.id;

export const openCreateForm = async (
  page: Page,
  baseURL: string,
): Promise<ClassFormPageModel> => {
  await page.goto(`${baseURL}/class/create`);

  return ClassFormPageModel.create(page);
};

/** Opens the class list, then the form by its button: the list stays behind it. */
export const openCreateFormFromList = async (
  page: Page,
  baseURL: string,
): Promise<ClassFormPageModel> => {
  await page.goto(`${baseURL}/class`);
  const list = await ClassListPageModel.create(page);
  await list.createItem();
  await page.waitForURL(`${baseURL}/class/create`);

  return ClassFormPageModel.create(page);
};

export const errorTexts = (page: Page): Locator =>
  page.locator('[data-testid="class-form"] [data-part="error-text"]');

export const teacherText = (form: ClassFormPageModel): Locator =>
  form.getForm().locator('[data-scope="select"][data-part="value-text"]');

/**
 * The server refuses a user without a name and stores none, so the answer of
 * the user list is edited on its way to the page: the user has no name there.
 */
export const hideUserName = async (
  page: Page,
  userId: number,
): Promise<void> => {
  await page.route(
    (url) => url.pathname === usersPath,
    async (route) => {
      if (route.request().method() !== "GET") {
        return route.fallback();
      }
      const response = await route.fetch();
      const users: StoredUser[] = await response.json();

      return route.fulfill({
        response,
        json: users.map((user) =>
          user.id === userId ? { ...user, name: null } : user,
        ),
      });
    },
  );
};

export const teacherValue = (form: ClassFormPageModel): Locator =>
  form.getForm().locator('select[name="teacherId"]');

export const leaveModal = (page: Page): Locator =>
  page.getByTestId("confirmation-modal");

export const waitForCreate = (page: Page): Promise<Response> =>
  page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      new URL(response.url()).pathname === classesPath,
  );

/** Chooses a teacher by user id through the select. */
export const chooseTeacher = async (
  form: ClassFormPageModel,
  userId: number,
): Promise<void> => {
  await form.setTeacher(String(userId));
  await expect(teacherValue(form)).toHaveValue(String(userId));
};
