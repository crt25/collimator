/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { APIRequestContext, Locator, Page } from "@playwright/test";
import { expect } from "../../helpers";
import { adminHeaders } from "../task/solve-submit-helpers";
import { createStoredTask } from "../task/task-form-fields-helpers";
import {
  createStoredClass,
  createStoredLesson,
  StoredLesson,
  unique,
} from "./session-form-fields-helpers";

export {
  answerWith,
  holdAnswer,
  makeGate,
} from "../robustness/data-loading-helpers";
export { chooseFrench } from "../task/task-view-helpers";
export { breadcrumb } from "../task/task-detail-pages-helpers";
export { startLesson } from "./session-update-helpers";
export { createStoredClass, createStoredLesson, createStoredTask, unique };
export type { StoredLesson };

export const deletedText = "Lesson deleted successfully";
export const deleteFailedText =
  "There was an error deleting the lesson. Please try again!";
export const deleteQuestion =
  "Are you sure? You can't undo this action afterwards.";
export const privateInfo =
  "This Lesson will be shared privately. Students will need to login to join the lesson.";
export const anonymousInfo =
  "This Lesson will be shared anonymously. Anyone with this link can join the lesson.";

export type LessonPage = "detail" | "task" | "progress";
export const lessonPages: LessonPage[] = ["detail", "task", "progress"];

export type LessonRef = { classId: number; sessionId: number };

export const lessonPath = (lesson: LessonRef) =>
  `/api/v0/classes/${lesson.classId}/sessions/${lesson.sessionId}`;
export const pagePath = (lesson: LessonRef, which: LessonPage | string) =>
  `/class/${lesson.classId}/session/${lesson.sessionId}/${which}`;
export const listPath = (classId: number) => `/class/${classId}/session`;

export type ActionsSetup = {
  classId: number;
  className: string;
  taskId: number;
  lessons: StoredLesson[];
};

/** A class with one stored task and lessons which hold it, through the API. */
export const createActionsSetup = async (
  request: APIRequestContext,
  apiURL: string,
  lessons: { title?: string; isAnonymous?: boolean }[] = [{}],
): Promise<ActionsSetup> => {
  const className = unique("actions class");
  const classId = await createStoredClass(request, apiURL, className);
  const taskId = await createStoredTask(request, apiURL, {
    title: unique("actions task"),
    description: "A stored description.",
  });
  const created: StoredLesson[] = [];
  for (const lesson of lessons) {
    created.push(
      await createStoredLesson(request, apiURL, {
        classId,
        title: lesson.title ?? unique("actions lesson"),
        taskIds: [taskId],
        isAnonymous: lesson.isAnonymous ?? true,
      }),
    );
  }

  return { classId, className, taskId, lessons: created };
};

export const trigger = (page: Page, sessionId: number): Locator =>
  page.getByTestId(`session-${sessionId}-actions-dropdown-button`);
export const deleteItem = (page: Page, sessionId: number): Locator =>
  page.getByTestId(`session-${sessionId}-delete-button`);
// the copy item has no test id
export const copyItem = (page: Page, name = "Copy Lesson Link"): Locator =>
  page.getByRole("menuitem", { name, exact: true });
export const menuItems = (page: Page): Locator => page.getByRole("menuitem");

export const modal = (page: Page): Locator =>
  page.getByTestId("confirmation-modal");
export const confirmButton = (page: Page): Locator =>
  page.getByTestId("confirm-button");
export const cancelButton = (page: Page): Locator =>
  modal(page).getByRole("button", { name: "Cancel", exact: true });
export const closeIcon = (page: Page): Locator =>
  modal(page).locator("[data-part=close-trigger]");

export const shareModal = (page: Page): Locator =>
  page.getByTestId("share-modal");
export const linkInput = (page: Page): Locator =>
  shareModal(page).locator("input");
export const shareClose = (page: Page): Locator =>
  shareModal(page).locator("[data-part=close-trigger]");

