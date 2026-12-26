/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { APIRequestContext, Locator, Page } from "@playwright/test";
import {
  adminHeaders,
  type Lesson,
  loadIntoApp as loadSolutionIntoApp,
  paths,
  submitAndWait,
  submitButton,
} from "../task/solve-submit-helpers";
import {
  currentCell,
  nameCell,
  openList,
  progressCell,
  progressList as taskTableList,
  rowOf,
  bodyRows as taskTableRows,
} from "../task/submission-list-helpers";
import {
  analysesPath,
  solutionsPath,
  colorOf,
  expect,
  linkOf,
} from "./progress-overview-helpers";
import type { StoredAnalysis } from "../task/submission-list-helpers";

export {
  analysesPath,
  solutionsPath,
  analysisDto,
  addRoster,
  answerWith,
  bodyRows,
  cellOf,
  closeStudents,
  colorOf,
  colors,
  emptyState,
  emptyStateText,
  expect,
  expectStatus,
  failing,
  freezeClock,
  freshId,
  freshLesson,
  genericLoadText,
  joinAsStudent,
  nicknameOf,
  studentIdOf,
  holdAnswer,
  jsonAnswer,
  linkOf,
  makeLesson,
  mockWork,
  namesOnPage,
  nicknameFor,
  openProgress,
  openedStudent,
  passInSteps,
  passing,
  progressList,
  readyForNextSubmit,
  referenceDto,
  rowNamed,
  solutionDto,
  submitStub,
  submittedStudent,
  waitForActivity,
  type MockedWork,
} from "./progress-overview-helpers";
export { openList, rowOf, taskTableList, taskTableRows };
export {
  loadIntoApp,
  passingSolution,
  solutionWithAssertion,
} from "../task/solve-submit-helpers";

export const emptyTaskTableText = "There are no students yet.";

/** The "Student Progress" cell of the row of a student in the table of one task. */
export const taskTableCell = (page: Page, nickname: string): Locator =>
  progressCell(rowOf(page, nickname));

export { nameCell, currentCell };

/** The link a started cell must point to. */
export const studentLinkPattern = (
  lesson: Lesson,
  taskId: number,
  studentId: number,
): RegExp =>
  new RegExp(
    `/class/${lesson.classId}/session/${lesson.sessionId}/task/${taskId}/student/${studentId}$`,
  );

/** The pass flag of a cell: text, link and dot colour in one read. */
export const readCell = async (cell: Locator) => ({
  text: (await cell.innerText()).trim(),
  links: await linkOf(cell).count(),
  color: await colorOf(cell),
});

/**
 * Stores one submission of a real student with the real app, and returns what
 * the backend stored. The status of the lesson table comes from the tests of
 * the analysis, which the backend makes after the upload.
 */
export const submitWithRealApp = async (
  page: Page,
  lesson: Lesson,
  solution: Buffer,
  taskId?: number,
): Promise<{ studentId: number; hash: string }> => {
  await loadSolutionIntoApp(page, solution);
  const upload = await (await submitAndWait(page, lesson, taskId)).json();
  await expect(
    submitButton(page).locator("[data-testid$='-icon']"),
  ).toBeVisible();

  return { studentId: upload.studentId, hash: upload.solution.hash };
};

/** The analyses of a task and its reference analyses, as the teacher gets them. */
export const analysesAnswer = async (
  request: APIRequestContext,
  apiURL: string,
  lesson: Lesson,
  taskId = lesson.taskIds[0],
): Promise<{
  studentAnalyses: (StoredAnalysis & { isStudentSolution: boolean })[];
  referenceAnalyses: { isReferenceSolution: boolean }[];
}> => {
  const response = await request.get(
    `${apiURL}${analysesPath(lesson, taskId)}`,
    { headers: adminHeaders() },
  );
  expect(response.status()).toBe(200);

  return response.json();
};

/** Waits until the analysis of this very submission is stored as the latest. */
export const waitForSubmissionAnalysis = (
  request: APIRequestContext,
  apiURL: string,
  lesson: Lesson,
  studentId: number,
  hash: string,
  taskId = lesson.taskIds[0],
) =>
  expect
    .poll(
      async () =>
        (
          await analysesAnswer(request, apiURL, lesson, taskId)
        ).studentAnalyses.some(
          (analysis) =>
            analysis.studentId === studentId &&
            analysis.solutionHash === hash &&
            analysis.isLatest,
        ),
      {
        message: "the backend did not analyse the submission",
        timeout: 30_000,
      },
    )
    .toBe(true);

/**
 * Writes down, in order, the requests for the work of a lesson and the answer
 * to the request for the lesson itself: the path of the request, `GET`.
 */
export const watchRequests = (page: Page, lesson: Lesson) => {
  const log: string[] = [];
  const work = /\/solutions\/(student|current-analyses)$/;
  const sessionPath = paths(lesson).session;

  page.on("request", (request) => {
    if (request.method() !== "GET") {
      return;
    }
    const path = new URL(request.url()).pathname;
    if (work.test(path)) {
      log.push(`request ${path}`);
    }
  });
  page.on("response", (response) => {
    if (
      response.request().method() === "GET" &&
      new URL(response.url()).pathname === sessionPath
    ) {
      log.push(`response ${sessionPath}`);
    }
  });

  return {
    log,
    /** the paths asked for, in order of the requests */
    asked: () =>
      log
        .filter((line) => line.startsWith("request "))
        .map((line) => line.slice(8)),
  };
};

/**
 * Waits until the backend lists a submission of the student for each of the
 * tasks, so a page opened afterwards finds the stored work at its first request.
 */
export const waitForStoredSubmissions = async (
  request: APIRequestContext,
  apiURL: string,
  lesson: Lesson,
  studentId: number,
  taskIds: number[],
) => {
  for (const taskId of taskIds) {
    await expect
      .poll(
        async () => {
          const response = await request.get(
            `${apiURL}${solutionsPath(lesson, taskId)}`,
            { headers: adminHeaders() },
          );

          return (
            response.status() === 200 &&
            JSON.stringify(await response.json()).includes(
              `"studentId":${studentId}`,
            )
          );
        },
        {
          message: `the backend lists no submission of the student for task ${taskId}`,
          timeout: 30_000,
        },
      )
      .toBe(true);
  }
};
