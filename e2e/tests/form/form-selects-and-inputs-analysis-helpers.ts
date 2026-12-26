import { APIRequestContext, Browser, Page } from "@playwright/test";
import { expect } from "../../helpers";
import { useAdminUser } from "../../authentication-helpers";
import { waitUntil } from "../../setup/helpers";
import { SessionListPageModel } from "../sessions/session-list-page-model";
import { createAnonymousSubmission } from "../sessions/submission-management";
import checkXPositionWithAssertion from "../sessions/tasks/scratch/check-x-position-with-assertion";
import { adminHeaders } from "../task/solve-submit-helpers";
import { createStoredTask } from "../task/task-form-fields-helpers";
import {
  createStoredClass,
  createStoredLesson,
  unique,
} from "../sessions/session-form-fields-helpers";
import { getSolutionsControllerFindCurrentAnalysesV0Url } from "@/api/collimator/generated/endpoints/solutions/solutions";
import { CurrentAnalysesDto } from "@/api/collimator/generated/models";

const task = checkXPositionWithAssertion;

export type AnalysisLesson = {
  classId: number;
  sessionId: number;
  taskId: number;
  solutions: number;
};

/** The analysis pages of the task. */
export const analysisPaths = (
  lesson: AnalysisLesson,
): { pairs: string; solutions: string; analysis: string } => {
  const base = `/class/${lesson.classId}/session/${lesson.sessionId}/task/${lesson.taskId}`;

  return {
    pairs: `${base}/dissimilar-pairs`,
    solutions: `${base}/dissimilar-solutions`,
    analysis: `${base}/analysis`,
  };
};

const prepare = async (
  browser: Browser,
  baseURL: string,
  request: APIRequestContext,
  apiURL: string,
): Promise<AnalysisLesson> => {
  const classId = await createStoredClass(
    request,
    apiURL,
    unique("fsi analysis class"),
  );
  const taskId = await createStoredTask(request, apiURL, {
    title: unique("fsi analysis task"),
    description: "A stored description.",
  });
  const lesson = await createStoredLesson(request, apiURL, {
    classId,
    title: unique("fsi analysis lesson"),
    taskIds: [taskId],
    isAnonymous: true,
  });

  const context = await browser.newContext();
  let link: string;
  let page: Page;
  try {
    await useAdminUser(context);
    page = await context.newPage();
    await page.goto(`${baseURL}/class/${classId}/session`);
    const list = await SessionListPageModel.create(page);
    link = await list.getSessionLink(lesson.sessionId);
  } finally {
    await context.close();
  }

  const solutions = [...task.solutions.correct, ...task.solutions.incorrect];
  for (const solution of solutions) {
    await createAnonymousSubmission(browser, link, task, solution);
  }

  // the analyses are made after the upload
  const url = getSolutionsControllerFindCurrentAnalysesV0Url(
    classId,
    lesson.sessionId,
    taskId,
  );
  await waitUntil(
    async () => {
      const response = await request.get(`${apiURL}${url}`, {
        headers: adminHeaders(),
      });
      if (response.status() !== 200) {
        return false;
      }
      const analyses = (await response.json()) as CurrentAnalysesDto;

      return analyses.studentAnalyses.length === solutions.length;
    },
    60,
    500,
  );
  expect(solutions.length).toBeGreaterThan(1);

  return {
    classId,
    sessionId: lesson.sessionId,
    taskId,
    solutions: solutions.length,
  };
};

let cached: { file: string; lesson: Promise<AnalysisLesson> } | null = null;

/** One lesson with analysed solutions per spec file and worker. */
export const getAnalysisLesson = (
  file: string,
  browser: Browser,
  baseURL: string,
  request: APIRequestContext,
  apiURL: string,
): Promise<AnalysisLesson> => {
  if (cached?.file !== file) {
    cached = { file, lesson: prepare(browser, baseURL, request, apiURL) };
  }

  return cached.lesson;
};
