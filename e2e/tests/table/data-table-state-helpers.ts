/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { Locator, Page } from "@playwright/test";
import { expect } from "../../helpers";
import {
  ListedClass,
  fakeClass,
  header,
  mockClassList,
  nameCells as classNameCells,
  pagerButton,
  searchBox,
  sortIconOf,
} from "../classes/class-list-helpers";
import {
  ListedUser,
  fakeUser,
  toDto,
  usersPath,
  nameCells as userNameCells,
} from "../users/user-list-helpers";

export {
  fakeClass,
  fakeUser,
  header,
  mockClassList,
  pagerButton,
  searchBox,
  sortIconOf,
};
export type { ListedClass, ListedUser };
export { classNameCells, userNameCells };
export { focusUntil } from "../robustness/data-loading-helpers";
export { expectKnownDefect } from "../task/task-form-fields-helpers";
export { chooseFrench } from "../task/solve-load-helpers";

/** The names of the classes in the order they are shown on the page. */
export const classNamesOf = (classes: ListedClass[]): string[] =>
  classes.map((klass) => klass.name);

/** The teacher cells of the shown rows of the class list. */
export const teacherCells = (page: Page): Locator =>
  page.locator("tbody tr td:nth-child(2)");

/** `count` classes named "<prefix> 01", "<prefix> 02", ... in this order. */
export const numberedClasses = (
  count: number,
  prefix = "Class",
): ListedClass[] =>
  Array.from({ length: count }, (_, index) =>
    fakeClass(`${prefix} ${String(index + 1).padStart(2, "0")}`),
  );

/** Letters instead of digits, for names that must not contain a digit. */
const letters = "abcdefghijklmnopqrstuvwxyz";

/**
 * Names for a list of twelve rows: the given names first, then fillers which
 * sort after all of them, then the two names for rows eleven and twelve.
 */
export const twelveNames = (
  first: string[],
  tail: [string, string],
): string[] => {
  const fillers = Array.from(
    { length: 10 - first.length },
    (_, index) => `zz filler ${letters[index]}`,
  );

  return [...first, ...fillers, ...tail];
};

/** The first page of a list, as ten names. */
export const firstTen = (names: string[]): string[] => names.slice(0, 10);

/** Opens `/class` with these classes and waits until the first one is there. */
export const openClasses = async (
  page: Page,
  baseURL: string,
  classes: ListedClass[],
) => {
  const list = await mockClassList(page, classes);
  await page.goto(`${baseURL}/class`);
  await expect(classNameCells(page).first()).toBeAttached();

  return list;
};

/**
 * Answers the user list with these users, which the test may change before
 * the next request, and counts the requests.
 */
export const mockUsers = async (page: Page, users: ListedUser[]) => {
  const list = { users, requests: 0 };

  await page.route(
    (url) => url.pathname === usersPath,
    async (route) => {
      if (route.request().method() !== "GET") {
        return route.fallback();
      }
      list.requests++;
      try {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          headers: { "Access-Control-Allow-Origin": "*" },
          body: JSON.stringify(list.users.map(toDto)),
        });
      } catch {
        // the page went away while the answer was on its way
      }
    },
  );

  return list;
};

/** Opens `/user` with these users and waits until the first one is there. */
export const openUsers = async (
  page: Page,
  baseURL: string,
  users: ListedUser[],
) => {
  const list = await mockUsers(page, users);
  await page.goto(`${baseURL}/user`);
  await expect(userNameCells(page).first()).toBeAttached();

  return list;
};
