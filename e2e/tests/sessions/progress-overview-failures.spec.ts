import { test } from "../../helpers";
import { useAdminUser } from "../../authentication-helpers";
import {
  analysesPath,
  answerWith,
  bodyRows,
  blockExternalHosts,
  cellOf,
  closeStudents,
  connectivityText,
  expect,
  expectStatus,
  freezeClock,
  freshLesson,
  genericLoadText,
  inviteButton,
  jsonAnswer,
  makeLesson,
  mockWork,
  openProgress,
  openedStudent,
  passInSteps,
  passing,
  progressList,
  readyForNextSubmit,
  failing,
  rowNamed,
  solutionDto,
  solutionsPath,
  submitStub,
  submittedStudent,
  waitForActivity,
  freshId,
} from "./progress-overview-helpers";

test.describe("/class/{id}/session/{id}/progress: failing requests", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test.afterEach(async () => {
    await closeStudents();
  });

  test("shows the generic error in the list area only when the solutions of a task fail to load", async ({
    browser,
    baseURL,
    page,
    request,
    apiURL,
  }) => {
    const lesson = await freshLesson(browser, baseURL!, request, apiURL);
    await submittedStudent(browser, lesson, { passed: [passing] });
    await answerWith(
      page,
      "GET",
      solutionsPath(lesson, lesson.taskIds[1]),
      jsonAnswer(500),
    );

    await openProgress(page, baseURL!, lesson);

    await expect(progressList(page).getByText(genericLoadText)).toBeVisible();
    await expect(progressList(page).getByRole("table")).toHaveCount(0);
    await expect(page.getByTestId("session-progress-tab")).toBeVisible();
    await expect(inviteButton(page)).toBeVisible();
  });

  test("shows the connectivity message in the list area only when a solutions request is dropped", async ({
    browser,
    baseURL,
    page,
    request,
    apiURL,
  }) => {
    const lesson = await freshLesson(browser, baseURL!, request, apiURL);
    await submittedStudent(browser, lesson, { passed: [passing] });
    await answerWith(page, "GET", solutionsPath(lesson), "abort");

    await openProgress(page, baseURL!, lesson);

    await expect(progressList(page).getByText(connectivityText)).toBeVisible();
    await expect(progressList(page).getByRole("table")).toHaveCount(0);
    await expect(page.getByText(genericLoadText)).toHaveCount(0);
    await expect(inviteButton(page)).toBeVisible();
  });

  test("signs the teacher out when the login is no longer accepted for the solutions", async ({
    browser,
    baseURL,
    page,
    request,
    apiURL,
  }) => {
    const lesson = await freshLesson(browser, baseURL!, request, apiURL);
    await submittedStudent(browser, lesson, { passed: [passing] });
    await blockExternalHosts(page);
    await answerWith(page, "GET", solutionsPath(lesson), jsonAnswer(401));
    const signOut = page.waitForRequest(
      (r) => new URL(r.url()).pathname.replace(/\/$/, "") === "/logout",
    );

    await openProgress(page, baseURL!, lesson);

    await signOut;
    await expect(page).not.toHaveURL(/\/progress/);
    await expect(page.getByText(genericLoadText)).toHaveCount(0);
  });

  test("builds the list from the solutions without a message when the analyses fail", async ({
    browser,
    baseURL,
    page,
    request,
    apiURL,
  }) => {
    const lesson = await freshLesson(browser, baseURL!, request, apiURL);
    const student = await submittedStudent(browser, lesson, {
      passed: [passing],
    });
    for (const taskId of lesson.taskIds) {
      await answerWith(
        page,
        "GET",
        analysesPath(lesson, taskId),
        jsonAnswer(500),
      );
    }

    await openProgress(page, baseURL!, lesson);

    const row = rowNamed(page, student.nickname);
    await expect(row).toHaveCount(1);
    await expectStatus(cellOf(row, 1), "Complete");
    await expectStatus(cellOf(row, 2), "Not Started");
    await expect(page.getByText(genericLoadText)).toHaveCount(0);
    await expect(page.getByText(connectivityText)).toHaveCount(0);
  });

  test("misses a student who only has activity, without a message, when the analyses fail (known quirk?)", async ({
    browser,
    baseURL,
    page,
    request,
    apiURL,
  }) => {
    const lesson = await freshLesson(browser, baseURL!, request, apiURL);
    const submitting = await submittedStudent(browser, lesson, {
      passed: [passing],
    });
    const opening = await openedStudent(browser, lesson);
    await waitForActivity(request, apiURL, lesson, opening.studentId);
    for (const taskId of lesson.taskIds) {
      await answerWith(
        page,
        "GET",
        analysesPath(lesson, taskId),
        jsonAnswer(500),
      );
    }

    await openProgress(page, baseURL!, lesson);

    await expect(rowNamed(page, submitting.nickname)).toHaveCount(1);
    await expect(bodyRows(page)).toHaveCount(1);
    await expect(rowNamed(page, opening.nickname)).toHaveCount(0);
    await expect(page.getByText(genericLoadText)).toHaveCount(0);
  });

  test("keeps the rows it shows, without a message, when a refresh of the solutions fails", async ({
    baseURL,
    page,
    request,
    apiURL,
  }) => {
    const lesson = await makeLesson(request, apiURL, { isAnonymous: true });
    const studentId = freshId();
    await mockWork(page, lesson, {
      solutions: [solutionDto({ lesson, studentId, tests: [true] })],
    });
    await page.clock.install();
    await openProgress(page, baseURL!, lesson);
    await expect(bodyRows(page)).toHaveCount(1);
    await expectStatus(cellOf(bodyRows(page).first(), 1), "Complete");
    await freezeClock(page);
    const refusal = await answerWith(
      page,
      "GET",
      solutionsPath(lesson),
      jsonAnswer(500),
    );

    await passInSteps(page, 35);

    await expect.poll(() => refusal.seen()).toBeGreaterThan(0);
    await expect(bodyRows(page)).toHaveCount(1);
    await expectStatus(cellOf(bodyRows(page).first(), 1), "Complete");
    await expect(page.getByText(genericLoadText)).toHaveCount(0);
    await expect(page.getByText(connectivityText)).toHaveCount(0);
  });
});

