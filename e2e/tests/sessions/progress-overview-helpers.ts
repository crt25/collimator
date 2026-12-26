/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { APIRequestContext, Locator, Page } from "@playwright/test";
import { CrtWorkerOptions, expect } from "../../helpers";
import { useAdminUser } from "../../authentication-helpers";
import {
  freshStudentId,
  insertStudent,
  openDatabase,
} from "../classes/class-students-helpers";
import {
  adminHeaders,
  joinAsStudent,
  type StubTest,
} from "../task/solve-submit-helpers";
import {
  nicknameOf,
  studentIdOf,
  submitStub,
  type StoredAnalysis,
} from "../task/submission-list-helpers";
import animals from "../../../frontend/content/dictionaries/animals";
import numbers from "../../../frontend/content/dictionaries/numbers";
import { classPath } from "../robustness/data-loading-helpers";
import {
  createStoredClass,
  createStoredLesson,
  createStoredTasks,
} from "./session-form-fields-helpers";
import type {
  CurrentStudentAnalysisDto,
  ExistingSolutionTestDto,
  ExistingStudentSolutionDto,
  ReferenceAnalysisDto,
} from "@/api/collimator/generated/models";
import type { Browser } from "@playwright/test";
import type { Lesson } from "../task/solve-submit-helpers";
import {
  getSolutionsControllerFindAllStudentSolutionsV0Url,
  getSolutionsControllerFindCurrentAnalysesV0Url,
} from "@/api/collimator/generated/endpoints/solutions/solutions";

export { expect };
export { chooseFrench } from "../task/solve-load-helpers";
export {
  freshLesson,
  nicknameOf,
  studentIdOf,
  submitStub,
  passing,
  failing,
  readyForNextSubmit,
} from "../task/submission-list-helpers";
export { closeStudents, joinAsStudent } from "../task/solve-submit-helpers";
export {
  connectivityText,
  genericLoadText,
  answerWith,
  holdAnswer,
  jsonAnswer,
  sessionPath,
  classPath,
  spinner,
  watchConsole,
  focusUntil,
  freezeClock,
  passInSteps,
  passSeconds,
  blockExternalHosts,
} from "../robustness/data-loading-helpers";
export {
  stubStudents,
  fakeStudent,
  adminKey,
  asPseudonym,
  cannotDecryptText,
  infoIcon,
  openDatabase,
  insertStudent,
  freshStudentId,
  toggleAnonymization,
  pagerButton,
} from "../classes/class-students-helpers";

/**
 * The nickname the page shows for a student id: an animal chosen by the id and a
 * number chosen by a hash of its digits (the page cannot be imported here).
 */
export const nicknameFor = (
  studentId: number,
  language: "en" | "fr" = "en",
): string => {
  let hash = 5381;
  for (const character of studentId.toString()) {
    hash = (hash << 5) + hash + character.charCodeAt(0);
  }
  const index = (hash >>> 0) % numbers.length;

  return `${animals[studentId % animals.length][language]}-${numbers[index]}`;
};

export const emptyStateText = "There is no progress data available.";

/** The colours of the status indicator, as the browser computes them. */
export const colors = {
  complete: "rgb(46, 204, 113)",
  incomplete: "rgb(220, 53, 69)",
  notStarted: "rgb(37, 99, 235)",
};

export const solutionsPath = (
  lesson: Lesson,
  taskId = lesson.taskIds[0],
): string =>
  getSolutionsControllerFindAllStudentSolutionsV0Url(
    lesson.classId,
    lesson.sessionId,
    taskId,
  );

export const analysesPath = (
  lesson: Lesson,
  taskId = lesson.taskIds[0],
): string =>
  getSolutionsControllerFindCurrentAnalysesV0Url(
    lesson.classId,
    lesson.sessionId,
    taskId,
  );

export const progressPath = (lesson: Lesson): string =>
  `/class/${lesson.classId}/session/${lesson.sessionId}/progress`;

export const openProgress = async (
  page: Page,
  baseURL: string,
  lesson: Lesson,
): Promise<void> => {
  await useAdminUser(page.context());
  await page.goto(`${baseURL}${progressPath(lesson)}`);
};

/**
 * Opens the page and returns the ids of the class students in the order in
 * which the backend lists them: the backend sets no order, so a test must not
 * take the order of the inserts for it.
 */
