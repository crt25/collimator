/* eslint-disable @typescript-eslint/explicit-function-return-type */
import * as fs from "fs";
import { BrowserContext, Page } from "@playwright/test";
import { adminFile } from "../../authentication-helpers";
import { expect } from "../../helpers";

export {
  anonymizationKey,
  anonymizationLabel,
  anonymizationSwitch,
  languageTrigger,
  makeClass,
  openPage,
  signInButton,
  userMenu,
} from "../header/header-and-language-helpers";
export {
  authenticationKey,
  localizationKey,
  seedOnce,
  storedText,
  storedValue,
} from "../app-shell/app-shell-helpers";
export { chooseFrench } from "../task/solve-load-helpers";

import { authenticationKey } from "../app-shell/app-shell-helpers";

export const defaultState = { version: "2" };

/** The key which holds the state of the provider while a sign-in is running. */
export const providerStateKey = "openIdConnect";

/** The stored sign-in of the admin, as the text which local storage holds. */
export const storedAdminState = (): string => {
  const storage = JSON.parse(fs.readFileSync(adminFile, "utf-8")) as Record<
    string,
    string
  >;

  return storage[authenticationKey];
};

/**
 * Stores the sign-in of the admin before the first document of each tab loads.
 * Later documents of the tab (a reload) do not store it again, so a test can
 * change what is stored and see what the app makes of it.
 */
export const seedAdminOnce = (context: BrowserContext) =>
  context.addInitScript(
    ({ key, value }) => {
      if (window.location.hostname !== "localhost") {
        return;
      }
      if (window.sessionStorage.getItem("seededAdmin")) {
        return;
      }
      window.sessionStorage.setItem("seededAdmin", "yes");
      window.localStorage.setItem(key, value);
    },
    { key: authenticationKey, value: storedAdminState() },
  );

/** Replaces a stored value from inside the page. */
export const store = (page: Page, key: string, value: string) =>
  page.evaluate(
    ({ storageKey, text }) => window.localStorage.setItem(storageKey, text),
    { storageKey: key, text: value },
  );

/** Changes the stored sign-in state as an object, from inside the page. */
export const changeStoredState = (
  page: Page,
  change: Record<string, unknown>,
) =>
  page.evaluate(
    ({ key, values }) => {
      const state = JSON.parse(window.localStorage.getItem(key)!);
      window.localStorage.setItem(key, JSON.stringify({ ...state, ...values }));
    },
    { key: authenticationKey, values: change },
  );

export const loginAddress = (baseURL: string, redirect?: string): string =>
  redirect ? `${baseURL}/login?redirectUri=${redirect}` : `${baseURL}/login`;

/** Waits until the page which was open on a protected page is the login page. */
export const expectSignedOut = async (page: Page) => {
  await page.waitForURL((url) => url.pathname === "/login");
  await expect(page.getByTestId("signin-button")).toBeVisible();
};

/** Records the keys of the storage events the page receives from other tabs. */
export const watchStorageEvents = async (page: Page) => {
  await page.evaluate(() => {
    const target = window as unknown as { storageEvents: (string | null)[] };
    target.storageEvents = [];
    window.addEventListener("storage", (event) => {
      target.storageEvents.push(event.key);
    });
  });

  return (): Promise<(string | null)[]> =>
    page.evaluate(
      () =>
        (window as unknown as { storageEvents: (string | null)[] })
          .storageEvents,
    );
};
