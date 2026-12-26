/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { APIRequestContext, Locator, Page, Request } from "@playwright/test";
import { expect } from "../../helpers";
import { adminHeaders } from "../task/solve-submit-helpers";
import {
  createStoredLesson,
  createStoredTasks,
  StoredLesson,
} from "../sessions/session-form-fields-helpers";
import {
  classPath,
  createStoredClass,
  uniqueName,
} from "./class-update-helpers";

export {
  answerWith,
  chooseFrench,
  expectNotShown,
  failRequests,
  holdAnswer,
  holdRequests,
  jsonAnswer,
  routeRealClasses,
  rowOf,
} from "./class-list-helpers";
export { breadcrumb, spinner } from "./class-update-helpers";
export { countRequests } from "../robustness/data-loading-helpers";
export { expectKnownDefect } from "../task/task-form-fields-helpers";
export { pushRoute } from "../sessions/session-create-helpers";
export { classPath, createStoredClass, createStoredTasks, uniqueName };
export type { StoredLesson };

export const deletedText = "Class deleted successfully";
export const deleteFailedText =
  "There was an error deleting the class. Please try again!";
export const deleteQuestion =
  "Are you sure? You can't undo this action afterwards.";

export type ClassPage = "detail" | "session" | "students";
export const classPages: ClassPage[] = ["detail", "session", "students"];

export const tabIds: Record<ClassPage, string> = {
  detail: "class-details-tab",
  session: "class-sessions-tab",
  students: "class-students-tab",
};
export const tabNames: Record<ClassPage, string> = {
  detail: "Class Details",
  session: "Lessons",
  students: "Students",
};

export const pageOf = (classId: number, which: string): string =>
  `/class/${classId}/${which}`;

/** A class of the admin made through the API, with a name of its own. */
export type MadeClass = { id: number; name: string };

export const makeClass = async (
  request: APIRequestContext,
  apiURL: string,
  label = "actions",
): Promise<MadeClass> => {
  const name = `${label} ${uniqueName()}`;

  return { id: await createStoredClass(request, apiURL, name), name };
};

/** A lesson in the class, made through the API. */
export const makeLesson = (
  request: APIRequestContext,
  apiURL: string,
  classId: number,
  title = `actions lesson ${uniqueName()}`,
  taskIds: number[] = [],
): Promise<StoredLesson> =>
  createStoredLesson(request, apiURL, {
    classId,
    title,
    taskIds,
    isAnonymous: true,
  });

export const trigger = (page: Page, classId: number): Locator =>
  page.getByTestId(`class-${classId}-actions-dropdown-button`);
export const deleteItem = (page: Page, classId: number): Locator =>
  page.getByTestId(`class-${classId}-delete-button`);
export const menuItems = (page: Page): Locator => page.getByRole("menuitem");

export const modal = (page: Page): Locator =>
  page.getByTestId("confirmation-modal");
export const confirmButton = (page: Page): Locator =>
  page.getByTestId("confirm-button");
export const cancelButton = (page: Page): Locator =>
  modal(page).getByRole("button", { name: "Cancel", exact: true });
export const closeIcon = (page: Page): Locator =>
  modal(page).locator("[data-part=close-trigger]");

export const toast = (page: Page, text: string): Locator =>
  page.locator("[data-scope=toast][data-part=root]").filter({ hasText: text });

export const tabTrigger = (page: Page, which: ClassPage): Locator =>
  page.getByTestId(tabIds[which]);

/** The three tabs in the order of the page. */
export const allTabs = (page: Page): Locator =>
  page.locator(
    "[data-testid='class-details-tab'], [data-testid='class-sessions-tab'], [data-testid='class-students-tab']",
  );

/** The tab marked as selected, or none: the other two are marked as not selected. */
export const expectActiveTab = async (page: Page, which: ClassPage) => {
  for (const other of classPages) {
    await expect(tabTrigger(page, other)).toHaveAttribute(
      "aria-selected",
      other === which ? "true" : "false",
    );
  }
};

/** What each of the three pages draws besides the tabs. */
export const expectContentOf = async (page: Page, which: ClassPage) => {
  if (which === "detail") {
    await expect(page.getByTestId("class-form")).toBeVisible();
  } else if (which === "session") {
    await expect(page.getByTestId("session-list")).toBeVisible();
  } else {
    await expect(page.getByText("There are no students yet.")).toBeVisible();
  }
};

/** Opens one of the three pages of the class and waits until its menu is there. */
export const openClassPage = async (
  page: Page,
  baseURL: string,
  classId: number,
  which: ClassPage = "detail",
) => {
  await page.goto(`${baseURL}${pageOf(classId, which)}`);
  await expect(trigger(page, classId)).toBeVisible({ timeout: 20_000 });
};

export const openMenu = async (page: Page, classId: number) => {
  await trigger(page, classId).click();
  await expect(deleteItem(page, classId)).toBeVisible();
};

/** Opens the menu, chooses delete and waits for the question. */
export const askToDelete = async (page: Page, classId: number) => {
  await openMenu(page, classId);
  await deleteItem(page, classId).click();
  await expect(modal(page)).toBeVisible();
};

const isDeleteOf = (classId: number) => (request: Request) =>
  request.method() === "DELETE" &&
  new URL(request.url()).pathname === classPath(classId);

/** Counts the DELETE requests of the class which leave the page. */
export const countDeletes = (
  page: Page,
  classId: number,
): { count: number } => {
  const counter = { count: 0 };
  page.on("request", (request) => {
    if (isDeleteOf(classId)(request)) {
      counter.count++;
    }
  });

  return counter;
};

export const waitForDelete = (page: Page, classId: number) =>
  page.waitForResponse((response) => isDeleteOf(classId)(response.request()));

/** The status the backend gives for the class: 200 while it exists. */
export const classStatus = async (
  request: APIRequestContext,
  apiURL: string,
  classId: number,
): Promise<number> =>
  (
    await request.get(`${apiURL}${classPath(classId)}`, {
      headers: adminHeaders(),
      maxRetries: 3,
    })
  ).status();

/** The status the backend gives for the lesson: 200 while it exists. */
export const lessonStatus = async (
  request: APIRequestContext,
  apiURL: string,
  lesson: { classId: number; sessionId: number },
): Promise<number> =>
  (
    await request.get(
      `${apiURL}${classPath(lesson.classId)}/sessions/${lesson.sessionId}`,
      { headers: adminHeaders(), maxRetries: 3 },
    )
  ).status();

/** Deletes the class behind the back of the page. */
export const deleteThroughApi = async (
  request: APIRequestContext,
  apiURL: string,
  classId: number,
) => {
  const response = await request.delete(`${apiURL}${classPath(classId)}`, {
    headers: adminHeaders(),
    maxRetries: 3,
  });
  expect(response.status()).toBe(200);
};

/** The path of the class list answer. */
export const listPath = "/api/v0/classes";

/** Waits for the list page of the app to show the class. */
export const nameOf = (page: Page, classId: number): Locator =>
  page.getByTestId(`class-${classId}-name`);