export const openProgressWithClassOrder = async (
  page: Page,
  baseURL: string,
  lesson: Lesson,
  expectedIds: number[],
): Promise<number[]> => {
  const listing = page.waitForResponse(
    (response) =>
      response.request().method() === "GET" &&
      new URL(response.url()).pathname === classPath(lesson.classId) &&
      response.ok(),
  );
  await openProgress(page, baseURL, lesson);
  const body = (await (await listing).json()) as {
    students: { studentId: number }[];
  };
  const order = body.students.map((student) => student.studentId);
  expect([...order].sort()).toEqual([...expectedIds].sort());

  return order;
};

export const progressList = (page: Page): Locator =>
  page.getByTestId("progress-list");

export const bodyRows = (page: Page): Locator =>
  progressList(page).locator("tbody tr");

export const headerCells = (page: Page): Locator =>
  progressList(page).locator("thead th");

export const emptyState = (page: Page): Locator =>
  page.getByTestId("empty-state-content");

export const inviteButton = (page: Page): Locator =>
  page.getByRole("button", { name: "Invite Student" });

export const anonymizeSwitch = (page: Page): Locator =>
  page.getByRole("checkbox", { name: "Anonymize Names" });

export const taskHeader = (page: Page, taskId: number): Locator =>
  page.getByTestId(`task-${taskId}`);

/** The cell of a row: 0 is the name, 1 the first task. */
export const cellOf = (row: Locator, index: number): Locator =>
  row.getByRole("cell").nth(index);

export const indicatorOf = (cell: Locator): Locator =>
  cell.locator(".chakra-status__indicator");

export const colorOf = (cell: Locator): Promise<string> =>
  indicatorOf(cell).evaluate(
    (element) => getComputedStyle(element).backgroundColor,
  );

export const linkOf = (cell: Locator): Locator => cell.getByRole("link");

const escapeRegExp = (text: string): string =>
  text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The row whose name cell starts with this text. */
export const rowNamed = (page: Page, name: string): Locator =>
  bodyRows(page).filter({
    has: page
      .getByRole("cell")
      .first()
      .filter({ hasText: new RegExp(`^${escapeRegExp(name)}(\\s|$)`) }),
  });

/** The names of all rows on the page, in order. */
export const namesOnPage = (page: Page): Locator =>
  bodyRows(page).locator("td:first-child");

/** The row of the student with this id: the one whose task cells link to it. */
export const rowOfStudent = (page: Page, studentId: number): Locator =>
  bodyRows(page).filter({
    has: page.locator(`a[href$="/student/${studentId}"]`),
  });

/**
 * A lesson made through the API with a class of its own and `taskCount` tasks.
 * It has no join link: the tests which let students join use `freshLesson`.
 */
export const makeLesson = async (
  request: APIRequestContext,
  apiURL: string,
  options: { isAnonymous: boolean; taskCount?: number },
): Promise<Lesson & { title: string }> => {
  const suffix = `${Date.now()} ${Math.random().toString(36).slice(2, 6)}`;
  const classId = await createStoredClass(
    request,
    apiURL,
    `progress class ${suffix}`,
  );
  const titles = Array.from(
    { length: options.taskCount ?? 2 },
    (_, index) => `progress task ${index + 1} ${suffix}`,
  );
  const taskIds = await createStoredTasks(request, apiURL, titles);
  const title = `progress lesson ${suffix}`;
  const { sessionId } = await createStoredLesson(request, apiURL, {
    classId,
    title,
    taskIds,
    isAnonymous: options.isAnonymous,
  });

  return { classId, sessionId, taskIds, link: "", title };
};

/** Puts students into the class, in this order, and returns their ids. */
export const addRoster = async (
  workerConfig: CrtWorkerOptions["workerConfig"],
  classId: number,
  count: number,
): Promise<number[]> => {
  const db = await openDatabase(workerConfig);
  try {
    const ids: number[] = [];
    for (let index = 0; index < count; index++) {
      ids.push(
        (await insertStudent(db, classId, { studentId: freshStudentId() }))
          .studentId,
      );
    }

    return ids;
  } finally {
    await db.end();
  }
};

let nextId = 9_000_000 + Math.floor(Math.random() * 100_000);

/** An id for a mocked record: ids of one run never repeat. */
export const freshId = (): number => nextId++;

