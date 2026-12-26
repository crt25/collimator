/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { APIRequestContext, Locator, Page } from "@playwright/test";
import { expect } from "../../helpers";
import {
  createStoredClass,
  createStoredLesson,
  createStoredTask,
  unique,
} from "../sessions/session-task-table-helpers";
import {
  ListedClass,
  ListedUser,
  classNameCells,
  fakeClass,
  fakeUser,
  focusUntil,
  header,
  mockClassList,
  mockUsers,
  openClasses,
  openUsers,
  pagerButton,
  searchBox,
  sortIconOf,
  userNameCells,
} from "./data-table-state-helpers";

export {
  classNameCells,
  fakeClass,
  fakeUser,
  focusUntil,
  header,
  mockClassList,
  mockUsers,
  openClasses,
  openUsers,
  pagerButton,
  searchBox,
  sortIconOf,
  userNameCells,
};
export type { ListedClass, ListedUser };
export { chooseFrench } from "./data-table-state-helpers";
export { emptyText as classesEmptyText } from "../classes/class-list-helpers";
export { emptyText as studentsEmptyText } from "../classes/class-students-helpers";
export { emptyStateText as lessonsEmptyText } from "../sessions/session-list-helpers";
export { emptyListText as tasksEmptyText } from "../task/task-visibility-helpers";
export { makeGate, spinner } from "../robustness/data-loading-helpers";

/** The body rows of the table of the page. */
export const bodyRows = (page: Page): Locator => page.locator("tbody tr");

/** The pager under the table. */
export const pagination = (page: Page): Locator =>
  page.getByRole("navigation", { name: "pagination" });

/** The buttons of the page numbers in the pager (no ellipsis, no arrows). */
export const numberButtons = (page: Page): Locator =>
  pagination(page).getByRole("button").filter({ hasText: /^\d+$/ });

/** The button of one page number. */
export const numberButton = (page: Page, number: number): Locator =>
  pagination(page)
    .getByRole("button")
    .filter({ hasText: new RegExp(`^${number}$`) });

/** The numbers of the page buttons as they are drawn, in order. */
export const shownNumbers = async (page: Page): Promise<number[]> =>
  (await numberButtons(page).allTextContents()).map(Number);

/** Names "<prefix> 01" to "<prefix> NN" from the number `from` to `to`. */
export const namesFrom = (
  from: number,
  to: number,
  prefix = "Class",
): string[] =>
  Array.from(
    { length: to - from + 1 },
    (_, index) => `${prefix} ${String(from + index).padStart(2, "0")}`,
  );

/** `count` users named "<prefix> 01", "<prefix> 02", ... in this order. */
export const numberedUsers = (
  count: number,
  prefix = "Rendering",
): ListedUser[] =>
  namesFrom(1, count, prefix).map((name) => ({
    ...fakeUser(name),
    // a fixed address: a random one would make every answer a different data set
    email: `${name.toLowerCase().replace(/\s+/g, ".")}@example.com`,
  }));

/** The page of the pager which is marked as the current one, as a number. */
export const currentPage = async (page: Page): Promise<number | null> => {
  const buttons = await numberButtons(page).all();
  for (const button of buttons) {
    if ((await button.getAttribute("aria-current")) === "page") {
      return Number(await button.textContent());
    }
  }

  return null;
};

/** Expects the page `number` to be the only page marked as current. */
export const expectCurrentPage = async (page: Page, number: number) => {
  await expect(numberButton(page, number)).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(pagination(page).locator("[aria-current='page']")).toHaveCount(
    1,
  );
};

/** Expects no pager at all: no arrows and no numbers. */
export const expectNoPager = async (page: Page) => {
  await expect(pagerButton(page, "Previous")).toHaveCount(0);
  await expect(pagerButton(page, "Next")).toHaveCount(0);
  await expect(pagination(page)).toHaveCount(0);
};

/** The visible text of the rows, as one line per row. */
export const rowTexts = (page: Page): Promise<string[]> =>
  bodyRows(page).allTextContents();

/**
 * A class with a lesson for signed-in students (not anonymous) which holds new
 * tasks with the given titles, in this order.
 */
export const createNamedLesson = async (
  request: APIRequestContext,
  apiURL: string,
  taskTitles: string[],
): Promise<{ classId: number; sessionId: number; taskIds: number[] }> => {
  const classId = await createStoredClass(
    request,
    apiURL,
    unique("table class"),
  );
  const taskIds: number[] = [];
  for (const title of taskTitles) {
    taskIds.push(
      await createStoredTask(request, apiURL, {
        title,
        description: "A stored description.",
      }),
    );
  }
  const lesson = await createStoredLesson(request, apiURL, {
    classId,
    title: unique("table lesson"),
    taskIds,
    isAnonymous: false,
  });

  return { classId, sessionId: lesson.sessionId, taskIds };
};