test.describe("/class/{id}/session/{id}/progress: refreshing", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test.afterEach(async () => {
    await closeStudents();
  });

  test("shows a student who submitted after the page loaded, within the refresh interval, without a reload", async ({
    browser,
    baseURL,
    page,
    request,
    apiURL,
  }) => {
    const lesson = await freshLesson(browser, baseURL!, request, apiURL);
    const first = await submittedStudent(browser, lesson, {
      passed: [passing],
    });
    await page.clock.install();
    await openProgress(page, baseURL!, lesson);
    await expect(bodyRows(page)).toHaveCount(1);
    await freezeClock(page);
    const second = await submittedStudent(browser, lesson, {
      failed: [failing],
    });

    await passInSteps(page, 35);

    await expect(bodyRows(page)).toHaveCount(2);
    await expectStatus(cellOf(rowNamed(page, first.nickname), 1), "Complete");
    await expectStatus(
      cellOf(rowNamed(page, second.nickname), 1),
      "Incomplete",
    );
  });

  test("updates the status of a student who submitted again, within the refresh interval, without a reload", async ({
    browser,
    baseURL,
    page,
    request,
    apiURL,
  }) => {
    const lesson = await freshLesson(browser, baseURL!, request, apiURL);
    const student = await submittedStudent(browser, lesson, {
      failed: [failing],
    });
    await page.clock.install();
    await openProgress(page, baseURL!, lesson);
    const cell = cellOf(rowNamed(page, student.nickname), 1);
    await expectStatus(cell, "Incomplete");
    await freezeClock(page);
    await readyForNextSubmit(student.page);
    await submitStub(student.page, lesson, { passed: [passing] });

    await passInSteps(page, 35);

    await expectStatus(cell, "Complete");
  });
});
