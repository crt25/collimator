/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { readFileSync } from "fs";
import { BrowserContext, Locator, Page, Request } from "@playwright/test";
import { expect } from "../../helpers";
import {
  authenticationKey,
  storedAdminState,
  userMenu,
} from "./auth-state-helpers";

export {
  authenticationKey,
  expectSignedOut,
  seedAdminOnce,
  storedValue,
  userMenu,
} from "./auth-state-helpers";
export { chooseFrench } from "../task/solve-load-helpers";

/** The own text of the pages a signed-in user can reach, one per route. */
export const pageHeadings = {
  "/class": "Class Manager",
  "/task": "Task Bank",
  "/user": "User Manager",
} as const;

export const heading = (page: Page, name: string): Locator =>
  page.getByText(name, { exact: true });

export const adminHomeHeading = (page: Page): Locator =>
  heading(page, "Admin Dashboard");

export const teacherHomeHeading = (page: Page): Locator =>
  heading(page, "Teacher Dashboard");

/** The card of the home page which leads to the route and has this name. */
export const homeCard = (page: Page, route: string, name: string): Locator =>
  page.locator(`a[href="${route}"]`).filter({ hasText: name });

/** The messages of the French translation, as the app ships them. */
export const frenchMessages = (): Record<string, { message: string }> =>
  JSON.parse(
    readFileSync(
      new URL("../../../frontend/content/locales/fr.json", import.meta.url),
      "utf-8",
    ),
  );

/** The stored sign-in of the admin with other values, as text. */
export const storedStateWith = (change: Record<string, unknown>): string =>
  JSON.stringify({ ...JSON.parse(storedAdminState()), ...change });

/**
 * Stores a sign-in state before the first document of each tab loads. Later
 * documents of the tab (a reload) do not store it again.
 *
 * The sign-in of the admin with the role changed is the only teacher which
 * fast mode can have (no identity provider): the backend still treats the login
 * as the admin's, so only the decisions of the frontend are a teacher's.
 */
export const seedStateOnce = (context: BrowserContext, text: string) =>
  context.addInitScript(
    ({ key, value }) => {
      if (window.location.hostname !== "localhost") {
        return;
      }
      if (window.sessionStorage.getItem("seededState")) {
        return;
      }
      window.sessionStorage.setItem("seededState", "yes");
      window.localStorage.setItem(key, value);
    },
    { key: authenticationKey, value: text },
  );

export const seedTeacherOnce = (context: BrowserContext) =>
  seedStateOnce(context, storedStateWith({ role: "TEACHER" }));

/** The address of the login page for a visitor who wanted to go to the route. */
export const loginFor = (baseURL: string, route: string): string =>
  `${baseURL}/login?redirectUri=${route}`;

/** Waits until the page is on the login page with exactly this redirect text. */
export const expectLoginRedirect = async (
  page: Page,
  baseURL: string,
  route: string,
) => {
  await page.waitForURL(loginFor(baseURL, route));
  await expect(page.getByTestId("signin-button")).toBeVisible();
};

/**
 * The addresses the main frame has been at, in order. The same address twice in
 * a row is one visit (the frame reports a document and its history update).
 */
export const watchNavigations = (page: Page): { urls: () => string[] } => {
  const urls: string[] = [];
  page.on("framenavigated", (frame) => {
    if (frame === page.mainFrame() && urls.at(-1) !== frame.url()) {
      urls.push(frame.url());
    }
  });

  return { urls: () => [...urls] };
};

const userRequest = (request: Request): boolean =>
  request.method() === "GET" &&
  /\/api\/v0\/users\/\d+$/.test(new URL(request.url()).pathname);

/** The requests for one user, which is what the expiry check sends. */
export const watchUserRequests = (page: Page): { all: () => Request[] } => {
  const all: Request[] = [];
  page.on("request", (request) => {
    if (userRequest(request)) {
      all.push(request);
    }
  });

  return { all: () => [...all] };
};

export const userPath = /\/api\/v0\/users\/\d+$/;

export const signOutThroughMenu = async (page: Page) => {
  await userMenu(page).click();
  await page.getByRole("menuitem", { name: "Sign Out" }).click();
};

/**
 * A round trip to the server of the page, after which every request the page
 * started before it has been seen: for a test which shows that nothing was
 * sent, without waiting for a time.
 */
export const settle = (page: Page) =>
  page.evaluate(() =>
    fetch(window.location.href, { method: "HEAD" }).then(() => undefined),
  );
