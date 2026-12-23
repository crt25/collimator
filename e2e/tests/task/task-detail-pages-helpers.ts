/* eslint-disable @typescript-eslint/explicit-function-return-type */
import {
  APIRequestContext,
  Browser,
  BrowserContext,
  Locator,
  Page,
  TestInfo,
} from "@playwright/test";
import { expect } from "../../helpers";
import { adminHeaders } from "./solve-submit-helpers";
import {
  createLessonWithTasks,
  adminPage,
  createStoredTask,
  tasksPath,
  unique,
} from "./task-form-submit-helpers";
import { joinAsStudent } from "./solve-submit-helpers";

export const loadFailedText =
  "An error occurred while loading this content. Please try again later.";
export const lockedTitle = "Task is locked";
export const lockedExplanation =
  "This task is currently in active use by one or more classes and cannot be modified or deleted.";
export const viewOnlyTitle = "View only";
export const viewOnlyExplanation =
  "You are viewing a public task created by another user. Only the creator can edit this task.";
export const taskBankNotice =
  "This task cannot be edited here. To edit, go to the task bank.";
export const inUseNotice =
  "This task cannot be edited because it is already in use in a lesson with enrolled students.";

const escapeRegExp = (text: string): string =>
  text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A paragraph of the page with exactly this text (the heading and its description). */
export const paragraph = (page: Page, text: string): Locator =>
  page
    .getByRole("paragraph")
    .filter({ hasText: new RegExp(`^${escapeRegExp(text)}$`) });

export const breadcrumb = (page: Page): Locator =>
  page.getByRole("navigation", { name: "breadcrumb" });

export const tab = (page: Page, name: string): Locator =>
  page.getByRole("tab", { name, exact: true });

export const spinner = (page: Page): Locator => page.getByRole("progressbar");

export const taskForm = (page: Page): Locator => page.getByTestId("task-form");

/** The task description is made unique so that it can be found as a paragraph. */
export const storedTask = async (
  request: APIRequestContext,
  apiURL: string,
  options: { isPublic?: boolean } = {},
) => {
  const title = unique("detail task");
  const description = `Description of ${title}`;
  const id = await createStoredTask(request, apiURL, {
    title,
    description,
    isPublic: options.isPublic,
  });

  return { id, title, description };
};

export const deleteTaskThroughApi = async (
  request: APIRequestContext,
  apiURL: string,
  taskId: number,
) => {
  const response = await request.delete(`${apiURL}${tasksPath}/${taskId}`, {
    headers: adminHeaders(),
  });
  expect(response.status()).toBe(200);
};

/** Makes the page act as a teacher who is not the creator of the task. */
export const actAsOtherTeacher = async (context: BrowserContext) => {
  await context.addInitScript(() => {
    const raw = window.localStorage.getItem("authenticationState");
    if (raw) {
      const state = JSON.parse(raw);
      state.role = "TEACHER";
      state.userId = state.userId + 1000;
      window.localStorage.setItem("authenticationState", JSON.stringify(state));
    }
  });
};

export type DetailLesson = {
  classId: number;
  sessionId: number;
  taskId: number;
  title: string;
  description: string;
  link: string;
};

export const lessonRoute = (lesson: DetailLesson, taskId = lesson.taskId) =>
  `/class/${lesson.classId}/session/${lesson.sessionId}/task/${taskId}/detail`;

/** A lesson with one stored task; nobody has joined it. */
export const createFreeLesson = async (
  browser: Browser,
  baseURL: string,
  request: APIRequestContext,
  apiURL: string,
  taskId?: number,
): Promise<DetailLesson> => {
  const task = taskId
    ? { id: taskId, title: "", description: "" }
    : await storedTask(request, apiURL);
  const { context, page } = await adminPage(browser);

  try {
    const lesson = await createLessonWithTasks(page, baseURL, [task.id]);

    return {
      classId: lesson.classId,
      sessionId: lesson.sessionId,
      taskId: task.id,
      title: task.title,
      description: task.description,
      link: lesson.link,
    };
  } finally {
    await context.close();
  }
};

/** A lesson with one stored task in which an anonymous student has joined. */
export const createUsedLesson = async (
  browser: Browser,
  baseURL: string,
  request: APIRequestContext,
  apiURL: string,
  taskId?: number,
): Promise<DetailLesson> => {
  const lesson = await createFreeLesson(
    browser,
    baseURL,
    request,
    apiURL,
    taskId,
  );
  await joinAsStudent(
    browser,
    { ...lesson, taskIds: [lesson.taskId] },
    { stub: true, waitForApp: false },
  );

  return lesson;
};

const cache = new Map<string, Promise<DetailLesson>>();

/** One lesson of each kind per spec file; the tests which use it only read. */
export const sharedLesson = (
  kind: "free" | "used",
  browser: Browser,
  baseURL: string,
  request: APIRequestContext,
  apiURL: string,
  testInfo: TestInfo,
): Promise<DetailLesson> => {
  const key = `${testInfo.file}:${kind}`;
  let lesson = cache.get(key);

  if (!lesson) {
    const create = kind === "free" ? createFreeLesson : createUsedLesson;
    // the class list of the setup sometimes lacks the new class (1 of 120
    // runs): a second try builds a fresh class and lesson
    lesson = create(browser, baseURL, request, apiURL).catch(() =>
      create(browser, baseURL, request, apiURL),
    );
    cache.set(key, lesson);
  }

  return lesson;
};
