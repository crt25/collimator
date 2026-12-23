/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { APIRequestContext, Locator, Page } from "@playwright/test";
import { expect } from "../../helpers";
import { adminHeaders } from "../task/solve-submit-helpers";
import { createStoredJupyterTask } from "../task/task-actions-helpers";
import { createStoredTask } from "../task/task-form-fields-helpers";
import {
  createStoredClass,
  createStoredLesson,
  StoredLesson,
  unique,
} from "./session-form-fields-helpers";

export {
  answerWith,
  connectivityText,
  countRequests,
  genericLoadText,
  holdAnswer,
  spinner as loadingSpinner,
} from "../robustness/data-loading-helpers";
export { createStoredJupyterTask, createStoredTask };
export { patchLesson } from "./session-update-helpers";
export { updateElsewhere as renameTaskThroughApi } from "../task/task-update-helpers";
export { createStoredClass, createStoredLesson, unique };
export { breadcrumb, tab } from "../task/task-detail-pages-helpers";
export { sortIconOf } from "../task/task-list-helpers";
export type { StoredLesson };

export const tasksApiPath = "/api/v0/tasks";
export const emptyText = "There are no tasks yet.";

export const lessonApiPath = (
  classId: number | string,
  sessionId: number | string,
) => `/api/v0/classes/${classId}/sessions/${sessionId}`;
export const tasksPagePath = (
  classId: number | string,
  sessionId: number | string,
) => `/class/${classId}/session/${sessionId}/task`;
export const taskPagePath = (
  classId: number | string,
  sessionId: number | string,
  taskId: number | string,
  page = "detail",
) => `${tasksPagePath(classId, sessionId)}/${taskId}/${page}`;

export type TableSetup = {
  classId: number;
  className: string;
  sessionId: number;
  title: string;
  taskIds: number[];
  taskTitles: string[];
};

/** A class with a lesson that holds new tasks with the titles, in this order of the lesson. */
export const createTableSetup = async (
  request: APIRequestContext,
  apiURL: string,
  taskTitles: string[],
  options: { lessonOrder?: number[] } = {},
): Promise<TableSetup> => {
  const className = unique("table class");
  const classId = await createStoredClass(request, apiURL, className);
  const created: number[] = [];
  for (const title of taskTitles) {
    created.push(
      await createStoredTask(request, apiURL, {
        title,
        description: "A stored description.",
      }),
    );
  }
  const lessonTaskIds = options.lessonOrder
    ? options.lessonOrder.map((index) => created[index])
    : created;
  const title = unique("table lesson");
  const lesson = await createStoredLesson(request, apiURL, {
    classId,
    title,
    taskIds: lessonTaskIds,
  });

  return {
    classId,
    className,
    sessionId: lesson.sessionId,
    title,
    taskIds: created,
    taskTitles,
  };
};

/** A lesson of the class with the tasks, through the API. */
export const createLessonOf = async (
  request: APIRequestContext,
  apiURL: string,
  classId: number,
  taskIds: number[],
): Promise<number> =>
  (
    await createStoredLesson(request, apiURL, {
      classId,
      title: unique("other lesson"),
      taskIds,
    })
  ).sessionId;

/** `count` tasks titled "<prefix> 01", "<prefix> 02", ... in a lesson. */
export const createManyTasksSetup = async (
  request: APIRequestContext,
  apiURL: string,
  prefix: string,
  count: number,
): Promise<TableSetup> =>
  createTableSetup(
    request,
    apiURL,
    Array.from(
      { length: count },
      (_, index) => `${prefix} ${String(index + 1).padStart(2, "0")}`,
    ),
  );

export const deleteTaskThroughApi = async (
  request: APIRequestContext,
  apiURL: string,
  taskId: number,
) => {
  const response = await request.delete(`${apiURL}${tasksApiPath}/${taskId}`, {
    headers: adminHeaders(),
  });
  expect(response.status()).toBe(200);
};

export const table = (page: Page): Locator =>
  page.getByTestId("session-task-list");

export const rows = (page: Page): Locator => table(page).locator("tbody tr");

export const titleCells = (page: Page): Locator =>
  table(page).locator("tbody [data-testid^='task-'][data-testid$='-title']");

export const rowOf = (page: Page, taskId: number): Locator =>
  rows(page).filter({ has: page.getByTestId(`task-${taskId}-title`) });

export const headerOf = (page: Page, name: string): Locator =>
  table(page).getByRole("columnheader", { name, exact: true });

export const detailsButton = (page: Page, taskId: number): Locator =>
  page.getByTestId(`task-${taskId}-details-button`);

export const nextButton = (page: Page): Locator =>
  page.getByRole("button", { name: "Next", exact: true });
export const previousButton = (page: Page): Locator =>
  page.getByRole("button", { name: "Previous", exact: true });

/** The shown titles in the order of the rows. */
export const shownTitles = (page: Page): Promise<string[]> =>
  titleCells(page).allTextContents();

export const expectTitles = (page: Page, titles: string[]) =>
  expect(titleCells(page)).toHaveText(titles);

/** Opens the task list of a lesson and waits for the table or the empty state. */
export const openTasks = async (
  page: Page,
  baseURL: string,
  classId: number | string,
  sessionId: number | string,
): Promise<void> => {
  await page.goto(`${baseURL}${tasksPagePath(classId, sessionId)}`);
  // the first request of a page can be slow on a loaded machine
  await expect(
    rows(page).first().or(page.getByTestId("empty-state-content")),
  ).toBeVisible({ timeout: 20_000 });
};

/** The tabs of the task pages by test id, in the order of the page. */
export const taskTabIds = [
  "task-instance-details-tab",
  "task-instance-reference-solutions-tab",
  "task-instance-student-results-tab",
  "task-instance-analysis-tab",
  "task-instance-dissimilar-solutions-tab",
  "task-instance-dissimilar-pairs-tab",
  "task-instance-showcase-tab",
];

export const taskTabs = (page: Page): Locator =>
  page.locator("[data-testid^='task-instance-'][data-testid$='-tab']");

/** Leaves the Tasks tab for the Progress tab and comes back to the Tasks tab. */
export const leaveAndComeBack = async (page: Page) => {
  await page.getByTestId("session-progress-tab").click();
  await page.waitForURL(/\/progress$/);
  await page.getByTestId("session-tasks-tab").click();
  await page.waitForURL(/\/task$/);
};