export const testDto = (passed: boolean): ExistingSolutionTestDto => {
  const id = freshId();

  return {
    id,
    identifier: `id-${id}`,
    name: `test ${id}`,
    contextName: "context",
    passed,
    referenceSolutionId: null,
    studentSolutionId: null,
  };
};

const stamp = (offsetMinutes: number): string =>
  new Date(Date.UTC(2026, 0, 1, 12, offsetMinutes)).toISOString();

/** A solution as the backend lists it: `tests` are the pass flags. */
export const solutionDto = (options: {
  lesson: Lesson;
  taskId?: number;
  studentId: number;
  tests: boolean[];
  id?: number;
  /** minutes after a fixed moment: larger is later */
  at?: number;
}): ExistingStudentSolutionDto => {
  const id = options.id ?? freshId();
  const taskId = options.taskId ?? options.lesson.taskIds[0];
  const hash = `hash-${id}`;

  return {
    id,
    createdAt: stamp(options.at ?? 0),
    happenedAt: stamp(options.at ?? 0),
    studentId: options.studentId,
    sessionId: options.lesson.sessionId,
    taskId,
    solutionHash: hash,
    solution: { hash, taskId },
    tests: options.tests.map(testDto),
  };
};

/** The analysis of a student's current work: `tests` are the pass flags. */
export const analysisDto = (options: {
  lesson: Lesson;
  taskId?: number;
  studentId: number;
  tests: boolean[];
  isLatest?: boolean;
}): CurrentStudentAnalysisDto => {
  const id = freshId();

  return {
    taskId: options.taskId ?? options.lesson.taskIds[0],
    solutionHash: `analysis-${id}`,
    isReferenceSolution: false,
    tests: options.tests.map(testDto),
    studentKeyPairId: null,
    astVersion: "1",
    genericAst: "{}",
    studentId: options.studentId,
    studentSolutionId: null,
    isStudentSolution: false,
    isLatest: options.isLatest ?? true,
    studentPseudonym: null,
    sessionId: options.lesson.sessionId,
  };
};

export const referenceDto = (
  lesson: Lesson,
  taskId = lesson.taskIds[0],
): ReferenceAnalysisDto => {
  const id = freshId();

  return {
    taskId,
    solutionHash: `reference-${id}`,
    isReferenceSolution: true,
    tests: [testDto(true)],
    studentKeyPairId: null,
    astVersion: "1",
    genericAst: "{}",
    title: `reference ${id}`,
    description: "A reference solution.",
    isInitialTaskSolution: false,
    referenceSolutionId: id,
  };
};

export type MockedWork = {
  solutions: Record<number, ExistingStudentSolutionDto[]>;
  analyses: Record<number, CurrentStudentAnalysisDto[]>;
  references: Record<number, ReferenceAnalysisDto[]>;
  solutionRequests: () => number;
  analysisRequests: () => number;
};

/**
 * Answers the solutions and the current analyses of the lesson, per task, with
 * what the test puts into the returned object (it may change it later). Every
 * task which has no entry gets an empty answer.
 */
export const mockWork = async (
  page: Page,
  lesson: Lesson,
  initial: {
    solutions?: ExistingStudentSolutionDto[];
    analyses?: CurrentStudentAnalysisDto[];
    references?: ReferenceAnalysisDto[];
  } = {},
): Promise<MockedWork> => {
  const group = <T extends { taskId: number }>(items: T[] = []) => {
    const grouped: Record<number, T[]> = {};
    for (const taskId of lesson.taskIds) {
      grouped[taskId] = [];
    }
    for (const item of items) {
      (grouped[item.taskId] ??= []).push(item);
    }

    return grouped;
  };
  const counts = { solutions: 0, analyses: 0 };
  const work: MockedWork = {
    solutions: group(initial.solutions),
    analyses: group(initial.analyses),
    references: group(initial.references),
    solutionRequests: () => counts.solutions,
    analysisRequests: () => counts.analyses,
  };
  const pattern = new RegExp(
    `^/api/v0/classes/${lesson.classId}/sessions/${lesson.sessionId}/task/(\\d+)/solutions/(student|current-analyses)$`,
  );

  await page.route(
    (url) => pattern.test(url.pathname),
    (route) => {
      if (route.request().method() !== "GET") {
        return route.fallback();
      }
      const [, task, kind] = pattern.exec(
        new URL(route.request().url()).pathname,
      )!;
      const taskId = Number(task);
      const headers = { "Access-Control-Allow-Origin": "*" };

      if (kind === "student") {
        counts.solutions++;

        return route.fulfill({
          status: 200,
          headers,
          json: work.solutions[taskId] ?? [],
        });
      }
      counts.analyses++;

      return route.fulfill({
        status: 200,
        headers,
        json: {
          studentAnalyses: work.analyses[taskId] ?? [],
          referenceAnalyses: work.references[taskId] ?? [],
        },
      });
    },
  );

  return work;
};

