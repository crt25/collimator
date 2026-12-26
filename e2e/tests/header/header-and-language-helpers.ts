/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { Locator, Page } from "@playwright/test";
import { expect } from "../../helpers";

export {
  authenticationKey,
  languageButton,
  localizationKey,
  reportLanguages,
  seedOnce,
  storedText,
  storedValue,
  userMenu,
  watchReports,
} from "../app-shell/app-shell-helpers";
export { chooseFrench } from "../task/solve-load-helpers";
export { makeClass } from "../classes/class-actions-helpers";

/** The link to the login page, which only a visitor sees. */
export const signInButton = (page: Page): Locator =>
  page.getByTestId("sign-in-button");

export const anonymizationKey = "anonymization";

/** The page everybody can open: it draws the header and nothing else we need. */
export const imprintPath = "/impressum";

/** The name item of the user menu: the first item, which leads to the dashboard. */
export const currentUsername = (page: Page): Locator =>
  page.getByTestId("current-username");

export const signOutItem = (page: Page, name = "Sign Out"): Locator =>
  page.getByRole("menuitem", { name });

/** The items of the language chooser, once it is open. */
export const languageItems = (page: Page): Locator =>
  page.getByRole("menuitem");

/** The visible name of the language the page is in. */
export const languageTrigger = (page: Page, name: "English" | "Français") =>
  page.getByRole("button", { name });

/** The header of the page: the box which holds the logo and the menu. */
export const pageHeader = (page: Page): Locator => page.locator("header");

/** The switch which makes the pages of students show their real names. */
export const anonymizationSwitch = (page: Page): Locator =>
  page.getByRole("checkbox", {
    name: /^(Anonymize Names|Anonymiser les noms)$/,
  });

/** The switch drawn on the page, which is what a user clicks. */
export const anonymizationLabel = (page: Page, text: string): Locator =>
  page.getByText(text, { exact: true });

/** Opens a page of the app and waits until the language chooser is drawn. */
export const openPage = async (
  page: Page,
  baseURL: string,
  path: string,
  language: "English" | "Français" = "English",
) => {
  await page.goto(`${baseURL}${path}`);
  await expect(languageTrigger(page, language)).toBeVisible();
};
