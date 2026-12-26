import { Page } from "@playwright/test";
import { expect, test } from "../../helpers";
import {
  adminKey,
  freshStudentId,
  insertStudent,
  openDatabase,
  anonymizeSwitch,
  toggleAnonymization,
  pagerButton,
} from "../classes/class-students-helpers";
import { closeStudents, joinAsStudent, paths } from "./solve-submit-helpers";
import {
  bodyRows,
  cannotDecryptText,
  detailsButton,
  emptyText,
  failing,
  getNamedLesson,
  goToTask,
  listPath,
  nameCell,
  nicknameOf,
  openList,
  passing,
  progressCell,
  progressList,
  readyForNextSubmit,
  refocusUntilVisible,
  rowOf,
  rowOfId,
  solutionPath,
  studentIdOf,
  submitStub,
  submitThroughApi,
  freshLesson,
} from "./submission-list-helpers";

const submittedStudent = async (
  browser: Parameters<typeof joinAsStudent>[0],
  lesson: Parameters<typeof joinAsStudent>[1],
  tests: { passed?: (typeof passing)[]; failed?: (typeof failing)[] },
): Promise<{ page: Page; nickname: string; studentId: number }> => {
  const page = await joinAsStudent(browser, lesson, { stub: true });
  await submitStub(page, lesson, tests);

  return {
    page,
    nickname: await nicknameOf(page),
    studentId: await studentIdOf(page),
  };
};

