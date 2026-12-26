import { APIRequestContext } from "@playwright/test";
import { expect, test } from "../../helpers";
import {
  answerWith,
  classPath,
  genericLoadText,
  holdAnswer,
  jsonAnswer,
} from "../robustness/data-loading-helpers";
import { adminHeaders, closeStudents, getLesson } from "./solve-submit-helpers";
import { taskFilePath } from "./solve-load-helpers";
import {
  expandButton,
  getSharedStudent,
  openViewer,
  tabIds,
  unreachableText,
} from "./student-solution-view-helpers";
import {
  getSolutionsControllerDownloadOneV0Url,
  getSolutionsControllerFindCurrentAnalysesV0Url,
} from "@/api/collimator/generated/endpoints/solutions/solutions";

const titleOfTask = async (
  request: APIRequestContext,
  apiURL: string,
  taskId: number,
): Promise<string> => {
  const response = await request.get(`${apiURL}/api/v0/tasks/${taskId}`, {
    headers: adminHeaders(),
  });

  return (await response.json()).title;
};

const spinner = ".p-progress-spinner";

test.describe("the page of a student's solution when data does not load", () => {
  test.afterEach(async () => {
    await closeStudents();
  });

  test("shows an error in place of the app when the solution cannot be downloaded, and keeps the rest of the page", async ({
    browser,
    baseURL,
    apiURL,
    request,
    page,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const student = await getSharedStudent(
      browser,
      request,
      apiURL,
      lesson,
      testInfo,
    );
    const title = await titleOfTask(request, apiURL, lesson.taskIds[0]);
    await answerWith(
      page,
      "GET",
      getSolutionsControllerDownloadOneV0Url(
        lesson.classId,
        lesson.sessionId,
        lesson.taskIds[0],
        student.hash,
        {},
      ),
      jsonAnswer(500),
    );

    const app = await openViewer(page, baseURL!, lesson, student.studentId);

    await expect(page.getByText(genericLoadText)).toBeVisible();
    await expect(page.getByText(title, { exact: true })).toBeVisible();
    await expect(page.getByTestId(tabIds[2])).toBeVisible();
    await expect(page.locator("iframe")).toHaveCount(0);
    await expect(expandButton(page)).toHaveCount(0);
    expect(app.served).toEqual([]);
  });

  test("says that the server could not be reached when the download of the solution is cut", async ({
    browser,
    baseURL,
    apiURL,
    request,
    page,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const student = await getSharedStudent(
      browser,
      request,
      apiURL,
      lesson,
      testInfo,
    );
    await answerWith(
      page,
      "GET",
      getSolutionsControllerDownloadOneV0Url(
        lesson.classId,
        lesson.sessionId,
        lesson.taskIds[0],
        student.hash,
        {},
      ),
      "abort",
    );

    const app = await openViewer(page, baseURL!, lesson, student.studentId);

    await expect(page.getByText(unreachableText)).toBeVisible();
    await expect(page.locator("iframe")).toHaveCount(0);
    await expect(expandButton(page)).toHaveCount(0);
    expect(app.served).toEqual([]);
  });

  test("shows an error in place of the app when the file of the task cannot be downloaded", async ({
    browser,
    baseURL,
    apiURL,
    request,
    page,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const student = await getSharedStudent(
      browser,
      request,
      apiURL,
      lesson,
      testInfo,
    );
    await answerWith(
      page,
      "GET",
      taskFilePath(lesson.taskIds[0]),
      jsonAnswer(500),
    );

    const app = await openViewer(page, baseURL!, lesson, student.studentId);

    await expect(page.getByText(genericLoadText)).toBeVisible();
    await expect(page.getByTestId(tabIds[2])).toBeVisible();
    await expect(page.locator("iframe")).toHaveCount(0);
    await expect(expandButton(page)).toHaveCount(0);
    expect(app.served).toEqual([]);
  });

  test("replaces the whole content with the error when the analyses cannot be loaded, and keeps the header", async ({
    browser,
    baseURL,
    apiURL,
    request,
    page,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const student = await getSharedStudent(
      browser,
      request,
      apiURL,
      lesson,
      testInfo,
    );
    const title = await titleOfTask(request, apiURL, lesson.taskIds[0]);
    await answerWith(
      page,
      "GET",
      getSolutionsControllerFindCurrentAnalysesV0Url(
        lesson.classId,
        lesson.sessionId,
        lesson.taskIds[0],
      ),
      jsonAnswer(500),
    );

    const app = await openViewer(page, baseURL!, lesson, student.studentId);

    await expect(page.getByText(genericLoadText)).toBeVisible();
    await expect(page.getByText(title, { exact: true })).toHaveCount(0);
    await expect(page.getByTestId(tabIds[2])).toHaveCount(0);
    await expect(page.locator("iframe")).toHaveCount(0);
    await expect(page.getByRole("banner")).toBeVisible();
    expect(app.served).toEqual([]);
  });

  test("replaces the whole content with the error when the class cannot be loaded", async ({
    browser,
    baseURL,
    apiURL,
    request,
    page,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const student = await getSharedStudent(
      browser,
      request,
      apiURL,
      lesson,
      testInfo,
    );
    const title = await titleOfTask(request, apiURL, lesson.taskIds[0]);
    await answerWith(page, "GET", classPath(lesson.classId), jsonAnswer(500));

    const app = await openViewer(page, baseURL!, lesson, student.studentId);

    await expect(page.getByText(genericLoadText)).toBeVisible();
    await expect(page.getByText(title, { exact: true })).toHaveCount(0);
    await expect(page.getByTestId(tabIds[2])).toHaveCount(0);
    await expect(page.locator("iframe")).toHaveCount(0);
    expect(app.served).toEqual([]);
  });

  test("shows only a spinner while the analyses load", async ({
    browser,
    baseURL,
    apiURL,
    request,
    page,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const student = await getSharedStudent(
      browser,
      request,
      apiURL,
      lesson,
      testInfo,
    );
    const title = await titleOfTask(request, apiURL, lesson.taskIds[0]);
    const held = await holdAnswer(
      page,
      "GET",
      getSolutionsControllerFindCurrentAnalysesV0Url(
        lesson.classId,
        lesson.sessionId,
        lesson.taskIds[0],
      ),
    );

    const app = await openViewer(page, baseURL!, lesson, student.studentId);

    await expect.poll(() => held.seen()).toBeGreaterThan(0);
    await expect(page.locator(spinner)).toBeVisible();
    await expect(page.getByText(title, { exact: true })).toHaveCount(0);
    await expect(page.getByTestId(tabIds[2])).toHaveCount(0);
    await expect(page.locator("iframe")).toHaveCount(0);
    held.release();
    await expect(page.getByText(title, { exact: true })).toBeVisible();
    await app.waitForRequests("loadSubmission", 1);
    await expect(page.locator(spinner)).toHaveCount(0);
  });

  test("offers the expand button only when both files have arrived", async ({
    browser,
    baseURL,
    apiURL,
    request,
    page,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const student = await getSharedStudent(
      browser,
      request,
      apiURL,
      lesson,
      testInfo,
    );
    const held = await holdAnswer(
      page,
      "GET",
      getSolutionsControllerDownloadOneV0Url(
        lesson.classId,
        lesson.sessionId,
        lesson.taskIds[0],
        student.hash,
        {},
      ),
    );

    const app = await openViewer(page, baseURL!, lesson, student.studentId);

    // the page is drawn once the analyses are there, then the files are asked
    await expect(page.getByTestId(tabIds[2])).toBeVisible();
    await expect.poll(() => held.seen()).toBeGreaterThan(0);
    await expect(page.locator(spinner)).toBeVisible();
    await expect(page.locator("iframe")).toHaveCount(0);
    await expect(expandButton(page)).toHaveCount(0);
    expect(app.served).toEqual([]);
    held.release();
    await expect(page.locator("iframe")).toHaveCount(1);
    await expect(expandButton(page)).toBeVisible();
    await expect(page.locator(spinner)).toHaveCount(0);
  });
});
