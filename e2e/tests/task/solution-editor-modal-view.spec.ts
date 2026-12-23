import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { closeStudents, getLesson } from "./solve-submit-helpers";
import {
  expandApp,
  modalLocators,
  openStudentSolution,
} from "./solution-editor-modal-helpers";

test.describe("the dialog which shows the solution of a student", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test.afterEach(async () => {
    await closeStudents();
  });

  test("offers Reset and Cancel and none of Import, Export and Save", async ({
    browser,
    page,
    request,
    apiURL,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const app = await openStudentSolution(
      browser,
      page,
      request,
      apiURL,
      baseURL!,
      lesson,
    );

    await expandApp(page);

    const opened = modalLocators(page);
    await app.waitForRequests("loadSubmission", 1, 1);
    await expect(opened.reset).toBeEnabled();
    await expect(opened.cancel).toBeVisible();
    await expect(opened.import).toHaveCount(0);
    await expect(opened.export).toHaveCount(0);
    await expect(opened.save).toHaveCount(0);
  });

  test("is titled View solution", async ({
    browser,
    page,
    request,
    apiURL,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    await openStudentSolution(browser, page, request, apiURL, baseURL!, lesson);

    await expandApp(page);

    await expect(modalLocators(page).modal.getByRole("heading")).toHaveText(
      "View solution",
    );
  });

  test("loads the solution into its app again for Reset, with the buttons disabled until the app has answered", async ({
    browser,
    page,
    request,
    apiURL,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const app = await openStudentSolution(
      browser,
      page,
      request,
      apiURL,
      baseURL!,
      lesson,
    );
    await expandApp(page);
    const opened = modalLocators(page);
    await app.waitForRequests("loadSubmission", 1, 1);
    await expect(opened.reset).toBeEnabled();
    const first = app.requests("loadSubmission", 1)[0];
    app.behave("loadSubmission", "hold", 1);

    await opened.reset.click();

    await app.waitForRequests("loadSubmission", 1, 1);
    await expect(opened.reset).toBeDisabled();
    await expect(opened.cancel).toBeEnabled();

    app.release("loadSubmission");

    await expect(opened.reset).toBeEnabled();
    const second = app.requests("loadSubmission", 1)[1];
    expect(second.submission).toBe(first.submission);
    expect(second.task).toBe(first.task);
    expect(app.requests("loadSubmission", 0)).toHaveLength(1);
  });

  test("closes with Cancel at once, without a question, and leaves the page", async ({
    browser,
    page,
    request,
    apiURL,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const app = await openStudentSolution(
      browser,
      page,
      request,
      apiURL,
      baseURL!,
      lesson,
    );
    await expandApp(page);
    const opened = modalLocators(page);
    await app.waitForRequests("loadSubmission", 1, 1);
    await expect(opened.reset).toBeEnabled();

    await opened.cancel.click();

    await expect(opened.modal).toHaveCount(0);
    await expect(opened.question).toHaveCount(0);
    await expect(page.locator("iframe")).toHaveCount(1);
  });

  test("shows the footer which the page passes on", async ({
    browser,
    page,
    request,
    apiURL,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const app = await openStudentSolution(
      browser,
      page,
      request,
      apiURL,
      baseURL!,
      lesson,
    );
    // the comparison of the lesson passes the axes of the chart as a footer
    await page.goto(
      `${baseURL}/class/${lesson.classId}/session/${lesson.sessionId}/task/${lesson.taskIds[0]}/analysis`,
    );
    await page
      .getByRole("heading", { name: "Student solutions" })
      .locator("xpath=..")
      .getByRole("button")
      .first()
      .click();
    await app.waitForRequests("loadSubmission", 1, 1);

    await expandApp(page);

    const modal = modalLocators(page).modal;
    await expect(modal.getByText(/^Statement: \d+/)).toBeVisible();
    await expect(modal.getByText(/^Passed Tests: \d+/)).toBeVisible();
  });
});
