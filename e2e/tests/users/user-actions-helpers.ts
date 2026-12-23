/* eslint-disable @typescript-eslint/explicit-function-return-type */
import {
  APIRequestContext,
  BrowserContext,
  Locator,
  Page,
} from "@playwright/test";
import { expect } from "../../helpers";
import { adminHeaders } from "../task/solve-submit-helpers";

export {
  adminId,
  chooseFrench,
  countRequests,
  createStoredAccount,
  deleteStoredAccount,
  expectKnownDefect,
  expectNotShown,
  failRequests,
  holdRequests,
  readUser,
  tab,
  toasts,
  uniqueEmail,
  uniqueName,
  userHeading,
  userPath,
} from "./user-update-helpers";
export type { StoredAccount } from "./user-update-helpers";
export { createStoredClass } from "../classes/class-update-helpers";

export const deletedText = "User deleted successfully";
export const deleteFailedText =
  "There was an error deleting the user. Please try again!";
export const copiedText = "Registration link copied to clipboard";

export const trigger = (page: Page, id: number): Locator =>
  page.getByTestId(`user-${id}-actions-dropdown-button`);
export const deleteItem = (page: Page, id: number): Locator =>
  page.getByTestId(`user-${id}-delete-button`);
export const tokenItem = (page: Page, id: number): Locator =>
  page.getByTestId(`user-${id}-generate-registration-token-button`);
export const modal = (page: Page): Locator =>
  page.getByTestId("confirmation-modal");
export const confirmButton = (page: Page): Locator =>
  page.getByTestId("confirm-button");
export const cancelButton = (page: Page): Locator =>
  modal(page).getByRole("button", { name: "Cancel", exact: true });
export const closeIcon = (page: Page): Locator =>
  modal(page).locator("[data-part=close-trigger]");

export const registrationPath = (id: number): string =>
  `/api/v0/users/${id}/registration`;

/** Opens the detail page of the user and waits until the Actions menu is there. */
export const openUserPage = async (
  page: Page,
  baseURL: string,
  id: number,
): Promise<void> => {
  await page.goto(`${baseURL}/user/${id}/detail`);
  await expect(trigger(page, id)).toBeVisible();
};

export const openMenu = async (page: Page, id: number): Promise<void> => {
  await trigger(page, id).click();
  await expect(deleteItem(page, id)).toBeVisible();
};

/** Opens the menu, chooses Delete and waits for the question. */
export const askToDelete = async (page: Page, id: number): Promise<void> => {
  await openMenu(page, id);
  await deleteItem(page, id).click();
  await expect(modal(page)).toBeVisible();
};

export const waitForDelete = (page: Page, id: number) =>
  page.waitForResponse(
    (response) =>
      response.request().method() === "DELETE" &&
      new URL(response.url()).pathname === `/api/v0/users/${id}`,
  );

export const waitForToken = (page: Page, id: number) =>
  page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      new URL(response.url()).pathname === registrationPath(id),
  );

/** Lets the page read and write the clipboard. */
export const allowClipboard = (context: BrowserContext): Promise<void> =>
  context.grantPermissions(["clipboard-read", "clipboard-write"]);

export const readClipboard = (page: Page): Promise<string> =>
  page.evaluate(() => navigator.clipboard.readText());

export const writeClipboard = (page: Page, text: string): Promise<void> =>
  page.evaluate((value) => navigator.clipboard.writeText(value), text);

/** Collects what the page throws without catching it. */
export const collectPageErrors = (page: Page): { messages: string[] } => {
  const collected = { messages: [] as string[] };
  page.on("pageerror", (error) => collected.messages.push(error.message));

  return collected;
};

/** Any toast at all. */
export const anyToast = (page: Page): Locator =>
  page.locator("[data-scope=toast][data-part=root]");

/** Opens the menu and chooses the registration link item. */
export const chooseLink = async (page: Page, id: number): Promise<void> => {
  await openMenu(page, id);
  await tokenItem(page, id).click();
};

/** Chooses the registration link item and returns the answer of the POST. */
export const requestLink = async (page: Page, id: number) => {
  const answered = waitForToken(page, id);
  await chooseLink(page, id);
  const response = await answered;
  await expect(deleteItem(page, id)).toBeHidden();

  return response;
};

export { genericLoadText } from "./user-update-helpers";

/** The status of a read of the user: 200 while it exists, 404 when it was deleted. */
export const userStatus = async (
  request: APIRequestContext,
  apiURL: string,
  id: number,
): Promise<number> =>
  (
    await request.get(`${apiURL}/api/v0/users/${id}`, {
      headers: adminHeaders(),
    })
  ).status();
