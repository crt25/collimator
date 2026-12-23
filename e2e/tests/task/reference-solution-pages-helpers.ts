/* eslint-disable @typescript-eslint/explicit-function-return-type */
import {
  APIRequestContext,
  Browser,
  Locator,
  Page,
  TestInfo,
} from "@playwright/test";
import { expect } from "../../helpers";
import { adminHeaders, joinAsStudent } from "./solve-submit-helpers";
import {
  createStoredTaskWithSolutions,
  StoredEntry,
} from "./reference-solution-editing-helpers";
import { TaskFormReferenceSolutionsPageModel } from "./task-form-reference-solutions-page-model";
import {
  adminPage,
  createLessonWithTasks,
  solutionsPath,
  taskPath,
} from "./task-form-submit-helpers";

export {
  addCreatedEntry,
  adminHeaders,
  createStoredTaskWithSolutions,
  entryOf,
  expectIds,
  makeSolveTests,
  openFormWithRemoval,
  openReferenceSolutions,
  openStoredSolutions,
  readExtraSolutions,
  readStoredTask,
  removeButton,
  routeSolveApp,
  openEditor,
  saveInEditor,
  save,
  saveErrorText,
  saveSuccess,
  unique,
} from "./reference-solution-saving-helpers";
export type { StoredEntry } from "./reference-solution-editing-helpers";
export {
  adminPage,
  createLessonWithTasks,
  downloadPath,
  expectNotShown,
  failRequests,
  holdRequests,
  isResponse,
  solutionsPath,
  taskPath,
} from "./task-form-submit-helpers";
export { closeStudents } from "./solve-submit-helpers";
export {
  breadcrumb,
  paragraph,
  spinner,
  tab,
} from "./task-detail-pages-helpers";

export const loadFailedText =
  "An error occurred while loading this content. Please try again later.";
export const networkFailedText =
  "The server could not be reached. Please check your internet connection and try again.";
export const lockedTitle = "Reference solution is locked";
export const lockedExplanation =
  "This reference solution cannot be edited because it is already in use in a task used in a class with enrolled students.";
export const viewOnlyTitle = "View only";
export const lessonNotice =
  "This reference solution cannot be edited here. To edit, go to the reference solutions detail.";
export const editButtonText = "Edit reference solution in external application";

export const taskRoute = (taskId: number | string) =>
  `/task/${taskId}/reference-solutions`;

export type RsLesson = {
  classId: number;
  sessionId: number;
  taskId: number;
  title: string;
  description: string;
  entries: StoredEntry[];
  link: string;
  className: string;
  sessionName: string;
};

export const lessonRoute = (lesson: RsLesson, taskId: number = lesson.taskId) =>
  `/class/${lesson.classId}/session/${lesson.sessionId}/task/${taskId}/reference-solutions`;

export const classPath = (classId: number) => `/api/v0/classes/${classId}`;
export const sessionPath = (classId: number, sessionId: number) =>
  `/api/v0/classes/${classId}/sessions/${sessionId}`;

/** The page model of the form, once it is on the page. */
export const formOf = (page: Page) =>
  TaskFormReferenceSolutionsPageModel.create(page);

export const formLocator = (page: Page): Locator =>
  page.getByTestId("task-reference-solutions-form");

/** A lesson of the admin with a stored task of `count` solutions; nobody has joined it. */
export const createFreeLesson = async (
  browser: Browser,
  baseURL: string,
  request: APIRequestContext,
  apiURL: string,
  count = 3,
  taskId?: number,
): Promise<RsLesson> => {
  const stored = taskId
    ? undefined
    : await createStoredTaskWithSolutions(request, apiURL, count);
  const id = taskId ?? (stored?.taskId as number);
  const { context, page } = await adminPage(browser);

  try {
    const lesson = await createLessonWithTasks(page, baseURL, [id]);
    const task = await (
      await request.get(`${apiURL}${taskPath(id)}`, {
        headers: adminHeaders(),
      })
    ).json();

    const headers = adminHeaders();
    const klass = await (
      await request.get(`${apiURL}${classPath(lesson.classId)}`, { headers })
    ).json();
    const session = await (
      await request.get(
        `${apiURL}${sessionPath(lesson.classId, lesson.sessionId)}`,
        { headers },
      )
    ).json();

    return {
      classId: lesson.classId,
      sessionId: lesson.sessionId,
      taskId: id,
      title: task.title,
      description: task.description,
      entries: stored?.entries ?? [],
      link: lesson.link,
      className: klass.name,
      sessionName: session.title,
    };
  } finally {
    await context.close();
  }
};

