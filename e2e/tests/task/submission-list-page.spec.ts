import { APIRequestContext, Locator, Page } from "@playwright/test";
import { expect, test } from "../../helpers";
import {
  answerWith,
  genericLoadText,
  holdAnswer,
  jsonAnswer,
} from "../robustness/data-loading-helpers";
import {
  adminHeaders,
  closeStudents,
  getLesson,
  joinAsStudent,
  loadIntoApp,
  passingSolution,
  paths,
  submitAndWait,
} from "./solve-submit-helpers";
import {
  getNamedLesson,
  emptyText,
  listPath,
  nicknameOf,
  openList,
  passing,
  progressCell,
  progressList,
  rowOf,
  starButton,
  submitStub,
  waitForAnalysis,
  freshLesson,
} from "./submission-list-helpers";
import { getSolutionsControllerFindCurrentAnalysesV0Url } from "@/api/collimator/generated/endpoints/solutions/solutions";

const apiTask = (taskId: number): string => `/api/v0/tasks/${taskId}`;

const anonymizeSwitch = (page: Page): Locator =>
  page.getByRole("checkbox", { name: "Anonymize Names" });

const tabIds = [
  "task-instance-details-tab",
  "task-instance-reference-solutions-tab",
  "task-instance-student-results-tab",
  "task-instance-analysis-tab",
  "task-instance-dissimilar-solutions-tab",
  "task-instance-dissimilar-pairs-tab",
  "task-instance-showcase-tab",
];

const titleOfTask = async (
  request: APIRequestContext,
  apiURL: string,
  taskId: number,
): Promise<string> => {
  const response = await request.get(`${apiURL}${apiTask(taskId)}`, {
    headers: adminHeaders(),
  });

  return (await response.json()).title;
};

