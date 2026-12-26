/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { APIRequestContext, Browser, Locator, Page } from "@playwright/test";
import { expect } from "../../helpers";
import {
  adminHeaders,
  createLesson,
  Lesson,
  paths,
} from "./solve-submit-helpers";
import { getSessionsControllerUpdateV0Url } from "@/api/collimator/generated/endpoints/sessions/sessions";
import { getTasksControllerFindOneV0Url } from "@/api/collimator/generated/endpoints/tasks/tasks";

/** The row background of the task the student is on, in the task list. */
export const currentRowColour = "rgb(228, 228, 231)";
export const otherRowColour = "rgba(0, 0, 0, 0)";

export type LessonTexts = {
  title: string;
  description: string;
};

export const readLesson = async (
  request: APIRequestContext,
  apiURL: string,
  lesson: Lesson,
): Promise<{ title: string; description: string }> => {
  const response = await request.get(`${apiURL}${paths(lesson).session}`, {
    headers: adminHeaders(),
  });
  expect(response.ok()).toBe(true);

  return response.json();
};

export const readTask = async (
  request: APIRequestContext,
  apiURL: string,
  taskId: number,
): Promise<{ title: string; description: string }> => {
  const response = await request.get(
    `${apiURL}${getTasksControllerFindOneV0Url(taskId)}`,
    { headers: adminHeaders() },
  );
  expect(response.ok()).toBe(true);

  return response.json();
};

/** A lesson of its own, with the title and description the test needs. */
export const createLessonWithTexts = async (
  browser: Browser,
  baseUrl: string,
  request: APIRequestContext,
  apiURL: string,
  texts: LessonTexts,
): Promise<Lesson> => {
  const lesson = await createLesson(browser, baseUrl);
  const response = await request.patch(
    `${apiURL}${getSessionsControllerUpdateV0Url(lesson.classId, lesson.sessionId)}`,
    {
      headers: adminHeaders(),
      data: { ...texts, isAnonymous: true, taskIds: lesson.taskIds },
    },
  );
  expect(response.ok()).toBe(true);

  return lesson;
};

/** Gives the page the lesson with the changed texts, whatever the server holds. */
export const routeLessonTexts = (
  page: Page,
  lesson: Lesson,
  change: (session: Record<string, unknown>) => void,
) =>
  page.route(
    (url) => url.pathname === paths(lesson).session,
    async (route) => {
      const response = await route.fetch();
      const session = await response.json();
      change(session);
      await route.fulfill({ response, json: session });
    },
  );

export const openMenu = async (page: Page) => {
  await page.getByTestId("toggle-session-menu-button").click();
  await expect(page.getByTestId("session-name")).toBeVisible();
};

export const menuDialog = (page: Page) => page.getByRole("dialog");

export const taskRow = (page: Page, taskId: number): Locator =>
  page.locator("tr", { has: page.getByTestId(`task-${taskId}-title`) });

/** The breadcrumb item of the task in the header. */
export const taskBreadcrumb = (page: Page, title: string) =>
  // not by role: the open menu hides the page behind it from the role tree
  page.locator("header button", { hasText: title });

export const header = (page: Page) => page.locator("header");

export const studentLabel = (page: Page) =>
  header(page).getByText(/^(Student|Élève) ?:/);

/** The student id and the sign-in kept by the page. */
export const storedStudentId = async (page: Page): Promise<number> => {
  const state = await page.evaluate(() =>
    JSON.parse(window.localStorage.getItem("authenticationState") ?? "{}"),
  );
  expect(typeof state.studentId).toBe("number");

  return state.studentId;
};

export const chooseEnglish = async (page: Page) => {
  await page.getByRole("button", { name: "Français" }).click();
  await page.getByRole("menuitem", { name: "English" }).click();
  await expect(page.getByRole("button", { name: "English" })).toBeVisible();
};

export const layout = (page: Page) =>
  page.evaluate(() => ({
    innerHeight: window.innerHeight,
    scrollHeight: document.scrollingElement!.scrollHeight,
  }));