/** The same lesson with an anonymous student who has joined. */
export const createUsedLesson = async (
  browser: Browser,
  baseURL: string,
  request: APIRequestContext,
  apiURL: string,
  count = 3,
): Promise<RsLesson> => {
  const lesson = await createFreeLesson(
    browser,
    baseURL,
    request,
    apiURL,
    count,
  );
  await joinAsStudent(
    browser,
    { ...lesson, taskIds: [lesson.taskId] },
    { stub: true, waitForApp: false },
  );

  return lesson;
};

const cache = new Map<string, Promise<RsLesson>>();

/** One lesson of each kind per spec file; the tests which use it only read. */
export const sharedLesson = (
  kind: "free" | "used",
  browser: Browser,
  baseURL: string,
  request: APIRequestContext,
  apiURL: string,
  testInfo: TestInfo,
): Promise<RsLesson> => {
  const key = `${testInfo.file}:${kind}`;
  let lesson = cache.get(key);

  if (!lesson) {
    const create = kind === "free" ? createFreeLesson : createUsedLesson;
    // the class list of the setup sometimes lacks the new class: a second
    // try builds a fresh class and lesson
    lesson = create(browser, baseURL, request, apiURL).catch(() =>
      create(browser, baseURL, request, apiURL),
    );
    cache.set(key, lesson);
  }

  return lesson;
};

/** Lets a student join the lesson which holds the task; the student stays open until closeStudents. */
export const joinLesson = (browser: Browser, lesson: RsLesson) =>
  joinAsStudent(
    browser,
    { ...lesson, taskIds: [lesson.taskId] },
    { stub: true, waitForApp: false },
  );

/** Puts the task into use by a student: a lesson with the task and a joined student. */
export const putIntoUse = async (
  browser: Browser,
  baseURL: string,
  taskId: number,
) => {
  const { context, page } = await adminPage(browser);

  try {
    const lesson = await createLessonWithTasks(page, baseURL, [taskId]);
    await joinAsStudent(browser, lesson, { waitForApp: false });

    return lesson;
  } finally {
    await context.close();
  }
};

/** Makes the stored task public through the API, keeping everything else. */
export const makePublic = async (
  request: APIRequestContext,
  apiURL: string,
  taskId: number,
) => {
  const headers = adminHeaders();
  const stored = await (
    await request.get(`${apiURL}${solutionsPath(taskId)}`, { headers })
  ).json();
  const file = await request.get(`${apiURL}${taskPath(taskId)}/download`, {
    headers,
  });
  const solutions = stored.referenceSolutions as {
    id: number;
    title: string;
    description: string;
    isInitial: boolean;
    solution: string;
  }[];

  const form = new FormData();
  form.append("title", stored.title);
  form.append("description", stored.description);
  form.append("type", stored.type);
  form.append("isPublic", "true");
  form.append(
    "taskFile",
    new Blob([new Uint8Array(await file.body())]),
    "t.sb3",
  );
  form.append(
    "referenceSolutions",
    JSON.stringify(
      solutions.map((solution) => ({
        id: solution.id,
        title: solution.title,
        description: solution.description,
        isInitial: solution.isInitial,
        tests: [],
      })),
    ),
  );
  for (const solution of solutions) {
    form.append(
      "referenceSolutionsFiles",
      new Blob([new Uint8Array(Buffer.from(solution.solution, "base64"))]),
      "solution.sb3",
    );
  }
  const response = await request.patch(`${apiURL}${taskPath(taskId)}`, {
    headers,
    multipart: form,
  });
  expect(response.status(), await response.text()).toBe(200);
};

export const downloadHash = async (
  request: APIRequestContext,
  apiURL: string,
  taskId: number,
) =>
  (
    await (
      await request.get(`${apiURL}${taskPath(taskId)}/download`, {
        headers: adminHeaders(),
      })
    ).body()
  ).toString("base64");
