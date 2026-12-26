/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { Locator, Page } from "@playwright/test";
import { expect } from "../../helpers";

export { chooseFrench } from "../task/solve-load-helpers";
export { unique } from "../task/task-form-fields-helpers";

/** The page of the imprint, which every visitor can open. */
export const imprintPath = "/impressum";

/** The texts of the imprint in both languages, in the order of the page. */
export const sectionNames = {
  en: [
    "General Information",
    "Project Sponsor",
    "Hosting",
    "Software Development",
  ],
  fr: [
    "Informations générales",
    "Direction de projet",
    "Hébergement",
    "Développement logiciel",
  ],
};

/** Opens the imprint and waits until the app has drawn its first section. */
export const openImprint = async (page: Page, baseURL: string) => {
  await page.goto(`${baseURL}${imprintPath}`);
  await expect(sections(page).first()).toBeVisible();
};

/** The level-2 headings of a page. */
export const sections = (page: Page): Locator =>
  page.getByRole("heading", { level: 2 });

/** The block of text and links under the section with this position. */
export const sectionBlock = (page: Page, index: number): Locator =>
  sections(page).nth(index).locator("xpath=following-sibling::*[1]");

/** The paragraph element which carries the title of a page. */
export const pageTitle = (page: Page, text: string | RegExp): Locator =>
  page.getByRole("paragraph").filter({
    hasText: typeof text === "string" ? new RegExp(`^${escape(text)}$`) : text,
  });

const escape = (text: string): string =>
  text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The links of the footer, in the order of the page. */
export const footerLinks = (page: Page): Locator =>
  page.locator("a[href='/impressum']").locator("xpath=..").locator("xpath=a");

/** The band of the footer: the box with the colored background. */
export const footerBand = (page: Page): Locator =>
  page.locator("a[href='/impressum']").locator("xpath=../../..");

/** The box of the footer which is pushed to the bottom of the page. */
export const footerRoot = (page: Page): Locator =>
  footerBand(page).locator("xpath=..");

export const footerHrefs = {
  imprint: "/impressum",
  terms: "https://www.hepl.ch/accueil/mentions/mentions-legales.html",
  school: "https://www.hepl.ch",
};

/** The tabs of the navigation bar of the page. */
export const tabs = (page: Page): Locator => page.getByRole("tab");

export const userMenu = (page: Page): Locator => page.getByTestId("user-menu");

export const signInButton = (page: Page): Locator =>
  page.getByTestId("sign-in-button");

/** The box of an element in the page, as numbers. */
export const boxOf = async (
  locator: Locator,
): Promise<{ x: number; y: number; width: number; height: number }> => {
  const box = await locator.boundingBox();
  if (!box) {
    throw new Error("the element has no box");
  }

  return box;
};

/** The computed style properties of an element. */
export const styleOf = (
  locator: Locator,
  properties: string[],
): Promise<Record<string, string>> =>
  locator.evaluate((element, names) => {
    const style = window.getComputedStyle(element);

    return Object.fromEntries(
      names.map((name) => [name, style.getPropertyValue(name)]),
    );
  }, properties);

/** The height of the whole document and of the window, in pixels. */
export const documentHeights = (
  page: Page,
): Promise<{ document: number; window: number; scroll: number }> =>
  page.evaluate(() => ({
    document: document.documentElement.getBoundingClientRect().height,
    window: window.innerHeight,
    scroll: document.documentElement.scrollHeight,
  }));

/** Words of a text which is as long as the number of characters says, at most. */
export const wordsUpTo = (words: string, length: number): string => {
  let text = "";
  while (text.length + words.length + 1 <= length) {
    text += `${words} `;
  }

  return text.trim();
};