export const toast = (page: Page, text: string): Locator =>
  page.locator("[data-scope=toast][data-part=root]").filter({ hasText: text });

export const tabIds: Record<LessonPage, string> = {
  detail: "session-lesson-details-tab",
  task: "session-tasks-tab",
  progress: "session-progress-tab",
};
export const tabTrigger = (page: Page, which: LessonPage): Locator =>
  page.getByTestId(tabIds[which]);

/** Opens one of the three pages of the lesson and waits until its menu is there. */
export const openLessonPage = async (
  page: Page,
  baseURL: string,
  lesson: LessonRef,
  which: LessonPage = "detail",
) => {
  await page.goto(`${baseURL}${pagePath(lesson, which)}`);
  await expect(trigger(page, lesson.sessionId)).toBeVisible({
    timeout: 20_000,
  });
};

export const openMenu = async (page: Page, sessionId: number) => {
  await trigger(page, sessionId).click();
  await expect(deleteItem(page, sessionId)).toBeVisible();
};

/** Opens the menu, chooses delete and waits for the question. */
export const askToDelete = async (page: Page, sessionId: number) => {
  await openMenu(page, sessionId);
  await deleteItem(page, sessionId).click();
  await expect(modal(page)).toBeVisible();
};

/** Opens the menu, chooses the copy item and waits for the dialog. */
export const openShare = async (page: Page, sessionId: number) => {
  await openMenu(page, sessionId);
  await copyItem(page).click();
  await expect(shareModal(page)).toBeVisible();
  await expect(linkInput(page)).toHaveValue(/\/join\?key=/);
};

const isDeleteOf =
  (lesson: LessonRef) => (request: { method(): string; url(): string }) =>
    request.method() === "DELETE" &&
    new URL(request.url()).pathname === lessonPath(lesson);

/** Counts the DELETE requests of the lesson which leave the page. */
export const countDeletes = (
  page: Page,
  lesson: LessonRef,
): { count: number } => {
  const counter = { count: 0 };
  page.on("request", (request) => {
    if (isDeleteOf(lesson)(request)) {
      counter.count++;
    }
  });

  return counter;
};

export const waitForDelete = (page: Page, lesson: LessonRef) =>
  page.waitForResponse((response) => isDeleteOf(lesson)(response.request()));

/** The status the backend gives for the lesson: 200 while it exists. */
export const lessonStatus = async (
  request: APIRequestContext,
  apiURL: string,
  lesson: LessonRef,
): Promise<number> =>
  (
    await request.get(`${apiURL}${lessonPath(lesson)}`, {
      headers: adminHeaders(),
    })
  ).status();

/** Deletes the lesson behind the back of the page. */
export const deleteThroughApi = async (
  request: APIRequestContext,
  apiURL: string,
  lesson: LessonRef,
) => {
  const response = await request.delete(`${apiURL}${lessonPath(lesson)}`, {
    headers: adminHeaders(),
  });
  expect(response.status()).toBe(200);
};

/** The rows of the lesson list which carry the title cells. */
export const titleCells = (page: Page): Locator =>
  page.getByTestId("session-list").locator("tbody [data-testid$='-title']");

export const escapeRegExp = (text: string): string =>
  text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The pattern of the join link of a lesson. */
export const joinLink = (origin: string, lesson: LessonRef): RegExp =>
  new RegExp(
    `^${escapeRegExp(origin)}/class/${lesson.classId}/session/${lesson.sessionId}/join\\?key=[A-Za-z0-9_-]{86}$`,
  );

/** The selected state of a tab: the tab is marked by its attribute. */
export const expectActiveTab = async (page: Page, which: LessonPage) => {
  for (const other of lessonPages) {
    await expect(tabTrigger(page, other)).toHaveAttribute(
      "aria-selected",
      other === which ? "true" : "false",
    );
  }
};
