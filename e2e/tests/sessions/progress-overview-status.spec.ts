import { Page } from "@playwright/test";
import { test } from "../../helpers";
import { useAdminUser } from "../../authentication-helpers";
import {
  analysisDto,
  bodyRows,
  cellOf,
  closeStudents,
  colorOf,
  colors,
  expect,
  expectStatus,
  freshId,
  freshLesson,
  failing,
  getSharedLesson,
  linkOf,
  mockWork,
  nicknameFor,
  openedStudent,
  openProgress,
  passing,
  rowNamed,
  solutionDto,
  submittedStudent,
  waitForActivity,
  type MockedWork,
} from "./progress-overview-helpers";
import type { Lesson } from "../task/solve-submit-helpers";

const secondPassing = {
  identifier: "id-pass-2",
  name: "passes too",
  contextName: "one",
};

type Work = Parameters<typeof mockWork>[2];

/** Answers the work of the lesson and opens the page: the first row is the one. */
const showWork = async (
  page: Page,
  baseURL: string,
  lesson: Lesson,
  work: Work,
): Promise<MockedWork> => {
  const mocked = await mockWork(page, lesson, work);
  await openProgress(page, baseURL, lesson);
  await expect(bodyRows(page).first()).toBeVisible();

  return mocked;
};

test.describe("/class/{id}/session/{id}/progress: the status of a task, from the real backend", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test.afterEach(async () => {
    await closeStudents();
  });

  test("shows a task whose submitted tests all passed as complete, with a link", async ({
    browser,
    baseURL,
    page,
    request,
    apiURL,
  }) => {
    const lesson = await freshLesson(browser, baseURL!, request, apiURL);
    const student = await submittedStudent(browser, lesson, {
      passed: [passing, secondPassing],
    });

    await openProgress(page, baseURL!, lesson);

    await expectStatus(cellOf(rowNamed(page, student.nickname), 1), "Complete");
  });

  test("shows a task with a failing test among passed ones as incomplete, with a link", async ({
    browser,
    baseURL,
    page,
    request,
    apiURL,
  }) => {
    const lesson = await freshLesson(browser, baseURL!, request, apiURL);
    const student = await submittedStudent(browser, lesson, {
      passed: [passing],
      failed: [failing],
    });

    await openProgress(page, baseURL!, lesson);

    await expectStatus(
      cellOf(rowNamed(page, student.nickname), 1),
      "Incomplete",
    );
  });

  test("shows a task the student never touched as not started, without a link, next to a task which was submitted", async ({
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

    await openProgress(page, baseURL!, lesson);

    const row = rowNamed(page, student.nickname);
    await expectStatus(cellOf(row, 1), "Complete");
    await expectStatus(cellOf(row, 2), "Not Started");
  });

  test("shows the task a student only opened as incomplete, with a link, never as not started (known quirk?)", async ({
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

    const row = rowNamed(page, student.nickname);
    await expectStatus(cellOf(row, 1), "Incomplete");
    await expectStatus(cellOf(row, 2), "Not Started");
  });

  test("links a started cell to the solution page of that student and task", async ({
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
    await openProgress(page, baseURL!, lesson);
    const link = linkOf(cellOf(rowNamed(page, student.nickname), 1));
    const target = `/class/${lesson.classId}/session/${lesson.sessionId}/task/${lesson.taskIds[0]}/student/${student.studentId}`;

    await expect(link).toHaveAttribute("href", target);

    await link.click();

    await expect(page).toHaveURL(new RegExp(`${target}$`));
  });

  test("shows the three statuses of one student with three different colours", async ({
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
    const opening = await openedStudent(browser, lesson);
    await waitForActivity(request, apiURL, lesson, opening.studentId);

    await openProgress(page, baseURL!, lesson);

    const done = cellOf(rowNamed(page, student.nickname), 1);
    const started = cellOf(rowNamed(page, opening.nickname), 1);
    const untouched = cellOf(rowNamed(page, student.nickname), 2);
    await expectStatus(done, "Complete");
    await expectStatus(started, "Incomplete");
    await expectStatus(untouched, "Not Started");
    expect(
      new Set([
        await colorOf(done),
        await colorOf(started),
        await colorOf(untouched),
      ]).size,
    ).toBe(3);
    // not started is blue, not grey
    expect(await colorOf(untouched)).toBe(colors.notStarted);
  });
});

test.describe("/class/{id}/session/{id}/progress: the status of a task, from answers", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("shows a task without a solution or an analysis of the student as not started, next to a task which has one", async ({
    page,
    baseURL,
    request,
    apiURL,
  }, testInfo) => {
    const lesson = await getSharedLesson(request, apiURL, testInfo, {
      isAnonymous: true,
    });
    const studentId = freshId();

    await showWork(page, baseURL!, lesson, {
      solutions: [
        solutionDto({
          lesson,
          studentId,
          tests: [true],
          taskId: lesson.taskIds[0],
        }),
      ],
    });

    const row = bodyRows(page).first();
    await expectStatus(cellOf(row, 1), "Complete");
    await expectStatus(cellOf(row, 2), "Not Started");
  });

  test("shows a solution without tests and no analysis as incomplete", async ({
    page,
    baseURL,
    request,
    apiURL,
  }, testInfo) => {
    const lesson = await getSharedLesson(request, apiURL, testInfo, {
      isAnonymous: true,
    });
    const studentId = freshId();

    await showWork(page, baseURL!, lesson, {
      solutions: [solutionDto({ lesson, studentId, tests: [] })],
    });

    await expectStatus(cellOf(bodyRows(page).first(), 1), "Incomplete");
  });

  test("falls back to the analysis when the solution has no tests: all passed is complete", async ({
    page,
    baseURL,
    request,
    apiURL,
  }, testInfo) => {
    const lesson = await getSharedLesson(request, apiURL, testInfo, {
      isAnonymous: true,
    });
    const studentId = freshId();

    await showWork(page, baseURL!, lesson, {
      solutions: [solutionDto({ lesson, studentId, tests: [] })],
      analyses: [analysisDto({ lesson, studentId, tests: [true] })],
    });

    await expectStatus(cellOf(bodyRows(page).first(), 1), "Complete");
  });

  test("falls back to the analysis when the solution has no tests: a failing test is incomplete", async ({
    page,
    baseURL,
    request,
    apiURL,
  }, testInfo) => {
    const lesson = await getSharedLesson(request, apiURL, testInfo, {
      isAnonymous: true,
    });
    const studentId = freshId();

    await showWork(page, baseURL!, lesson, {
      solutions: [solutionDto({ lesson, studentId, tests: [] })],
      analyses: [analysisDto({ lesson, studentId, tests: [true, false] })],
    });

    await expectStatus(cellOf(bodyRows(page).first(), 1), "Incomplete");
  });

  test("shows activity without a solution, with passed tests, as complete, with a link", async ({
    page,
    baseURL,
    request,
    apiURL,
  }, testInfo) => {
    const lesson = await getSharedLesson(request, apiURL, testInfo, {
      isAnonymous: true,
    });
    const studentId = freshId();

    await showWork(page, baseURL!, lesson, {
      analyses: [analysisDto({ lesson, studentId, tests: [true] })],
    });

    await expectStatus(cellOf(bodyRows(page).first(), 1), "Complete");
  });

  test("shows activity without a solution, with a failed test, as incomplete", async ({
    page,
    baseURL,
    request,
    apiURL,
  }, testInfo) => {
    const lesson = await getSharedLesson(request, apiURL, testInfo, {
      isAnonymous: true,
    });
    const studentId = freshId();

    await showWork(page, baseURL!, lesson, {
      analyses: [analysisDto({ lesson, studentId, tests: [false, true] })],
    });

    await expectStatus(cellOf(bodyRows(page).first(), 1), "Incomplete");
  });

  test("prefers the tests of the solution to those of the analysis: passed solution, failing analysis is complete", async ({
    page,
    baseURL,
    request,
    apiURL,
  }, testInfo) => {
    const lesson = await getSharedLesson(request, apiURL, testInfo, {
      isAnonymous: true,
    });
    const studentId = freshId();

    await showWork(page, baseURL!, lesson, {
      solutions: [solutionDto({ lesson, studentId, tests: [true] })],
      analyses: [analysisDto({ lesson, studentId, tests: [false] })],
    });

    await expectStatus(cellOf(bodyRows(page).first(), 1), "Complete");
  });

  test("keeps a failing solution incomplete although the analysis of the student's current work passes (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }, testInfo) => {
    const lesson = await getSharedLesson(request, apiURL, testInfo, {
      isAnonymous: true,
    });
    const studentId = freshId();

    await showWork(page, baseURL!, lesson, {
      solutions: [solutionDto({ lesson, studentId, tests: [false] })],
      analyses: [analysisDto({ lesson, studentId, tests: [true] })],
    });

    await expectStatus(cellOf(bodyRows(page).first(), 1), "Incomplete");
  });

  test("decides by the latest solution: an older passed and a newer failed one is incomplete (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }, testInfo) => {
    const lesson = await getSharedLesson(request, apiURL, testInfo, {
      isAnonymous: true,
    });
    const studentId = freshId();

    await showWork(page, baseURL!, lesson, {
      solutions: [
        solutionDto({ lesson, studentId, tests: [true], at: 1 }),
        solutionDto({ lesson, studentId, tests: [false], at: 2 }),
      ],
    });

    await expectStatus(cellOf(bodyRows(page).first(), 1), "Incomplete");
  });

  test("decides by the latest solution: an older failed and a newer passed one is complete", async ({
    page,
    baseURL,
    request,
    apiURL,
  }, testInfo) => {
    const lesson = await getSharedLesson(request, apiURL, testInfo, {
      isAnonymous: true,
    });
    const studentId = freshId();

    await showWork(page, baseURL!, lesson, {
      solutions: [
        solutionDto({ lesson, studentId, tests: [false], at: 1 }),
        solutionDto({ lesson, studentId, tests: [true], at: 2 }),
      ],
    });

    await expectStatus(cellOf(bodyRows(page).first(), 1), "Complete");
  });

  test("takes the latest by the time of the solution, not by its position in the list or by its id", async ({
    page,
    baseURL,
    request,
    apiURL,
  }, testInfo) => {
    const lesson = await getSharedLesson(request, apiURL, testInfo, {
      isAnonymous: true,
    });
    const first = freshId();
    const second = freshId();

    // the newer solution has the lower id and comes first in the list
    await showWork(page, baseURL!, lesson, {
      solutions: [
        solutionDto({
          lesson,
          studentId: first,
          id: 100,
          tests: [false],
          at: 20,
        }),
        solutionDto({
          lesson,
          studentId: first,
          id: 900,
          tests: [true],
          at: 10,
        }),
        solutionDto({
          lesson,
          studentId: second,
          id: 101,
          tests: [true],
          at: 20,
        }),
        solutionDto({
          lesson,
          studentId: second,
          id: 901,
          tests: [false],
          at: 10,
        }),
      ],
    });

    await expectStatus(
      cellOf(rowNamed(page, nicknameFor(first)), 1),
      "Incomplete",
    );
    await expectStatus(
      cellOf(rowNamed(page, nicknameFor(second)), 1),
      "Complete",
    );
  });

  test("lets the higher id decide when two solutions have the same time, in either order of the list", async ({
    page,
    baseURL,
    request,
    apiURL,
  }, testInfo) => {
    const lesson = await getSharedLesson(request, apiURL, testInfo, {
      isAnonymous: true,
    });
    const students = [freshId(), freshId(), freshId(), freshId()];

    await showWork(page, baseURL!, lesson, {
      solutions: [
        // the higher id fails: listed last, then first
        solutionDto({
          lesson,
          studentId: students[0],
          id: 500,
          tests: [true],
          at: 5,
        }),
        solutionDto({
          lesson,
          studentId: students[0],
          id: 600,
          tests: [false],
          at: 5,
        }),
        solutionDto({
          lesson,
          studentId: students[1],
          id: 650,
          tests: [false],
          at: 5,
        }),
        solutionDto({
          lesson,
          studentId: students[1],
          id: 550,
          tests: [true],
          at: 5,
        }),
        // the higher id passes: listed last, then first
        solutionDto({
          lesson,
          studentId: students[2],
          id: 510,
          tests: [false],
          at: 5,
        }),
        solutionDto({
          lesson,
          studentId: students[2],
          id: 610,
          tests: [true],
          at: 5,
        }),
        solutionDto({
          lesson,
          studentId: students[3],
          id: 660,
          tests: [true],
          at: 5,
        }),
        solutionDto({
          lesson,
          studentId: students[3],
          id: 560,
          tests: [false],
          at: 5,
        }),
      ],
    });

    for (const [index, expected] of (
      ["Incomplete", "Incomplete", "Complete", "Complete"] as const
    ).entries()) {
      await expectStatus(
        cellOf(rowNamed(page, nicknameFor(students[index])), 1),
        expected,
      );
    }
  });

  test("ignores an analysis which is not the latest: the task is not started and has no link", async ({
    page,
    baseURL,
    request,
    apiURL,
  }, testInfo) => {
    const lesson = await getSharedLesson(request, apiURL, testInfo, {
      isAnonymous: true,
    });
    const studentId = freshId();

    await showWork(page, baseURL!, lesson, {
      analyses: [
        analysisDto({ lesson, studentId, tests: [true], isLatest: false }),
      ],
    });

    await expectStatus(cellOf(bodyRows(page).first(), 1), "Not Started");
  });

  test("shows each student only their own work in the same task", async ({
    page,
    baseURL,
    request,
    apiURL,
  }, testInfo) => {
    const lesson = await getSharedLesson(request, apiURL, testInfo, {
      isAnonymous: true,
    });
    const done = freshId();
    const stuck = freshId();
    const watching = freshId();

    await showWork(page, baseURL!, lesson, {
      solutions: [
        solutionDto({ lesson, studentId: done, tests: [true] }),
        solutionDto({ lesson, studentId: stuck, tests: [false] }),
      ],
      analyses: [
        analysisDto({ lesson, studentId: watching, tests: [true] }),
        analysisDto({ lesson, studentId: stuck, tests: [true] }),
      ],
    });

    await expect(bodyRows(page)).toHaveCount(3);
    await expectStatus(
      cellOf(rowNamed(page, nicknameFor(done)), 1),
      "Complete",
    );
    await expectStatus(
      cellOf(rowNamed(page, nicknameFor(stuck)), 1),
      "Incomplete",
    );
    await expectStatus(
      cellOf(rowNamed(page, nicknameFor(watching)), 1),
      "Complete",
    );
  });

  test("does not let a solution of one task fill the cell of another task", async ({
    page,
    baseURL,
    request,
    apiURL,
  }, testInfo) => {
    const lesson = await getSharedLesson(request, apiURL, testInfo, {
      isAnonymous: true,
    });
    const studentId = freshId();

    await showWork(page, baseURL!, lesson, {
      solutions: [
        solutionDto({
          lesson,
          studentId,
          tests: [true],
          taskId: lesson.taskIds[1],
        }),
      ],
    });

    const row = bodyRows(page).first();
    await expectStatus(cellOf(row, 1), "Not Started");
    await expectStatus(cellOf(row, 2), "Complete");
  });

  test("shows the colour of each status in its own cell", async ({
    page,
    baseURL,
    request,
    apiURL,
  }, testInfo) => {
    const lesson = await getSharedLesson(request, apiURL, testInfo, {
      isAnonymous: true,
      taskCount: 3,
    });
    const studentId = freshId();

    await showWork(page, baseURL!, lesson, {
      solutions: [
        solutionDto({
          lesson,
          studentId,
          taskId: lesson.taskIds[0],
          tests: [true],
        }),
        solutionDto({
          lesson,
          studentId,
          taskId: lesson.taskIds[1],
          tests: [false],
        }),
      ],
    });

    const row = bodyRows(page).first();
    await expectStatus(cellOf(row, 1), "Complete");
    await expectStatus(cellOf(row, 2), "Incomplete");
    await expectStatus(cellOf(row, 3), "Not Started");
  });

  test("keeps the status of a task when another student has an analysis for it", async ({
    page,
    baseURL,
    request,
    apiURL,
  }, testInfo) => {
    const lesson = await getSharedLesson(request, apiURL, testInfo, {
      isAnonymous: true,
    });
    const own = freshId();
    const other = freshId();

    await showWork(page, baseURL!, lesson, {
      solutions: [solutionDto({ lesson, studentId: own, tests: [] })],
      analyses: [analysisDto({ lesson, studentId: other, tests: [true] })],
    });

    // the analysis of the other student must not complete the task of this one
    await expectStatus(
      cellOf(rowNamed(page, nicknameFor(own)), 1),
      "Incomplete",
    );
    await expectStatus(
      cellOf(rowNamed(page, nicknameFor(other)), 1),
      "Complete",
    );
  });
});
