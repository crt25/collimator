import { APIRequestContext, Locator, Page, Response } from "@playwright/test";
import { expect } from "../../helpers";
import { adminHeaders } from "../task/solve-submit-helpers";
import { UserFormPageModel } from "./user-form-page-model";
import { UserListPageModel } from "./user-list-page-model";

export {
  failRequests,
  holdRequests,
  expectNotShown,
  isResponse,
} from "../task/task-form-submit-helpers";
export { countRequests } from "../task/task-form-fields-helpers";

export const usersPath = "/api/v0/users";
export const successText = "User created successfully";
export const failureText = "Failed to create user";

export const nameRequired = "Name is a required field";
export const emailRequired = "Email address is a required field";
export const emailInvalid = "Email address must be a valid email";
export const nameTooLong = "Name must be at most 100 characters";
export const emailTooLong = "Email address must be at most 255 characters";

export const suffix = (): string =>
  `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** A name which no other user has (users stay in the database). */
export const uniqueName = (): string => `uc ${suffix()}`;

export const uniqueEmail = (): string => `uc.${suffix()}@example.com`;

/** A valid address of exactly the given length (at least 70). */
export const emailOfLength = (length: number): string => {
  const local = "a".repeat(64);
  const rest = length - local.length - 1; // after the "@"
  // two labels of 63 and a last one of what remains (a dot before each)
  const last = rest - 63 - 1 - 63 - 1;

  return `${local}@${"a".repeat(63)}.${"a".repeat(63)}.${"a".repeat(last)}`;
};

export type StoredUser = {
  id: number;
  name: string;
  email: string;
  type: string;
  oidcSub: string | null;
};

export const openCreateForm = async (
  page: Page,
  baseURL: string,
): Promise<UserFormPageModel> => {
  await page.goto(`${baseURL}/user/create`);

  return UserFormPageModel.create(page);
};

/** Opens the list, then the form by its button: the list stays behind it. */
export const openCreateFormFromList = async (
  page: Page,
  baseURL: string,
): Promise<UserFormPageModel> => {
  await page.goto(`${baseURL}/user`);
  const list = await UserListPageModel.create(page);
  await list.createItem();

  return UserFormPageModel.create(page);
};

export const fillForm = async (
  form: UserFormPageModel,
  values: { name: string; email: string },
): Promise<void> => {
  await form.inputs.name.fill(values.name);
  await form.inputs.email.fill(values.email);
};

export const errorTexts = (page: Page): Locator =>
  page.locator('[data-testid="user-form"] [data-part="error-text"]');

export const roleText = (form: UserFormPageModel): Locator => form.typeTrigger;

export const waitForCreate = (page: Page): Promise<Response> =>
  page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      new URL(response.url()).pathname === usersPath,
  );

export const findStoredUsers = async (
  request: APIRequestContext,
  apiURL: string,
  email: string,
): Promise<StoredUser[]> => {
  const response = await request.get(`${apiURL}${usersPath}`, {
    headers: adminHeaders(),
  });
  expect(response.status()).toBe(200);
  const users: StoredUser[] = await response.json();

  return users.filter((user) => user.email === email);
};
