import { test } from "../../helpers";
import { useAdminUser } from "../../authentication-helpers";
import { goToTask } from "../task/submission-list-helpers";
import {
  analysesAnswer,
  bodyRows,
  cellOf,
  closeStudents,
  colorOf,
  colors,
  emptyTaskTableText,
  expect,
  expectStatus,
  failing,
  freshLesson,
  joinAsStudent,
  linkOf,
  loadIntoApp,
  nicknameOf,
  openList,
  openProgress,
  openedStudent,
  passing,
  passingSolution,
  readyForNextSubmit,
  rowNamed,
  rowOf,
  solutionWithAssertion,
  studentLinkPattern,
  submitStub,
  submitWithRealApp,
  submittedStudent,
  taskTableCell,
  taskTableRows,
  waitForStoredSubmissions,
  waitForActivity,
  waitForSubmissionAnalysis,
} from "./student-progress-data-helpers";

test.describe("/class/{id}/session/{id}/progress: the status of a submission", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test.afterEach(async () => {
    await closeStudents();
  });

  test("shows Complete with a link to the student for a submission of the real app whose tests all pass, in both tables", async ({
    browser,
    baseURL,
    page,
    request,
    apiURL,
  }) => {
    const lesson = await freshLesson(browser, baseURL!, request, apiURL);
    const student = await joinAsStudent(browser, lesson);
    const nickname = await nicknameOf(student);
    const stored = await submitWithRealApp(
      student,
      lesson,
      await passingSolution(),
    );
    await waitForSubmissionAnalysis(
      request,
      apiURL,
      lesson,
      stored.studentId,
      stored.hash,
    );

    await openProgress(page, baseURL!, lesson);

    const cell = cellOf(rowNamed(page, nickname), 1);
    await expectStatus(cell, "Complete");
    await expect(linkOf(cell)).toHaveAttribute(
      "href",
      studentLinkPattern(lesson, lesson.taskIds[0], stored.studentId),
    );
    await openList(page, baseURL!, lesson);
    const taskCell = taskTableCell(page, nickname);
    await expect(taskCell).toHaveText("Complete");
    await expect(linkOf(taskCell)).toHaveCount(0);
    expect(await colorOf(taskCell)).toBe(colors.complete);
  });

  test("shows Incomplete with a link to the student for a submission of the real app with a failing test, in both tables", async ({
    browser,
    baseURL,
    page,
    request,
    apiURL,
  }) => {
    const lesson = await freshLesson(browser, baseURL!, request, apiURL);
    const student = await joinAsStudent(browser, lesson);
    const nickname = await nicknameOf(student);
    const stored = await submitWithRealApp(
      student,
      lesson,
      await solutionWithAssertion({ expected: "50" }),
    );
    await waitForSubmissionAnalysis(
      request,
      apiURL,
      lesson,
      stored.studentId,
      stored.hash,
    );

    await openProgress(page, baseURL!, lesson);

    const cell = cellOf(rowNamed(page, nickname), 1);
    await expectStatus(cell, "Incomplete");
    await expect(linkOf(cell)).toHaveAttribute(
      "href",
      studentLinkPattern(lesson, lesson.taskIds[0], stored.studentId),
    );
    await openList(page, baseURL!, lesson);
    const taskCell = taskTableCell(page, nickname);
    await expect(taskCell).toHaveText("Incomplete");
    await expect(linkOf(taskCell)).toHaveCount(0);
    expect(await colorOf(taskCell)).toBe(colors.incomplete);
  });

  test("shows Incomplete, not Complete, for a submission which reports no tests at all", async ({
    browser,
    baseURL,
    page,
    request,
    apiURL,
  }) => {
    const lesson = await freshLesson(browser, baseURL!, request, apiURL);
    const student = await submittedStudent(browser, lesson, {});

    await openProgress(page, baseURL!, lesson);

    await expectStatus(
      cellOf(rowNamed(page, student.nickname), 1),
      "Incomplete",
    );
  });

  test("lets the most recent submission decide: passing, then failing, is Incomplete", async ({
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
    await readyForNextSubmit(student.page);
    await submitStub(student.page, lesson, { failed: [failing] });

    await openProgress(page, baseURL!, lesson);

    await expectStatus(
      cellOf(rowNamed(page, student.nickname), 1),
      "Incomplete",
    );
  });

  test("replaces an earlier passing submission by a later one without tests: Incomplete (known quirk?)", async ({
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
    await readyForNextSubmit(student.page);
    await submitStub(student.page, lesson, {});

    await openProgress(page, baseURL!, lesson);

    await expectStatus(
      cellOf(rowNamed(page, student.nickname), 1),
      "Incomplete",
    );
  });

  test("keeps Complete when the student goes on working after a passing submission", async ({
    browser,
    baseURL,
    page,
    request,
    apiURL,
  }) => {
    const lesson = await freshLesson(browser, baseURL!, request, apiURL);
    const student = await joinAsStudent(browser, lesson);
    const nickname = await nicknameOf(student);
    const stored = await submitWithRealApp(
      student,
      lesson,
      await passingSolution(),
    );
    await waitForSubmissionAnalysis(
      request,
      apiURL,
      lesson,
      stored.studentId,
      stored.hash,
    );
    // a newer version which was not submitted: the platform tracks it
    await loadIntoApp(student, await solutionWithAssertion({ expected: "50" }));
    await expect
      .poll(
        async () =>
          (await analysesAnswer(request, apiURL, lesson)).studentAnalyses.find(
            (analysis) =>
              analysis.studentId === stored.studentId && analysis.isLatest,
          )?.isStudentSolution,
        {
          message: "the latest analysis is not the one of the tracked work",
          timeout: 40_000,
        },
      )
      .toBe(false);

    await openProgress(page, baseURL!, lesson);

    await expectStatus(cellOf(rowNamed(page, nickname), 1), "Complete");
  });

  test("lists a student who only opened a task, without a submission, as Incomplete with a link (known quirk?)", async ({
    browser,
    baseURL,
    page,
    request,
    apiURL,
  }) => {
    const lesson = await freshLesson(browser, baseURL!, request, apiURL);
    const student = await openedStudent(browser, lesson);
    await waitForActivity(request, apiURL, lesson, student.studentId);

    await openProgress(page, baseURL!, lesson);

    const cell = cellOf(rowNamed(page, student.nickname), 1);
    await expectStatus(cell, "Incomplete");
    await expect(linkOf(cell)).toHaveAttribute(
      "href",
      studentLinkPattern(lesson, lesson.taskIds[0], student.studentId),
    );
  });
});

test.describe("/class/{id}/session/{id}/progress: the cells of several tasks and students", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test.afterEach(async () => {
    await closeStudents();
  });

  test("shows Not Started, without a link, for the task the student did not touch, and lists no row for them in the table of that task", async ({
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

    await waitForStoredSubmissions(request, apiURL, lesson, student.studentId, [
      lesson.taskIds[0],
    ]);
    await openProgress(page, baseURL!, lesson);

    const row = rowNamed(page, student.nickname);
    await expectStatus(cellOf(row, 1), "Complete");
    await expectStatus(cellOf(row, 2), "Not Started");
    await expect(row.locator("a")).toHaveCount(1);
    await openList(page, baseURL!, lesson, lesson.taskIds[1]);
    await expect(page.getByText(emptyTaskTableText)).toBeVisible();
    await expect(rowOf(page, student.nickname)).toHaveCount(0);
  });

  test("gives two students their own rows and statuses", async ({
    browser,
    baseURL,
    page,
    request,
    apiURL,
  }) => {
    const lesson = await freshLesson(browser, baseURL!, request, apiURL);
    const passed = await submittedStudent(browser, lesson, {
      passed: [passing],
    });
    const failed = await submittedStudent(browser, lesson, {
      failed: [failing],
    });

    await openProgress(page, baseURL!, lesson);

    await expect(bodyRows(page)).toHaveCount(2);
    await expectStatus(cellOf(rowNamed(page, passed.nickname), 1), "Complete");
    await expectStatus(
      cellOf(rowNamed(page, failed.nickname), 1),
      "Incomplete",
    );
  });

  test("shows in the table of each task only the status of that task", async ({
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
    await readyForNextSubmit(student.page);
    await goToTask(student.page, baseURL!, lesson, lesson.taskIds[1]);
    await submitStub(student.page, lesson, {
      failed: [failing],
      taskId: lesson.taskIds[1],
    });

    await waitForStoredSubmissions(
      request,
      apiURL,
      lesson,
      student.studentId,
      lesson.taskIds.slice(0, 2),
    );
    await openList(page, baseURL!, lesson, lesson.taskIds[0]);
    await expect(taskTableRows(page)).toHaveCount(1);
    await expect(taskTableCell(page, student.nickname)).toHaveText("Complete");
    await expect(linkOf(taskTableCell(page, student.nickname))).toHaveCount(0);

    await openList(page, baseURL!, lesson, lesson.taskIds[1]);
    await expect(taskTableRows(page)).toHaveCount(1);
    await expect(taskTableCell(page, student.nickname)).toHaveText(
      "Incomplete",
    );
    await expect(linkOf(taskTableCell(page, student.nickname))).toHaveCount(0);
  });
});