/** Reads the status text and colour of a cell once the page shows it. */
export const expectStatus = async (
  cell: Locator,
  status: "Complete" | "Incomplete" | "Not Started",
  options: { link?: boolean } = {},
): Promise<void> => {
  // the list is built from two requests behind a lesson and a class request:
  // on a loaded machine the row can take longer than the default wait
  await expect(cell).toHaveText(status, { timeout: 15_000 });
  const expected = {
    Complete: colors.complete,
    Incomplete: colors.incomplete,
    "Not Started": colors.notStarted,
  }[status];
  expect(await colorOf(cell)).toBe(expected);
  const shouldLink = options.link ?? status !== "Not Started";
  await expect(linkOf(cell)).toHaveCount(shouldLink ? 1 : 0);
};

export type SubmittedStudent = {
  page: Page;
  studentId: number;
  nickname: string;
};

/** A new anonymous student who has submitted once, with the stub app. */
export const submittedStudent = async (
  browser: Browser,
  lesson: Lesson,
  tests: { passed?: StubTest[]; failed?: StubTest[]; taskId?: number } = {},
): Promise<SubmittedStudent> => {
  const page = await joinAsStudent(browser, lesson, { stub: true });
  await submitStub(page, lesson, tests);

  return {
    page,
    studentId: await studentIdOf(page),
    nickname: await nicknameOf(page),
  };
};

/**
 * A new anonymous student who only opened the first task, with the real app:
 * the platform tracks that as activity.
 */
export const openedStudent = async (
  browser: Browser,
  lesson: Lesson,
): Promise<SubmittedStudent> => {
  const page = await joinAsStudent(browser, lesson);

  return {
    page,
    studentId: await studentIdOf(page),
    nickname: await nicknameOf(page),
  };
};

/** The current analyses of a task, read through the API as the teacher. */
export const analysesOf = async (
  request: APIRequestContext,
  apiURL: string,
  lesson: Lesson,
  taskId = lesson.taskIds[0],
): Promise<StoredAnalysis[]> => {
  const response = await request.get(
    `${apiURL}${getSolutionsControllerFindCurrentAnalysesV0Url(
      lesson.classId,
      lesson.sessionId,
      taskId,
    )}`,
    { headers: adminHeaders() },
  );
  expect(response.status()).toBe(200);

  return (await response.json()).studentAnalyses;
};

/** Waits until the backend has an analysis of the student's current work. */
export const waitForActivity = (
  request: APIRequestContext,
  apiURL: string,
  lesson: Lesson,
  studentId: number,
  taskId = lesson.taskIds[0],
) =>
  expect
    .poll(
      async () =>
        (await analysesOf(request, apiURL, lesson, taskId)).some(
          (analysis) => analysis.studentId === studentId && analysis.isLatest,
        ),
      {
        message: "the backend has no analysis of the student's work",
        timeout: 30_000,
      },
    )
    .toBe(true);

const sharedLessons = new Map<string, Promise<Lesson & { title: string }>>();

/**
 * One lesson per spec file, project and kind, for the tests which answer every
 * request for work themselves: they store nothing in the lesson, so they can
 * share it.
 */
export const getSharedLesson = (
  request: APIRequestContext,
  apiURL: string,
  testInfo: { file: string; project: { name: string } },
  options: { isAnonymous: boolean; taskCount?: number },
): Promise<Lesson & { title: string }> => {
  const key = `${testInfo.project.name} ${testInfo.file} ${options.isAnonymous} ${options.taskCount ?? 2}`;
  let lesson = sharedLessons.get(key);
  if (!lesson) {
    lesson = makeLesson(request, apiURL, options);
    sharedLessons.set(key, lesson);
  }

  return lesson;
};
