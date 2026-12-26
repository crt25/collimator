import { test } from "../../helpers";
import { useAdminUser } from "../../authentication-helpers";
import { paths } from "../task/solve-submit-helpers";
import {
  analysesPath,
  cellOf,
  closeStudents,
  emptyTaskTableText,
  expect,
  expectStatus,
  freshLesson,
  holdAnswer,
  makeLesson,
  openList,
  openProgress,
  passing,
  rowNamed,
  solutionsPath,
  submittedStudent,
  watchRequests,
} from "./student-progress-data-helpers";

test.describe("/class/{id}/session/{id}/progress: the requests behind the tables", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test.afterEach(async () => {
    await closeStudents();
  });

  test("asks once for the submissions and once for the analyses of every task, and only after the lesson has answered", async ({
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
    const held = await holdAnswer(page, "GET", paths(lesson).session);
    const watched = watchRequests(page, lesson);

    await openProgress(page, baseURL!, lesson);
    await expect.poll(() => held.seen()).toBeGreaterThan(0);
    held.release();

    await expectStatus(cellOf(rowNamed(page, student.nickname), 1), "Complete");
    expect([...watched.asked()].sort()).toEqual(
      lesson.taskIds
        .flatMap((taskId) => [
          solutionsPath(lesson, taskId),
          analysesPath(lesson, taskId),
        ])
        .sort(),
    );
    const answered = watched.log.indexOf(`response ${paths(lesson).session}`);
    expect(answered).toBeGreaterThanOrEqual(0);
    expect(
      watched.log.findIndex((line) => line.startsWith("request ")),
    ).toBeGreaterThan(answered);
  });

  test("asks only for the task of the page in the table of one task", async ({
    baseURL,
    page,
    request,
    apiURL,
  }) => {
    const lesson = await makeLesson(request, apiURL, { isAnonymous: true });
    const watched = watchRequests(page, lesson);

    await openList(page, baseURL!, lesson, lesson.taskIds[1]);

    await expect(page.getByText(emptyTaskTableText)).toBeVisible();
    await expect
      .poll(() => [...watched.asked()].sort())
      .toEqual(
        [
          solutionsPath(lesson, lesson.taskIds[1]),
          analysesPath(lesson, lesson.taskIds[1]),
        ].sort(),
      );
  });
});
