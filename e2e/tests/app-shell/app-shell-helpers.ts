/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { Locator, Page, WebSocket } from "@playwright/test";
import { expect } from "../../helpers";

export { chooseFrench } from "../task/solve-load-helpers";
export { watchReports } from "../classes/unsaved-changes-guard-helpers";

export const localizationKey = "localizationState";
export const authenticationKey = "authenticationState";

/** The texts of the login page, which every visitor can open. */
export const loginHeading = {
  en: "Welcome to ClassMosaic!",
  fr: "Connexion",
};

export const loginCardTitle = {
  en: "Teacher Login",
  fr: "Connexion Enseignant",
};

export const languageButton = (page: Page, name: "English" | "Français") =>
  page.getByRole("button", { name });

export const loginHeadingText = (page: Page, language: "en" | "fr"): Locator =>
  page.getByText(loginHeading[language], { exact: true });

/** Opens the login page and waits until the app has drawn it. */
export const openLogin = async (page: Page, baseURL: string) => {
  await page.goto(`${baseURL}/login`);
  await expect(page.getByTestId("signin-button")).toBeVisible();
};

/** The value of a local storage key, parsed, or undefined when it is not set. */
export const storedValue = (page: Page, key: string): Promise<unknown> =>
  page.evaluate((storageKey) => {
    const item = window.localStorage.getItem(storageKey);

    return item === null ? undefined : JSON.parse(item);
  }, key);

export const storedText = (page: Page, key: string): Promise<string | null> =>
  page.evaluate((storageKey) => window.localStorage.getItem(storageKey), key);

/**
 * Writes entries into local storage before the app starts, once per tab: a reload
 * does not write them again (the marker lives in the session storage of the tab).
 */
export const seedOnce = (page: Page, entries: Record<string, string>) =>
  page.addInitScript((values) => {
    if (window.sessionStorage.getItem("seeded")) {
      return;
    }
    window.sessionStorage.setItem("seeded", "yes");
    for (const [key, value] of Object.entries(values)) {
      window.localStorage.setItem(key, value);
    }
  }, entries);

/** Makes the browser report these languages, in this order. */
export const reportLanguages = (page: Page, languages: string[]) =>
  page.addInitScript((values) => {
    Object.defineProperty(window.navigator, "languages", {
      get: () => values,
    });
  }, languages);

/** The sockets the page opens, with what happened to each. */
export type SocketRecord = {
  url: string;
  closed: boolean;
};

export const watchSockets = (page: Page): { all: SocketRecord[] } => {
  const all: SocketRecord[] = [];
  page.on("websocket", (socket: WebSocket) => {
    const record = { url: socket.url(), closed: false };
    all.push(record);
    socket.on("close", () => {
      record.closed = true;
    });
  });

  return { all };
};

/** The hosts of all requests the page makes. */
export const watchHosts = (page: Page): { hosts: () => string[] } => {
  const hosts = new Set<string>();
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.protocol === "http:" || url.protocol === "https:") {
      hosts.add(url.host);
    }
  });

  return { hosts: () => [...hosts] };
};

/** How often the main frame of the page has loaded a document. */
export const watchDocumentLoads = (page: Page): { count: () => number } => {
  let loads = 0;
  page.on("framenavigated", (frame) => {
    if (frame === page.mainFrame()) {
      loads++;
    }
  });

  return { count: () => loads };
};

export const classManagerHeading = (page: Page): Locator =>
  page.getByText("Class Manager", { exact: true });

export const crashText =
  "Application error: a client-side exception has occurred";

/** The page of a crashed app: Next.js shows this text instead of the app. */
export const crashPage = (page: Page): Locator =>
  page.getByText(crashText, { exact: false });

/** A user menu is drawn only for a signed-in user. */
export const userMenu = (page: Page): Locator => page.getByTestId("user-menu");

export const signInButton = (page: Page): Locator =>
  page.getByText("Sign In", { exact: true });
