/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { APIRequestContext, Browser, Locator, Page } from "@playwright/test";
import {
  closeStudents,
  joinAsStudent,
  Lesson,
  solutionWithAssertion,
} from "../task/solve-submit-helpers";
import {
  confirmationModal,
  countRequestsTo,
  expect,
  freshLesson,
  nicknameOf,
  openList,
  patchReference,
  previousCell,
  readAnalyses,
  readyForNextSubmit,
  referencePath,
  removeButton,
  removeErrorToast,
  removeLabel,
  removeToast,
  rowOf,
  starButton,
  submitRealSolution,
  waitForAnalysis,
  type StoredAnalysis,
} from "../task/submission-list-helpers";
import {
  getSolutionsControllerFindAllStudentSolutionsV0Url,
  getSolutionsControllerFindCurrentAnalysesV0Url,
} from "@/api/collimator/generated/endpoints/solutions/solutions";

export {
  closeStudents,
  confirmationModal,
  countRequestsTo,
  expect,
  freshLesson,
  nicknameOf,
  openList,
  patchReference,
  previousCell,
  readAnalyses,
  referencePath,
  removeButton,
  removeErrorToast,
  removeLabel,
  removeToast,
  rowOf,
  starButton,
  waitForAnalysis,
};
export type { Lesson, StoredAnalysis };

const transparent = "rgba(0, 0, 0, 0)";

/**
 * The background of a button once the pointer is away (a pointer on it colours
 * a ghost button too) and its transition has settled.
 */
const settledBackground = async (
  page: Page,
  button: Locator,
): Promise<string> => {
  await page.mouse.move(0, 0);
  let previous = "";
  await expect
    .poll(async () => {
      const current = await button.evaluate(
        (element) => getComputedStyle(element).backgroundColor,
      );
      const settled = current === previous;
      previous = current;

      return settled;
    })
    .toBe(true);

  return previous;
};

/** The star button looks as for a solution which is not starred (ghost). */
export const expectUnstarred = async (
  page: Page,
  button: Locator,
): Promise<void> =>
  expect(await settledBackground(page, button)).toBe(transparent);

/** The star button looks as for a starred solution (solid yellow). */
export const expectStarred = async (
  page: Page,
  button: Locator,
): Promise<void> =>
  expect(await settledBackground(page, button)).not.toBe(transparent);

/** The icon of the result which the button of the list shows for a moment. */
export const resultIcon = (button: Locator): Locator =>
  button.locator("[data-testid$='-icon']");

export const toasts = (page: Page): Locator =>
  page.locator('[data-scope="toast"][data-part="root"]');

/** Three different files which are all valid solutions of the task. */
export const versions = {
  first: () => solutionWithAssertion({ expected: "10" }),
  second: () => solutionWithAssertion({ expected: "50" }),
  third: () => solutionWithAssertion({ expected: "60" }),
};

export type Real = {
  page: Page;
  nickname: string;
  studentId: number;
  hash: string;
};

/** A student with the real app, who submitted a solution of the task. */
export const realStudent = async (
  browser: Browser,
  lesson: Lesson,
  solution: Buffer,
): Promise<Real> => {
  const page = await joinAsStudent(browser, lesson);
  const { studentId, hash } = await submitRealSolution(page, lesson, solution);

  return { page, nickname: await nicknameOf(page), studentId, hash };
};

/** The student submits another file; returns the hash the backend stored. */
export const submitAnother = async (
  student: Real,
  lesson: Lesson,
  solution: Buffer,
): Promise<string> => {
  await readyForNextSubmit(student.page);
  const { hash } = await submitRealSolution(student.page, lesson, solution);

  return hash;
};

/** The teacher's page on the list of the task, once the solution is analysed. */
export const openAnalysed = async (
  page: Page,
  baseURL: string,
  lesson: Lesson,
  student: Pick<Real, "studentId" | "hash">,
): Promise<void> => {
  await openList(page, baseURL, lesson);
  await waitForAnalysis(page, lesson, student.studentId, student.hash);
  await page.reload();
};

/** Stars solutions of a student through the API, as the teacher. */
export const star = (
  request: APIRequestContext,
  apiURL: string,
  lesson: Lesson,
  studentId: number,
  hashes: string[],
) => patchReference(request, apiURL, lesson, studentId, hashes, true);

/** What the backend stores for one student: hash, latest and starred. */
export const storedOf = async (
  page: Page,
  lesson: Lesson,
  studentId: number,
): Promise<{ hash: string; isLatest: boolean; starred: boolean }[]> =>
  (await readAnalyses(page, lesson))
    .filter((analysis) => analysis.studentId === studentId)
    .map((analysis) => ({
      hash: analysis.solutionHash,
      isLatest: analysis.isLatest,
      starred: analysis.isReferenceSolution,
    }));

/** The solutions of the student listed by the backend (one per submission). */
export const storedSolutionCount = (
  page: Page,
  lesson: Lesson,
  studentId: number,
): Promise<number> =>
  page.evaluate(
    async ({ url, studentId }) => {
      const state = JSON.parse(localStorage.getItem("authenticationState")!);
      const response = await fetch(url, {
        headers: { Authorization: `Bearer ${state.authenticationToken}` },
      });
      const body = (await response.json()) as { studentId: number }[];

      return body.filter((solution) => solution.studentId === studentId).length;
    },
    {
      url: getSolutionsControllerFindAllStudentSolutionsV0Url(
        lesson.classId,
        lesson.sessionId,
        lesson.taskIds[0],
      ),
      studentId,
    },
  );

