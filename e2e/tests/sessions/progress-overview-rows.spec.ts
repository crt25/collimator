import { test } from "../../helpers";
import { useAdminUser } from "../../authentication-helpers";
import { goToTask } from "../task/submission-list-helpers";
import { adminKey } from "../classes/class-students-helpers";
import {
  addRoster,
  analysisDto,
  bodyRows,
  cellOf,
  closeStudents,
  expect,
  expectStatus,
  freshId,
  freshLesson,
  failing,
  insertStudent,
  makeLesson,
  mockWork,
  namesOnPage,
  nicknameFor,
  openDatabase,
  openProgress,
  openProgressWithClassOrder,
  pagerButton,
  passing,
  progressList,
  referenceDto,
  rowNamed,
  solutionDto,
  submitStub,
  submittedStudent,
  linkOf,
} from "./progress-overview-helpers";

test.describe("/class/{id}/session/{id}/progress: the rows", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test.afterEach(async () => {
    await closeStudents();
  });

  test("lists the whole class in a lesson which is not anonymous, in the order of the class, all not started and without links", async ({
    page,
    baseURL,
    request,
    apiURL,
    workerConfig,
  }) => {
    const lesson = await makeLesson(request, apiURL, { isAnonymous: false });
    const ids = await addRoster(workerConfig, lesson.classId, 3);

    const order = await openProgressWithClassOrder(page, baseURL!, lesson, ids);

    await expect(namesOnPage(page)).toHaveText(
      order.map((id) => nicknameFor(id)),
    );
    for (let index = 0; index < ids.length; index++) {
      const row = bodyRows(page).nth(index);
      for (const task of [1, 2]) {
        await expectStatus(cellOf(row, task), "Not Started");
      }
    }
  });

  test("lists a student with work who is not in the class after the class, in a lesson which is not anonymous", async ({
    page,
    baseURL,
    request,
    apiURL,
    workerConfig,
  }) => {
    const lesson = await makeLesson(request, apiURL, { isAnonymous: false });
    const ids = await addRoster(workerConfig, lesson.classId, 2);
    const stranger = freshId();
    await mockWork(page, lesson, {
      solutions: [solutionDto({ lesson, studentId: stranger, tests: [true] })],
      analyses: [analysisDto({ lesson, studentId: stranger, tests: [true] })],
    });

    const order = await openProgressWithClassOrder(page, baseURL!, lesson, ids);

    await expect(namesOnPage(page)).toHaveText(
      [...order, stranger].map((id) => nicknameFor(id)),
    );
    await expectStatus(cellOf(bodyRows(page).nth(2), 1), "Complete");
    await expectStatus(cellOf(bodyRows(page).nth(0), 1), "Not Started");
  });

  test("shows the class student who has work once, in the place of the class", async ({
    page,
    baseURL,
    request,
    apiURL,
    workerConfig,
  }) => {
    const lesson = await makeLesson(request, apiURL, { isAnonymous: false });
    const ids = await addRoster(workerConfig, lesson.classId, 3);
    await mockWork(page, lesson, {
      solutions: [solutionDto({ lesson, studentId: ids[1], tests: [false] })],
      analyses: [analysisDto({ lesson, studentId: ids[1], tests: [false] })],
    });

    const order = await openProgressWithClassOrder(page, baseURL!, lesson, ids);

    await expect(namesOnPage(page)).toHaveText(
      order.map((id) => nicknameFor(id)),
    );
    const place = order.indexOf(ids[1]);
    for (let index = 0; index < order.length; index++) {
      await expectStatus(
        cellOf(bodyRows(page).nth(index), 1),
        index === place ? "Incomplete" : "Not Started",
      );
    }
  });

  test("ignores the class in an anonymous lesson and lists only the students with work", async ({
    page,
    baseURL,
    request,
    apiURL,
    workerConfig,
  }) => {
    const lesson = await makeLesson(request, apiURL, { isAnonymous: true });
    await addRoster(workerConfig, lesson.classId, 3);
    const active = freshId();
    await mockWork(page, lesson, {
      solutions: [solutionDto({ lesson, studentId: active, tests: [true] })],
    });

    await openProgress(page, baseURL!, lesson);

    await expect(namesOnPage(page)).toHaveText([nicknameFor(active)]);
  });

  test("shows a class student who has work in an anonymous lesson as an anonymous participant, not by the identity of the class", async ({
    page,
    baseURL,
    request,
    apiURL,
    workerConfig,
  }) => {
    const lesson = await makeLesson(request, apiURL, { isAnonymous: true });
    const known = "Ada Lovelace";
    const studentId = freshId();
    const db = await openDatabase(workerConfig);
    try {
      const key = await adminKey(db);
      await insertStudent(db, lesson.classId, {
        studentId,
        keyPairId: key.id,
        pseudonym: await key.encrypt(known),
      });
    } finally {
      await db.end();
    }
    await mockWork(page, lesson, {
      solutions: [solutionDto({ lesson, studentId, tests: [true] })],
    });

    // the names are shown, so a student taken from the class would show the name
    await page.addInitScript(() =>
      localStorage.setItem(
        "anonymization",
        JSON.stringify({ showActualName: true }),
      ),
    );

    await openProgress(page, baseURL!, lesson);

    await expect(bodyRows(page)).toHaveCount(1);
    await expect(namesOnPage(page)).toHaveText(
      `${nicknameFor(studentId)} Unable to decrypt identity`,
    );
    await expect(page.getByText(known)).toHaveCount(0);
  });

  test("shows a student who worked in several tasks in one row", async ({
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
    await goToTask(student.page, baseURL!, lesson, lesson.taskIds[1]);
    await submitStub(student.page, lesson, {
      failed: [failing],
      taskId: lesson.taskIds[1],
    });

    await openProgress(page, baseURL!, lesson);

    await expect(bodyRows(page)).toHaveCount(1);
    const row = rowNamed(page, student.nickname);
    await expectStatus(cellOf(row, 1), "Complete");
    await expectStatus(cellOf(row, 2), "Incomplete");
  });

  test("lists one row per student of an anonymous lesson, in the order in which the backend lists their solutions", async ({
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
    const third = await submittedStudent(browser, lesson, {
      passed: [passing],
    });

    await openProgress(page, baseURL!, lesson);

    await expect(bodyRows(page)).toHaveCount(3);
    // the order is the one of the backend: the first to submit comes first
    await expect(namesOnPage(page)).toHaveText([
      first.nickname,
      second.nickname,
      third.nickname,
    ]);
  });

  test("shows ten rows and a pager for eleven students, the eleventh on the second page", async ({
    page,
    baseURL,
    request,
    apiURL,
    workerConfig,
  }) => {
    const lesson = await makeLesson(request, apiURL, { isAnonymous: false });
    const ids = await addRoster(workerConfig, lesson.classId, 11);

    const order = await openProgressWithClassOrder(page, baseURL!, lesson, ids);

    await expect(namesOnPage(page)).toHaveText(
      order.slice(0, 10).map((id) => nicknameFor(id)),
    );
    await expect(pagerButton(page, "Previous")).toBeDisabled();

    await pagerButton(page, "Next").click();

    await expect(namesOnPage(page)).toHaveText([nicknameFor(order[10])]);
    await expect(pagerButton(page, "Next")).toBeDisabled();

    await pagerButton(page, "Previous").click();

    await expect(namesOnPage(page)).toHaveText(
      order.slice(0, 10).map((id) => nicknameFor(id)),
    );
  });

  test("shows no pager for ten students", async ({
    page,
    baseURL,
    request,
    apiURL,
    workerConfig,
  }) => {
    const lesson = await makeLesson(request, apiURL, { isAnonymous: false });
    await addRoster(workerConfig, lesson.classId, 10);

    await openProgress(page, baseURL!, lesson);

    await expect(bodyRows(page)).toHaveCount(10);
    await expect(pagerButton(page, "Next")).toHaveCount(0);
    await expect(pagerButton(page, "Previous")).toHaveCount(0);
  });

  test("never lists a reference solution as a student", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await makeLesson(request, apiURL, { isAnonymous: true });
    const studentId = freshId();
    await mockWork(page, lesson, {
      analyses: [analysisDto({ lesson, studentId, tests: [true] })],
      references: [referenceDto(lesson), referenceDto(lesson)],
    });

    await openProgress(page, baseURL!, lesson);

    await expect(namesOnPage(page)).toHaveText([nicknameFor(studentId)]);
    await expectStatus(cellOf(bodyRows(page).first(), 1), "Complete");
    await expect(linkOf(progressList(page).locator("tbody"))).toHaveCount(1);
  });
});
