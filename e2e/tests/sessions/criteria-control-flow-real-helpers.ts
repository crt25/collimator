import { APIRequestContext, Browser, Page } from "@playwright/test";
import { expect } from "../../helpers";
import { closeStudents, joinAsStudent } from "../task/solve-submit-helpers";
import {
  freshLesson,
  openList,
  passing,
  submitStub,
  waitForAnalysis,
} from "../task/submission-list-helpers";
import { analysisPath } from "./starred-solutions-helpers";
import { recordCircles } from "./analysis-filter-state-helpers";
import type { Lesson } from "../task/solve-submit-helpers";

export { expect, closeStudents };
export type { Lesson };

/**
 * A lesson with one anonymous student for every project text, who submit it
 * through the stub app (the backend takes the text as the Scratch solution).
 * The page of the teacher waits until the backend has analysed every
 * solution, and then opens the analysis page of the task.
 */
export const openAnalysedProjects = async (
  page: Page,
  browser: Browser,
  baseURL: string,
  request: APIRequestContext,
  apiURL: string,
  projects: string[],
): Promise<Lesson> => {
  const lesson = await freshLesson(browser, baseURL, request, apiURL);
  const stored: { studentId: number; hash: string }[] = [];
  for (const content of projects) {
    const student = await joinAsStudent(browser, lesson, { stub: true });
    const response = await submitStub(student, lesson, {
      passed: [passing],
      content,
    });
    const upload = await response.json();
    stored.push({ studentId: upload.studentId, hash: upload.solution.hash });
  }
  await openList(page, baseURL, lesson);
  for (const { studentId, hash } of stored) {
    await waitForAnalysis(page, lesson, studentId, hash);
  }
  await recordCircles(page);
  await page.goto(`${baseURL}${analysisPath(lesson)}`);

  return lesson;
};
