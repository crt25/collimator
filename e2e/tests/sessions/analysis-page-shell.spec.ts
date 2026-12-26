import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  answerWith,
  classPath,
  genericMessages,
  holdAnswer,
  jsonAnswer,
  sessionPath,
  spinner,
} from "../robustness/data-loading-helpers";
import { taskPath } from "../task/task-form-submit-helpers";
import {
  analysesBody,
  analysesPath,
  analysisLesson,
  analysisPageOf,
  analysisTab,
  answerAnalyses,
  breadcrumbOf,
  groupHeadings,
  heading,
  taskHeading,
  subtaskOptions,
  subtaskSelect,
} from "./analysis-page-helpers";

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the page", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("shows the title of the task in the header and as heading, with breadcrumbs and the analysis tab", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);

    await page.goto(`${baseURL}${analysisPageOf(lesson)}`);

    await expect(page).toHaveTitle(
      `ClassMosaic - Analysis - ${lesson.taskTitles[0]}`,
    );
    await expect(taskHeading(page, lesson.taskTitles[0])).toBeVisible();
    await expect(subtaskSelect(page)).toBeVisible();
    await expect(analysisTab(page)).toHaveAttribute("aria-selected", "true");
    await expect(page.getByTestId("task-instance-details-tab")).toHaveAttribute(
      "aria-selected",
      "false",
    );
    const crumbs = breadcrumbOf(page);
    await expect(
      crumbs.getByRole("link", { name: /^analysis class / }),
    ).toHaveAttribute("href", `/class/${lesson.classId}/detail`);
    await expect(
      crumbs.getByRole("link", { name: lesson.title }),
    ).toHaveAttribute(
      "href",
      `/class/${lesson.classId}/session/${lesson.sessionId}/progress`,
    );
    await expect(crumbs.getByRole("link", { name: "Tasks" })).toHaveAttribute(
      "href",
      `/class/${lesson.classId}/session/${lesson.sessionId}/task`,
    );
  });

  test("asks for the analyses of the class, lesson and task of the address, student solutions only and without past stars", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL, { taskCount: 2 });
    const answered = await answerAnalyses(
      page,
      lesson,
      analysesBody([]),
      lesson.taskIds[1],
    );

    await page.goto(`${baseURL}${analysisPageOf(lesson, lesson.taskIds[1])}`);

    await expect(subtaskSelect(page)).toBeVisible();
    expect(answered.urls.length).toBeGreaterThan(0);
    for (const address of new Set(answered.urls)) {
      const url = new URL(address);
      expect(url.pathname).toBe(analysesPath(lesson, lesson.taskIds[1]));
      expect(Object.fromEntries(url.searchParams)).toEqual({
        studentSolutionsOnly: "true",
        ignoreStarredSolutions: "true",
      });
    }
  });

  test("shows a spinner and an empty title while the task loads, then the page", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    const held = await holdAnswer(page, "GET", taskPath(lesson.taskIds[0]));

    await page.goto(`${baseURL}${analysisPageOf(lesson)}`);

    await expect.poll(held.seen).toBeGreaterThan(0);
    await expect(spinner(page)).toHaveCount(1);
    await expect(page).toHaveTitle("ClassMosaic - Analysis -");
    await expect(subtaskSelect(page)).toHaveCount(0);
    await expect(analysisTab(page)).toHaveCount(0);
    held.release();
    await expect(subtaskSelect(page)).toBeVisible();
    await expect(spinner(page)).toHaveCount(0);
    await expect(page).toHaveTitle(
      `ClassMosaic - Analysis - ${lesson.taskTitles[0]}`,
    );
  });

  test("keeps the heading and tabs and shows a spinner in place of the analyzer while the analyses load", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    const held = await holdAnswer(page, "GET", analysesPath(lesson));

    await page.goto(`${baseURL}${analysisPageOf(lesson)}`);

    await expect.poll(held.seen).toBeGreaterThan(0);
    await expect(taskHeading(page, lesson.taskTitles[0])).toBeVisible();
    await expect(analysisTab(page)).toBeVisible();
    await expect(spinner(page)).toHaveCount(1);
    await expect(subtaskSelect(page)).toHaveCount(0);
    await expect(page.getByTestId("analysis-chart")).toHaveCount(0);
    await expect(heading(page, "Comparison")).toHaveCount(0);
    held.release();
    await expect(subtaskSelect(page)).toBeVisible();
    await expect(spinner(page)).toHaveCount(0);
  });

  test("shows the error and no analyzer when the class cannot be loaded", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await answerWith(page, "GET", classPath(lesson.classId), jsonAnswer(500));

    await page.goto(`${baseURL}${analysisPageOf(lesson)}`);

    await expect(genericMessages(page)).toHaveCount(1);
    await expect(subtaskSelect(page)).toHaveCount(0);
    await expect(taskHeading(page, lesson.taskTitles[0])).toHaveCount(0);
    await expect(spinner(page)).toHaveCount(0);
  });

  test("shows the error and no analyzer when the lesson cannot be loaded", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await answerWith(
      page,
      "GET",
      sessionPath(lesson.classId, lesson.sessionId),
      jsonAnswer(404),
    );

    await page.goto(`${baseURL}${analysisPageOf(lesson)}`);

    await expect(genericMessages(page)).toHaveCount(1);
    await expect(subtaskSelect(page)).toHaveCount(0);
    await expect(taskHeading(page, lesson.taskTitles[0])).toHaveCount(0);
  });

  test("shows the error, an empty title and no analyzer for a task which does not exist", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);

    await page.goto(`${baseURL}${analysisPageOf(lesson, 987654321)}`);

    await expect(genericMessages(page)).toHaveCount(1);
    await expect(page).toHaveTitle("ClassMosaic - Analysis -");
    await expect(subtaskSelect(page)).toHaveCount(0);
    await expect(spinner(page)).toHaveCount(0);
  });

  test("shows one error for each of the loads which fail", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await answerWith(page, "GET", classPath(lesson.classId), jsonAnswer(500));
    await answerWith(page, "GET", taskPath(lesson.taskIds[0]), jsonAnswer(500));

    await page.goto(`${baseURL}${analysisPageOf(lesson)}`);

    await expect(genericMessages(page)).toHaveCount(2);
    await expect(subtaskSelect(page)).toHaveCount(0);
  });

  test("keeps the page and shows the error in place of the analyzer when the analyses cannot be loaded", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await answerWith(page, "GET", analysesPath(lesson), jsonAnswer(500));

    await page.goto(`${baseURL}${analysisPageOf(lesson)}`);

    await expect(genericMessages(page)).toHaveCount(1);
    await expect(taskHeading(page, lesson.taskTitles[0])).toBeVisible();
    await expect(analysisTab(page)).toBeVisible();
    await expect(subtaskSelect(page)).toHaveCount(0);
    await expect(page.getByTestId("analysis-chart")).toHaveCount(0);
    await expect(heading(page, "Comparison")).toHaveCount(0);
  });

  test("offers the switch for real names only in a lesson which is not anonymous", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const anonymous = await analysisLesson(request, apiURL, {
      isAnonymous: true,
    });
    const named = await analysisLesson(request, apiURL, { isAnonymous: false });

    await page.goto(`${baseURL}${analysisPageOf(anonymous)}`);
    await expect(subtaskSelect(page)).toBeVisible();
    await expect(page.getByText("Anonymize Names")).toHaveCount(0);

    await page.goto(`${baseURL}${analysisPageOf(named)}`);
    await expect(subtaskSelect(page)).toBeVisible();
    await expect(page.getByText("Anonymize Names")).toHaveCount(1);
  });

  test("links the tabs to the other pages of the task", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    const base = `/class/${lesson.classId}/session/${lesson.sessionId}/task/${lesson.taskIds[0]}`;
    await page.goto(`${baseURL}${analysisPageOf(lesson)}`);
    await expect(subtaskSelect(page)).toBeVisible();

    for (const [testId, path] of [
      ["task-instance-details-tab", "detail"],
      ["task-instance-reference-solutions-tab", "reference-solutions"],
      ["task-instance-student-results-tab", "student"],
      ["task-instance-analysis-tab", "analysis"],
      ["task-instance-dissimilar-solutions-tab", "dissimilar-solutions"],
      ["task-instance-dissimilar-pairs-tab", "dissimilar-pairs"],
      ["task-instance-showcase-tab", "showcase"],
    ]) {
      await expect(page.getByTestId(testId)).toHaveAttribute(
        "href",
        `${base}/${path}`,
      );
    }
    await page.getByTestId("task-instance-details-tab").click();
    await page.waitForURL(`${baseURL}${base}/detail`);
  });

  test("shows the parameters and an empty comparison, without an error, for a task without analyses", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await answerAnalyses(page, lesson, analysesBody([]));

    await page.goto(`${baseURL}${analysisPageOf(lesson)}`);

    await expect(subtaskSelect(page)).toContainText("All sub-tasks");
    await expect(heading(page, "Comparison")).toBeVisible();
    await expect(genericMessages(page)).toHaveCount(0);
    await expect(groupHeadings(page)).toHaveCount(0);
    await subtaskSelect(page).click();
    await expect(subtaskOptions(page)).toHaveCount(0);
  });

  test("gets no analysis at all from the backend for a new task and shows no group", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    const response = page.waitForResponse(
      (r) => new URL(r.url()).pathname === analysesPath(lesson),
    );

    await page.goto(`${baseURL}${analysisPageOf(lesson)}`);

    const body = await (await response).json();
    expect(body).toEqual({ studentAnalyses: [], referenceAnalyses: [] });
    await expect(heading(page, "Comparison")).toBeVisible();
    await expect(groupHeadings(page)).toHaveCount(0);
    await expect(genericMessages(page)).toHaveCount(0);
  });
});