/** The path of the list of current analyses of the first task. */
export const analysesPathOf = (lesson: Lesson, taskId = lesson.taskIds[0]) =>
  getSolutionsControllerFindCurrentAnalysesV0Url(
    lesson.classId,
    lesson.sessionId,
    taskId,
  );

/**
 * Holds every request of the method to the path until `release` is called, and
 * counts them. The held request is then sent on to the backend.
 */
export const holdRequests = async (
  page: Page,
  method: string,
  path: string,
) => {
  let release = (): void => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  const seen = { count: 0 };
  await page.route(
    (url) => url.pathname === path,
    async (route) => {
      if (route.request().method() !== method) {
        return route.fallback();
      }
      seen.count++;
      await gate;
      await route.continue();
    },
  );

  return { release, seen };
};

/**
 * A promise which resolves when the button shows the icon of a successful
 * result, after it clicked the button once more in that very moment (the
 * button ignores clicks while it shows the result).
 */
export const clickWhileResultShows = (button: Locator): Promise<void> =>
  button.evaluate(
    (element) =>
      new Promise<void>((resolve) => {
        const fire = (): void => {
          (element as HTMLElement).click();
          resolve();
        };
        const shows = (): boolean =>
          element.querySelector("[data-testid='success-icon']") !== null;
        if (shows()) {
          return fire();
        }
        const observer = new MutationObserver(() => {
          if (shows()) {
            observer.disconnect();
            fire();
          }
        });
        observer.observe(element, { childList: true, subtree: true });
      }),
  );

/** The list of the task of a lesson: where the analysis page sits. */
export const analysisPath = (lesson: Lesson, taskId = lesson.taskIds[0]) =>
  `/class/${lesson.classId}/session/${lesson.sessionId}/task/${taskId}/analysis`;

export const showcasePath = (lesson: Lesson, taskId = lesson.taskIds[0]) =>
  `/class/${lesson.classId}/session/${lesson.sessionId}/task/${taskId}/showcase`;

/**
 * Answers the requests for the list of current analyses with the body. Returns
 * a function which lets the requests through again.
 */
export const answerWithAnalyses = async (
  page: Page,
  lesson: Lesson,
  body: unknown,
) => {
  const matches = (url: URL): boolean =>
    url.pathname === analysesPathOf(lesson);
  await page.route(matches, (route) =>
    route.request().method() === "GET"
      ? route.fulfill({
          status: 200,
          contentType: "application/json",
          headers: { "Access-Control-Allow-Origin": "*" },
          body: JSON.stringify(body),
        })
      : route.fallback(),
  );

  return () => page.unroute(matches);
};

/**
 * A student with a first solution which is starred and a second one which is
 * the current version: the star belongs to an earlier version. The teacher's
 * page shows the list when this returns.
 */
export const studentWithPastStar = async (
  browser: Browser,
  page: Page,
  baseURL: string,
  request: APIRequestContext,
  apiURL: string,
  lesson: Lesson,
): Promise<Real & { hashes: string[] }> => {
  const student = await realStudent(browser, lesson, await versions.first());
  await openList(page, baseURL, lesson);
  await waitForAnalysis(page, lesson, student.studentId, student.hash);
  await star(request, apiURL, lesson, student.studentId, [student.hash]);
  const second = await submitAnother(student, lesson, await versions.second());
  expect(second).not.toBe(student.hash);
  await waitForAnalysis(page, lesson, student.studentId, second);
  await page.reload();

  return { ...student, hashes: [student.hash, second] };
};

/** The id the analysis pages give to the solution (`STUDENT:{id or hash}`). */
export const solutionIdOf = (
  page: Page,
  lesson: Lesson,
  studentId: number,
  hash: string,
): Promise<string> =>
  page.evaluate(
    async ({ url, studentId, hash }) => {
      const state = JSON.parse(localStorage.getItem("authenticationState")!);
      const response = await fetch(url, {
        headers: { Authorization: `Bearer ${state.authenticationToken}` },
      });
      const body = (await response.json()) as {
        studentAnalyses: {
          studentId: number;
          solutionHash: string;
          studentSolutionId: number | null;
        }[];
      };
      const found = body.studentAnalyses.find(
        (analysis) =>
          analysis.studentId === studentId && analysis.solutionHash === hash,
      );

      return `STUDENT:${found?.studentSolutionId ?? hash}`;
    },
    { url: analysesPathOf(lesson), studentId, hash },
  );

/** The tag of a student's solution under "Comparison" on the analysis page. */
export const tagOf = (page: Page, nickname: string): Locator =>
  page.getByRole("button", { name: nickname, exact: true });

/** The button which adds a selected solution to the showcase or removes it. */
export const analysisStarButton = (page: Page, solutionId: string): Locator =>
  page.getByTestId(`star-analysis-${solutionId}-button`);

/** The row of a student in the list of the showcase page. */
export const showcaseRow = (page: Page, nickname: string): Locator =>
  page.getByRole("option").filter({ hasText: nickname });

/** The close button of a row of the showcase list. */
export const closeOf = (row: Locator): Locator =>
  row.getByRole("button", { name: "Close" });

/** Counts the errors the page raises and did not catch itself. */
export const watchPageErrors = (page: Page) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  return errors;
};
