/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { Locator, Page } from "@playwright/test";
import { expect } from "../../helpers";
import { stubTask, titles } from "./task-visibility-helpers";
import { tasksPath } from "./task-form-submit-helpers";
import type { StubTask } from "./task-visibility-helpers";

export type { StubTask };
export {
  emptyListText,
  filterLabels,
  loadErrorText,
  openTaskBank,
  rowOf,
  rows,
  routeTaskList,
  choose,
  stubTask,
  titles,
  trigger as filterTrigger,
} from "./task-visibility-helpers";
export {
  confirmButton,
  cancelButton,
  modal,
  toast,
  countDeletes,
  waitForDelete,
  taskStatus,
  createStoredTask,
  unique,
} from "./task-actions-helpers";
export {
  expectNotShown,
  failRequests,
  routeEditor,
} from "./task-form-submit-helpers";
export { chooseFrench } from "./solve-load-helpers";
export {
  createUsedLesson,
  deleteTaskThroughApi,
} from "./task-detail-pages-helpers";
export { closeStudents } from "./solve-submit-helpers";
export {
  inLessonWithStudentsText,
  otherUsersLessonText,
  taskPath,
} from "./task-form-submit-helpers";

export const deletedText = "Successfully deleted the task";
export const deleteFailedText =
  "There was an error deleting the task. Please try again!";
export const genericApiErrorText =
  "An unexpected error occurred. Please try again later.";

export const headerOf = (page: Page, name: string): Locator =>
  page.getByRole("columnheader", { name, exact: true });
export const titleHeader = (page: Page): Locator => headerOf(page, "Title");

/** The markup of the sort icon of a header, or null when it has none. */
export const sortIconOf = async (header: Locator): Promise<string | null> => {
  const icon = header.locator("svg");
  if ((await icon.count()) === 0) {
    return null;
  }

  return icon.first().innerHTML();
};

export const nextButton = (page: Page): Locator =>
  page.getByRole("button", { name: "Next", exact: true });
export const previousButton = (page: Page): Locator =>
  page.getByRole("button", { name: "Previous", exact: true });

export const deleteButton = (page: Page, taskId: number): Locator =>
  page.getByTestId(`task-${taskId}-delete-button`);
export const detailsButton = (page: Page, taskId: number): Locator =>
  page.getByTestId(`task-${taskId}-details-button`);
export const createButton = (page: Page): Locator =>
  page.getByTestId("task-create-button");

/** The titles as the table shows them, waiting until they are exactly these. */
export const expectTitles = async (page: Page, expected: string[]) => {
  await expect(titles(page)).toHaveText(expected);
};

/** Asks to delete the task of the row and waits for the question. */
export const askToDeleteFromList = async (page: Page, taskId: number) => {
  await deleteButton(page, taskId).click();
  await expect(page.getByTestId("confirmation-modal")).toBeVisible();
};

/** A title which sorts as its text and does not depend on the real data. */
export const sortedStubs = (
  prefix: string,
  count: number,
  isPublic = false,
): StubTask[] => {
  const result: StubTask[] = [];
  for (let i = 0; i < count; i++) {
    result.push(stubTask(`${prefix} ${String(i).padStart(2, "0")}`, isPublic));
  }

  return result;
};

/**
 * Lets the real list through but keeps only the given tasks, so that the tasks
 * of other specs in the shared database neither fill pages nor get in the way.
 * A request which is still running when the test ends is left unanswered.
 */
export const routeRealTasks = async (page: Page, taskIds: number[]) => {
  await page.route(
    (url) => url.pathname === tasksPath,
    async (route) => {
      if (route.request().method() !== "GET") {
        return route.fallback();
      }
      try {
        const response = await route.fetch();
        const body: { id: number }[] = await response.json();
        await route.fulfill({
          response,
          json: body.filter((task) => taskIds.includes(task.id)),
        });
      } catch {
        // the page went away while the answer was on its way
      }
    },
  );
};
