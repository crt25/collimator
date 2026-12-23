import { APIRequestContext, Locator, Page } from "@playwright/test";
import { expect } from "../../helpers";
import { adminHeaders } from "../task/solve-submit-helpers";

export const usersPath = "/api/v0/users";

export const genericError =
  "An error occurred while loading this content. Please try again later.";
export const networkError =
  "The server could not be reached. Please check your internet connection and try again.";

export type ListedUser = {
  id: number;
  name: string | null;
  type: "ADMIN" | "TEACHER";
  email?: string;
};

export const suffix = (): string =>
  `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** A name which no other user has (users stay in the database). */
export const uniqueName = (): string => `ul ${suffix()}`;

let nextFakeId = 900_000;

/** A user for a mocked response: its id exists in no database. */
export const fakeUser = (
  name: string | null,
  type: "ADMIN" | "TEACHER" = "TEACHER",
): ListedUser => ({ id: nextFakeId++, name, type });

export const toDto = (user: ListedUser): Record<string, unknown> => ({
  id: user.id,
  name: user.name,
  type: user.type,
  email: user.email ?? `fake.${user.id}.${suffix()}@example.com`,
  authenticationProvider: "MICROSOFT",
  oidcSub: null,
  publicKeyId: null,
});

const isListRequest = (url: URL, method: string): boolean =>
  method === "GET" && url.pathname === usersPath;

const cors = { "Access-Control-Allow-Origin": "*" };

/** Answers the list request with these users, in this order. */
export const mockList = (page: Page, users: ListedUser[]): Promise<unknown> =>
  page.route(
    (url) => url.pathname === usersPath,
    (route) => {
      if (
        !isListRequest(new URL(route.request().url()), route.request().method())
      ) {
        return route.fallback();
      }

      return route.fulfill({
        status: 200,
        contentType: "application/json",
        headers: cors,
        body: JSON.stringify(users.map(toDto)),
      });
    },
  );

/** Answers the list request with an error status or a network failure. */
export const failList = (
  page: Page,
  how: { status: number } | "abort",
): Promise<unknown> =>
  page.route(
    (url) => url.pathname === usersPath,
    (route) => {
      if (route.request().method() !== "GET") {
        return route.fallback();
      }
      if (how === "abort") {
        return route.abort();
      }

      return route.fulfill({
        status: how.status,
        contentType: "application/json",
        headers: cors,
        body: JSON.stringify({ message: "refused by the test" }),
      });
    },
  );

/** Holds the list response until released; the users are then served. */
export const holdList = async (
  page: Page,
  users: ListedUser[],
): Promise<{ release: () => void }> => {
  let release = (): void => {};
  const held = new Promise<void>((resolve) => (release = resolve));

  await page.route(
    (url) => url.pathname === usersPath,
    async (route) => {
      if (route.request().method() !== "GET") {
        return route.fallback();
      }
      await held;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        headers: cors,
        body: JSON.stringify(users.map(toDto)),
      });
    },
  );

  return { release };
};

/** Creates a user through the API and returns its id. */
export const createStoredUser = async (
  request: APIRequestContext,
  apiURL: string,
  name: string,
  type: "ADMIN" | "TEACHER" = "TEACHER",
): Promise<number> => {
  const response = await request.post(`${apiURL}${usersPath}`, {
    headers: adminHeaders(),
    data: {
      name,
      email: `ul.${suffix()}@example.com`,
      authenticationProvider: "MICROSOFT",
      type,
    },
  });
  expect(response.status()).toBe(201);

  return (await response.json()).id;
};

export const deleteStoredUser = async (
  request: APIRequestContext,
  apiURL: string,
  id: number,
): Promise<void> => {
  const response = await request.delete(`${apiURL}${usersPath}/${id}`, {
    headers: adminHeaders(),
  });
  expect(response.ok()).toBe(true);
};

export const nameCells = (page: Page): Locator =>
  page.getByTestId(/^user-\d+-name$/);

export const rowOf = (page: Page, id: number): Locator =>
  page.getByRole("row").filter({ has: page.getByTestId(`user-${id}-name`) });

export const searchBox = (page: Page): Locator =>
  page.getByTestId("table-search-input");

export const createButton = (page: Page): Locator =>
  page.getByTestId("user-create-button");

export const header = (page: Page, name: string): Locator =>
  page.getByRole("columnheader", { name, exact: true });

export const pagerButton = (page: Page, name: "Next" | "Previous"): Locator =>
  page.getByRole("button", { name, exact: true });

export const spinner = (page: Page): Locator =>
  page.locator(".p-progress-spinner");
