/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { Locator, Page } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect } from "../../helpers";
import { markTaskFiles } from "../task/solve-load-helpers";
import { listPath, progressCell, rowOf } from "../task/submission-list-helpers";
import {
  analysesPath,
  analysisDto,
  freshId,
  makeLesson,
  mockWork,
  nicknameFor,
  referenceDto,
  solutionDto,
  solutionsPath,
  type MockedWork,
} from "./progress-overview-helpers";
import type { Lesson } from "../task/solve-submit-helpers";
import type { CurrentStudentAnalysisDto } from "@/api/collimator/generated/models";
import { getSolutionsControllerDownloadOneV0Url } from "@/api/collimator/generated/endpoints/solutions/solutions";

export {
  analysesPath,
  analysisDto,
  expect,
  freshId,
  makeLesson,
  markTaskFiles,
  mockWork,
  nicknameFor,
  referenceDto,
  rowOf,
  solutionDto,
  solutionsPath,
  type MockedWork,
};
export { listPath, progressCell };
export { expectStatus, cellOf, rowNamed } from "./progress-overview-helpers";

export const noSolutionText = "No solution found.";

/** The address of the page of one student's solution. */
export const studentPageOf = (
  lesson: Lesson,
  studentId: number,
  taskId = lesson.taskIds[0],
): string => `${listPath(lesson, taskId)}/${studentId}`;

/** The path of the download of one stored file. */
export const downloadPath = (
  lesson: Lesson,
  hash: string,
  taskId = lesson.taskIds[0],
): string =>
  getSolutionsControllerDownloadOneV0Url(
    lesson.classId,
    lesson.sessionId,
    taskId,
    hash,
    {},
  );

/** Opens a page as the admin. */
export const openAs = async (
  page: Page,
  baseURL: string,
  path: string,
): Promise<void> => {
  await useAdminUser(page.context());
  await page.goto(`${baseURL}${path}`);
};

/** The addresses (path and query) of the GET requests which match. */
export const recordRequests = (page: Page, pattern: RegExp) => {
  const urls: string[] = [];
  page.on("request", (request) => {
    if (request.method() !== "GET") {
      return;
    }
    const url = new URL(request.url());
    if (pattern.test(url.pathname)) {
      urls.push(`${url.pathname}${url.search}`);
    }
  });

  return urls;
};

/** The requests for the current analyses of any task of the lesson. */
export const analysesPattern = (lesson: Lesson): RegExp =>
  new RegExp(
    `^/api/v0/classes/${lesson.classId}/sessions/${lesson.sessionId}/tasks?/(\\d+)/solutions/current-analyses$`,
  );

/** The task id inside the address of a request for analyses. */
export const taskOfRequest = (address: string): number =>
  Number(/\/tasks?\/(\d+)\//.exec(address)![1]);

export type Download = { hash: string; authorization: string | undefined };

/**
 * Answers the download of the files of the lesson with the text `files[hash]`
 * (a status of 404 for a hash which is not listed) and notes each request with
 * the login it carried.
 */
export const answerDownloads = async (
  page: Page,
  lesson: Lesson,
  files: Record<string, string | number>,
  taskId = lesson.taskIds[0],
) => {
  const downloads: Download[] = [];
  const pattern = new RegExp(
    `^/api/v0/classes/${lesson.classId}/sessions/${lesson.sessionId}/task/${taskId}/solutions/([^/]+)/download$`,
  );
  await page.route(
    (url) => pattern.test(url.pathname),
    (route) => {
      if (route.request().method() !== "GET") {
        return route.fallback();
      }
      const hash = pattern.exec(new URL(route.request().url()).pathname)![1];
      downloads.push({
        hash,
        authorization: route.request().headers()["authorization"],
      });
      const file = files[hash];
      const headers = { "Access-Control-Allow-Origin": "*" };

      if (typeof file === "number") {
        return route.fulfill({ status: file, headers, body: "" });
      }

      return route.fulfill({
        status: file === undefined ? 404 : 200,
        headers,
        contentType: "application/octet-stream",
        body: file ?? "",
      });
    },
  );

  return downloads;
};

/** A lesson of an anonymous class with the task files marked. */
export const forgedLesson = async (
  page: Page,
  request: Parameters<typeof makeLesson>[0],
  apiURL: string,
  options: { taskCount?: number } = {},
) => {
  const lesson = await makeLesson(request, apiURL, {
    isAnonymous: true,
    taskCount: options.taskCount ?? 1,
  });
  await markTaskFiles(page, lesson);

  return lesson;
};

/** The status text of the row of a student on the page of one task. */
export const statusOnTaskPage = (page: Page, studentId: number): Locator =>
  progressCell(rowOf(page, nicknameFor(studentId)));

/** An analysis of a student with a hash chosen by the test. */
export const analysisWith = (
  lesson: Lesson,
  options: {
    studentId: number;
    hash: string;
    tests: boolean[];
    isLatest?: boolean;
    taskId?: number;
  },
): CurrentStudentAnalysisDto => ({
  ...analysisDto({
    lesson,
    studentId: options.studentId,
    tests: options.tests,
    isLatest: options.isLatest,
    taskId: options.taskId,
  }),
  solutionHash: options.hash,
});