test.describe("/class/{id}/session/{id}/task/{id}/student: the page", () => {
  test.afterEach(async () => {
    await closeStudents();
  });

  test("shows the title of the task as heading and in the title of the browser tab", async ({
    browser,
    baseURL,
    apiURL,
    request,
    page,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const title = await titleOfTask(request, apiURL, lesson.taskIds[0]);
    const other = await titleOfTask(request, apiURL, lesson.taskIds[1]);

    await openList(page, baseURL!, lesson);

    await expect(page.getByText(title, { exact: true })).toHaveCount(1);
    await expect(page).toHaveTitle(`ClassMosaic - Progress - ${title}`);
    expect(other).not.toBe(title);
    await expect(page.getByText(other, { exact: true })).toHaveCount(0);
  });

  test("names the columns of the table and has no column of the last login", async ({
    browser,
    baseURL,
    page,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const student = await joinAsStudent(browser, lesson, { stub: true });
    await submitStub(student, lesson, { passed: [passing] });
    const nickname = await nicknameOf(student);

    await openList(page, baseURL!, lesson);

    await expect(rowOf(page, nickname)).toBeVisible();
    const headers = progressList(page).getByRole("columnheader");
    await expect(headers).toHaveText([
      "Name",
      "Student Progress",
      "Current Version",
      "Previous Version",
      "",
    ]);
    await expect(page.getByText("Last Login Date")).toHaveCount(0);
  });

  test("shows the empty message for a task nobody has worked on in an anonymous lesson", async ({
    browser,
    baseURL,
    page,
    request,
    apiURL,
  }) => {
    const lesson = await freshLesson(browser, baseURL!, request, apiURL);

    await openList(page, baseURL!, lesson);

    await expect(page.getByText(emptyText)).toBeVisible();
    await expect(progressList(page).locator("table")).toHaveCount(0);
  });

  test("shows the empty message for a lesson which is not anonymous and whose class has no students", async ({
    browser,
    baseURL,
    page,
    request,
    apiURL,
  }, testInfo) => {
    const lesson = await getNamedLesson(
      browser,
      baseURL!,
      request,
      apiURL,
      testInfo,
    );

    await openList(page, baseURL!, lesson);

    await expect(page.getByText(emptyText)).toBeVisible();
    await expect(progressList(page).locator("table")).toHaveCount(0);
  });

  test("shows a spinner instead of the table while the solutions load", async ({
    browser,
    baseURL,
    page,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const student = await joinAsStudent(browser, lesson, { stub: true });
    await submitStub(student, lesson, { passed: [passing] });
    const nickname = await nicknameOf(student);
    const held = await holdAnswer(page, "GET", paths(lesson).list);

    await openList(page, baseURL!, lesson);

    await expect(
      progressList(page).locator(".p-progress-spinner"),
    ).toBeVisible();
    expect(held.seen()).toBeGreaterThan(0);
    await expect(progressList(page).locator("table")).toHaveCount(0);
    await expect(page.getByText(emptyText)).toHaveCount(0);
    held.release();
    await expect(rowOf(page, nickname)).toBeVisible();
    await expect(progressList(page).locator(".p-progress-spinner")).toHaveCount(
      0,
    );
  });

  test("shows the error instead of the table when the solutions cannot be loaded, and keeps the rest of the page", async ({
    browser,
    baseURL,
    apiURL,
    request,
    page,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const title = await titleOfTask(request, apiURL, lesson.taskIds[0]);
    await answerWith(page, "GET", paths(lesson).list, jsonAnswer(500));

    await openList(page, baseURL!, lesson);

    await expect(progressList(page).getByText(genericLoadText)).toBeVisible();
    await expect(page.getByText(title, { exact: true })).toBeVisible();
    await expect(page.getByTestId(tabIds[2])).toBeVisible();
    await expect(progressList(page).locator("table")).toHaveCount(0);
    await expect(page.getByText(emptyText)).toHaveCount(0);
  });

  test("shows the students without stars when the analyses cannot be loaded and says nothing (known quirk)", async ({
    browser,
    baseURL,
    page,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const student = await joinAsStudent(browser, lesson);
    await loadIntoApp(student, await passingSolution());
    const upload = await (await submitAndWait(student, lesson)).json();
    const nickname = await nicknameOf(student);
    await openList(page, baseURL!, lesson);
    await waitForAnalysis(page, lesson, upload.studentId, upload.solution.hash);
    await page.reload();
    // control: with the analyses the row has its star
    await expect(starButton(rowOf(page, nickname))).toBeVisible();

    const analyses = await answerWith(
      page,
      "GET",
      getSolutionsControllerFindCurrentAnalysesV0Url(
        lesson.classId,
        lesson.sessionId,
        lesson.taskIds[0],
      ),
      jsonAnswer(500),
    );
    await page.reload();

    const row = rowOf(page, nickname);
    await expect(progressCell(row)).toHaveText("Complete");
    expect(analyses.seen()).toBeGreaterThan(0);
    await expect(starButton(row)).toHaveCount(0);
    await expect(page.getByText(genericLoadText)).toHaveCount(0);
  });

  test("replaces the whole content with the error when the task cannot be loaded", async ({
    browser,
    baseURL,
    page,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    await answerWith(page, "GET", apiTask(lesson.taskIds[0]), jsonAnswer(500));

    await openList(page, baseURL!, lesson);

    await expect(page.getByText(genericLoadText)).toBeVisible();
    await expect(page.getByTestId(tabIds[2])).toHaveCount(0);
    await expect(progressList(page)).toHaveCount(0);
    await expect(page.getByText(emptyText)).toHaveCount(0);
  });

  test("shows the anonymization switch only for a lesson which is not anonymous", async ({
    browser,
    baseURL,
    page,
    request,
    apiURL,
  }, testInfo) => {
    const named = await getNamedLesson(
      browser,
      baseURL!,
      request,
      apiURL,
      testInfo,
    );
    const anonymous = await getLesson(browser, baseURL!, testInfo);

    await openList(page, baseURL!, named);
    await expect(page.getByText(emptyText)).toBeVisible();
    await expect(anonymizeSwitch(page)).toBeAttached();

    await page.goto(`${baseURL}${listPath(anonymous)}`);
    await expect(page.getByTestId(tabIds[2])).toBeVisible();
    await expect(page.getByText("Anonymize Names")).toHaveCount(0);
  });

  test("shows the seven tabs, marks the results as the current one and leads to the details", async ({
    browser,
    baseURL,
    page,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);

    await openList(page, baseURL!, lesson);

    for (const id of tabIds) {
      await expect(page.getByTestId(id)).toBeVisible();
    }
    await expect(page.getByRole("tab")).toHaveCount(tabIds.length);
    await expect(page.getByTestId(tabIds[2])).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(page.getByRole("tab", { selected: true })).toHaveCount(1);

    await page.getByTestId(tabIds[0]).click();

    await page.waitForURL(
      (url) =>
        url.pathname ===
        `/class/${lesson.classId}/session/${lesson.sessionId}/task/${lesson.taskIds[0]}/detail`,
    );
  });

  test("shows the class and the lesson in the breadcrumbs, linked to their pages", async ({
    browser,
    baseURL,
    apiURL,
    request,
    page,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const klass = await (
      await request.get(`${apiURL}/api/v0/classes/${lesson.classId}`, {
        headers: adminHeaders(),
      })
    ).json();
    const session = await (
      await request.get(`${apiURL}${paths(lesson).session}`, {
        headers: adminHeaders(),
      })
    ).json();

    await openList(page, baseURL!, lesson);

    const crumbs = page.getByRole("navigation", { name: "breadcrumb" });
    await expect(
      crumbs.getByRole("link", { name: klass.name }),
    ).toHaveAttribute("href", new RegExp(`/class/${lesson.classId}(/|$)`));
    await expect(
      crumbs.getByRole("link", { name: session.title }),
    ).toHaveAttribute(
      "href",
      new RegExp(`/class/${lesson.classId}/session/${lesson.sessionId}(/|$)`),
    );
  });
});