test.describe("/class/{id}/session/{id}/task/{id}/student: the rows", () => {
  test.afterEach(async () => {
    await closeStudents();
  });

  test("names an anonymous student by the nickname, without a mark for the identity", async ({
    browser,
    baseURL,
    page,
    request,
    apiURL,
  }) => {
    const lesson = await freshLesson(browser, baseURL!, request, apiURL);
    const { nickname } = await submittedStudent(browser, lesson, {
      passed: [passing],
    });

    await openList(page, baseURL!, lesson);

    // the names are anonymized by default: the nickname, without the mark
    const cell = nameCell(rowOf(page, nickname));
    await expect(cell).toHaveText(nickname);
    await expect(cell.locator("svg")).toHaveCount(0);
  });

  test("shows a student whose latest solution has only passing tests as complete", async ({
    browser,
    baseURL,
    page,
    request,
    apiURL,
  }) => {
    const lesson = await freshLesson(browser, baseURL!, request, apiURL);
    const { nickname } = await submittedStudent(browser, lesson, {
      passed: [passing, { ...passing, identifier: "id-pass-2" }],
    });

    await openList(page, baseURL!, lesson);

    await expect(progressCell(rowOf(page, nickname))).toHaveText("Complete");
  });

  test("shows a student whose latest solution has a failing test as incomplete", async ({
    browser,
    baseURL,
    page,
    request,
    apiURL,
  }) => {
    const lesson = await freshLesson(browser, baseURL!, request, apiURL);
    const { nickname } = await submittedStudent(browser, lesson, {
      passed: [passing],
      failed: [failing],
    });

    await openList(page, baseURL!, lesson);

    await expect(progressCell(rowOf(page, nickname))).toHaveText("Incomplete");
  });

  test("shows a student whose solution has no tests as incomplete", async ({
    browser,
    baseURL,
    page,
    request,
    apiURL,
  }) => {
    const lesson = await freshLesson(browser, baseURL!, request, apiURL);
    const { nickname } = await submittedStudent(browser, lesson, {});

    await openList(page, baseURL!, lesson);

    await expect(progressCell(rowOf(page, nickname))).toHaveText("Incomplete");
  });

  test("lets the latest solution decide the status, passing or failing", async ({
    browser,
    baseURL,
    page,
    request,
    apiURL,
  }) => {
    const lesson = await freshLesson(browser, baseURL!, request, apiURL);
    const student = await joinAsStudent(browser, lesson, { stub: true });
    const nickname = await nicknameOf(student);

    await submitStub(student, lesson, { passed: [passing] });
    await openList(page, baseURL!, lesson);
    await expect(progressCell(rowOf(page, nickname))).toHaveText("Complete");

    await readyForNextSubmit(student);
    await submitStub(student, lesson, { failed: [failing] });
    await page.reload();
    await expect(progressCell(rowOf(page, nickname))).toHaveText("Incomplete");

    await readyForNextSubmit(student);
    await submitStub(student, lesson, { passed: [passing] });
    await page.reload();
    await expect(progressCell(rowOf(page, nickname))).toHaveText("Complete");
  });

  test("lists a student with several solutions once", async ({
    browser,
    baseURL,
    page,
    request,
    apiURL,
  }) => {
    const lesson = await freshLesson(browser, baseURL!, request, apiURL);
    const student = await joinAsStudent(browser, lesson, { stub: true });
    const nickname = await nicknameOf(student);
    for (let count = 0; count < 3; count++) {
      if (count > 0) {
        await readyForNextSubmit(student);
      }
      await submitStub(student, lesson, { passed: [passing] });
    }

    await openList(page, baseURL!, lesson);

    await expect(rowOf(page, nickname)).toHaveCount(1);
    await expect(progressCell(rowOf(page, nickname))).toHaveText("Complete");
  });

  test("shows every student with the status of its own solution", async ({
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
    const second = await submittedStudent(browser, lesson, {
      failed: [failing],
    });

    await openList(page, baseURL!, lesson);

    expect(first.nickname).not.toBe(second.nickname);
    await expect(progressCell(rowOf(page, first.nickname))).toHaveText(
      "Complete",
    );
    await expect(progressCell(rowOf(page, second.nickname))).toHaveText(
      "Incomplete",
    );
  });

  test("lists a student only for the task it submitted", async ({
    browser,
    baseURL,
    page,
    request,
    apiURL,
  }) => {
    const lesson = await freshLesson(browser, baseURL!, request, apiURL);
    const student = await joinAsStudent(browser, lesson, { stub: true });
    const nickname = await nicknameOf(student);
    await goToTask(student, baseURL!, lesson, lesson.taskIds[1]);
    await submitStub(student, lesson, {
      passed: [passing],
      taskId: lesson.taskIds[1],
    });

    await openList(page, baseURL!, lesson, lesson.taskIds[1]);
    await expect(progressCell(rowOf(page, nickname))).toHaveText("Complete");

    await page.goto(`${baseURL}${listPath(lesson, lesson.taskIds[0])}`);
    await expect(page.getByText(emptyText)).toBeVisible();
    await expect(rowOf(page, nickname)).toHaveCount(0);
  });

  test("does not list a student who joined but has not submitted (known quirk)", async ({
    browser,
    baseURL,
    page,
    request,
    apiURL,
  }) => {
    const lesson = await freshLesson(browser, baseURL!, request, apiURL);
    const student = await joinAsStudent(browser, lesson, { stub: true });
    const nickname = await nicknameOf(student);
    expect(nickname).not.toBe("");

    await openList(page, baseURL!, lesson);

    // known quirk: the page says nobody is there although the student works
    await expect(page.getByText(emptyText)).toBeVisible();
    await expect(rowOf(page, nickname)).toHaveCount(0);
  });

  test("opens the solution of the student with the details button", async ({
    browser,
    baseURL,
    page,
    request,
    apiURL,
  }) => {
    const lesson = await freshLesson(browser, baseURL!, request, apiURL);
    const { studentId } = await submittedStudent(browser, lesson, {
      passed: [passing],
    });
    await openList(page, baseURL!, lesson);

    await detailsButton(page, studentId).click();

    await page.waitForURL(
      (url) => url.pathname === solutionPath(lesson, studentId),
    );
  });

  test("opens the solution of the student with a click on the row", async ({
    browser,
    baseURL,
    page,
    request,
    apiURL,
  }) => {
    const lesson = await freshLesson(browser, baseURL!, request, apiURL);
    const { studentId, nickname } = await submittedStudent(browser, lesson, {
      failed: [failing],
    });
    await openList(page, baseURL!, lesson);

    await nameCell(rowOf(page, nickname)).click();

    await page.waitForURL(
      (url) => url.pathname === solutionPath(lesson, studentId),
    );
  });

  test("pages ten students at a time", async ({
    browser,
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const lesson = await freshLesson(browser, baseURL!, request, apiURL);
    for (let count = 0; count < 11; count++) {
      await submitThroughApi(request, apiURL, lesson, { passed: true });
    }

    await openList(page, baseURL!, lesson);

    await expect(bodyRows(page)).toHaveCount(10);
    const pager = page.getByRole("navigation", { name: "pagination" });
    await expect(pager).toBeVisible();
    await pagerButton(page, "Next").click();
    await expect(bodyRows(page)).toHaveCount(1);
    await pagerButton(page, "Previous").click();
    await expect(bodyRows(page)).toHaveCount(10);
  });

  test("shows a student who submits after the page was opened once the window gets the focus again", async ({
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
    await openList(page, baseURL!, lesson);
    await expect(rowOf(page, first.nickname)).toBeVisible();
    const second = await joinAsStudent(browser, lesson, { stub: true });
    const secondNickname = await nicknameOf(second);
    await expect(rowOf(page, secondNickname)).toHaveCount(0);

    await submitStub(second, lesson, { failed: [failing] });

    await refocusUntilVisible(page, rowOf(page, secondNickname));
    await expect(progressCell(rowOf(page, secondNickname))).toHaveText(
      "Incomplete",
    );
    await expect(progressCell(rowOf(page, first.nickname))).toHaveText(
      "Complete",
    );
  });

  test("changes the status of a row once the window gets the focus again after a new solution", async ({
    browser,
    baseURL,
    page,
    request,
    apiURL,
  }) => {
    const lesson = await freshLesson(browser, baseURL!, request, apiURL);
    const student = await joinAsStudent(browser, lesson, { stub: true });
    const nickname = await nicknameOf(student);
    await submitStub(student, lesson, { failed: [failing] });
    await openList(page, baseURL!, lesson);
    await expect(progressCell(rowOf(page, nickname))).toHaveText("Incomplete");

    await readyForNextSubmit(student);
    await submitStub(student, lesson, { passed: [passing] });

    await refocusUntilVisible(
      page,
      progressCell(rowOf(page, nickname)).getByText("Complete"),
    );
    await expect(rowOf(page, nickname)).toHaveCount(1);
  });

  test("lists a student of the class with the name and as not started when the lesson is not anonymous", async ({
    browser,
    baseURL,
    page,
    workerConfig,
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
    const studentId = freshStudentId();
    const db = await openDatabase(workerConfig);
    try {
      const key = await adminKey(db);
      await insertStudent(db, lesson.classId, {
        studentId,
        keyPairId: key.id,
        pseudonym: await key.encrypt("Ada Lovelace"),
      });
    } finally {
      await db.end();
    }

    await openList(page, baseURL!, lesson);

    const row = rowOfId(page, studentId);
    await expect(row).toBeVisible();
    await expect(progressCell(row)).toHaveText("Not Started");
    await expect(page.getByText("Ada Lovelace")).toHaveCount(0);
    await toggleAnonymization(page);
    await expect(anonymizeSwitch(page)).not.toBeChecked();
    await expect(nameCell(row)).toHaveText("Ada Lovelace");
    await expect(page.getByText(emptyText)).toHaveCount(0);
  });

  test("lists a participant who is not in the class as an anonymous student when the lesson is not anonymous", async ({
    browser,
    baseURL,
    page,
    request,
    apiURL,
  }) => {
    const lesson = await freshLesson(browser, baseURL!, request, apiURL);
    const { studentId, nickname } = await submittedStudent(browser, lesson, {
      passed: [passing],
    });
    // the lesson is anonymous: let the page see it as one which is not
    await page.route(
      (url) => url.pathname === paths(lesson).session,
      async (route) => {
        if (route.request().method() !== "GET") {
          return route.fallback();
        }
        const response = await route.fetch();
        const body = await response.json();
        await route.fulfill({
          response,
          json: { ...body, isAnonymous: false },
        });
      },
    );

    await openList(page, baseURL!, lesson);

    await expect(anonymizeSwitch(page)).toBeAttached();
    const row = rowOfId(page, studentId);
    await expect(nameCell(row)).toHaveText(nickname);
    await expect(progressCell(row)).toHaveText("Complete");
    await toggleAnonymization(page);
    await expect(nameCell(row)).toHaveText(`${nickname} ${cannotDecryptText}`);
  });

  test("does not list the students of the class in an anonymous lesson", async ({
    browser,
    baseURL,
    page,
    workerConfig,
    request,
    apiURL,
  }) => {
    const lesson = await freshLesson(browser, baseURL!, request, apiURL);
    const rosterId = freshStudentId();
    const db = await openDatabase(workerConfig);
    try {
      await insertStudent(db, lesson.classId, { studentId: rosterId });
    } finally {
      await db.end();
    }
    const { studentId } = await submittedStudent(browser, lesson, {
      passed: [passing],
    });

    await openList(page, baseURL!, lesson);

    await expect(rowOfId(page, studentId)).toBeVisible();
    await expect(bodyRows(page)).toHaveCount(1);
    await expect(detailsButton(page, rosterId)).toHaveCount(0);
    await expect(progressList(page).getByText("Not Started")).toHaveCount(0);
  });
});
