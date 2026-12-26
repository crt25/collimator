import { test } from "../../helpers";
import { failRequests } from "../task/solve-submit-helpers";
import {
  analysesPathOf,
  answerWithAnalyses,
  clickWhileResultShows,
  closeStudents,
  countRequestsTo,
  expect,
  expectStarred,
  expectUnstarred,
  freshLesson,
  holdRequests,
  openAnalysed,
  openList,
  readAnalyses,
  realStudent,
  referencePath,
  resultIcon,
  rowOf,
  star,
  starButton,
  toasts,
  versions,
  waitForAnalysis,
} from "./starred-solutions-helpers";
import { getSolutionsControllerFindAllStudentSolutionsV0Url } from "@/api/collimator/generated/endpoints/solutions/solutions";

test.describe("/class/{id}/session/{id}/task/{id}/student: starring the current version", () => {
  test.afterEach(async () => {
    await closeStudents();
  });

  test("shows a spinner while the request is open, ignores clicks, and shows the success for a moment", async ({
    browser,
    baseURL,
    request,
    apiURL,
    page,
  }) => {
    const lesson = await freshLesson(browser, baseURL!, request, apiURL);
    const student = await realStudent(browser, lesson, await versions.first());
    await openAnalysed(page, baseURL!, lesson, student);
    const button = starButton(rowOf(page, student.nickname));
    const patches = countRequestsTo(
      page,
      "PATCH",
      referencePath(lesson, student.studentId),
    );
    const gate = await holdRequests(
      page,
      "PATCH",
      referencePath(lesson, student.studentId),
    );

    await button.click();

    await expect(button.getByTestId("loading-spinner")).toBeAttached();
    await expect(button).toBeDisabled();
    await button.dispatchEvent("click");
    const clickedOnResult = clickWhileResultShows(button);
    gate.release();

    await expect(resultIcon(button)).toHaveAttribute(
      "data-testid",
      "success-icon",
    );
    await clickedOnResult;
    await expect(resultIcon(button)).toHaveCount(0);
    expect(gate.seen.count).toBe(1);
    expect(patches.count).toBe(1);
    expect(patches.bodies).toEqual([
      { isReference: true, solutionHashes: [student.hash] },
    ]);
    await expectStarred(page, button);
  });

  for (const status of [500, 403]) {
    test(`shows only the failure icon and stores nothing when the request is refused with ${status}`, async ({
      browser,
      baseURL,
      request,
      apiURL,
      page,
    }) => {
      const lesson = await freshLesson(browser, baseURL!, request, apiURL);
      const student = await realStudent(
        browser,
        lesson,
        await versions.first(),
      );
      await openAnalysed(page, baseURL!, lesson, student);
      const button = starButton(rowOf(page, student.nickname));
      await failRequests(
        page,
        referencePath(lesson, student.studentId),
        status,
      );

      await button.click();

      await expect(resultIcon(button)).toHaveAttribute(
        "data-testid",
        "failure-icon",
      );
      await expect(toasts(page)).toHaveCount(0);
      await expectUnstarred(page, button);
      await expect(resultIcon(button)).toHaveCount(0);
      expect(
        (await readAnalyses(page, lesson)).map((a) => a.isReferenceSolution),
      ).toEqual([false]);
      await expectUnstarred(page, button);
    });
  }

  test("stars only the student of the row", async ({
    browser,
    baseURL,
    request,
    apiURL,
    page,
  }) => {
    const lesson = await freshLesson(browser, baseURL!, request, apiURL);
    const first = await realStudent(browser, lesson, await versions.first());
    const second = await realStudent(browser, lesson, await versions.second());
    await openList(page, baseURL!, lesson);
    await waitForAnalysis(page, lesson, first.studentId, first.hash);
    await waitForAnalysis(page, lesson, second.studentId, second.hash);
    await page.reload();
    const firstButton = starButton(rowOf(page, first.nickname));
    const secondButton = starButton(rowOf(page, second.nickname));
    const patches = countRequestsTo(
      page,
      "PATCH",
      referencePath(lesson, first.studentId),
    );
    const others = countRequestsTo(
      page,
      "PATCH",
      referencePath(lesson, second.studentId),
    );

    await firstButton.click();

    await expect(resultIcon(firstButton)).toHaveAttribute(
      "data-testid",
      "success-icon",
    );
    await expectStarred(page, firstButton);
    await expectUnstarred(page, secondButton);
    expect(patches.bodies).toEqual([
      { isReference: true, solutionHashes: [first.hash] },
    ]);
    expect(others.count).toBe(0);
    const stored = await readAnalyses(page, lesson);
    expect(
      stored.map((a) => [a.studentId, a.solutionHash, a.isReferenceSolution]),
    ).toEqual(
      expect.arrayContaining([
        [first.studentId, first.hash, true],
        [second.studentId, second.hash, false],
      ]),
    );
    expect(stored).toHaveLength(2);
  });

  test("shows the star from the cache while the list is still being fetched again", async ({
    browser,
    baseURL,
    request,
    apiURL,
    page,
  }) => {
    const lesson = await freshLesson(browser, baseURL!, request, apiURL);
    const student = await realStudent(browser, lesson, await versions.first());
    await openAnalysed(page, baseURL!, lesson, student);
    const button = starButton(rowOf(page, student.nickname));
    await expectUnstarred(page, button);
    // from now on the answer of the list is held: the first held request is
    // the one made after the patch
    const gate = await holdRequests(page, "GET", analysesPathOf(lesson));
    const answered = page.waitForResponse(
      (response) =>
        response.request().method() === "PATCH" &&
        new URL(response.url()).pathname ===
          referencePath(lesson, student.studentId),
    );

    await button.click();

    expect((await answered).status()).toBe(204);
    await expect.poll(() => gate.seen.count).toBeGreaterThan(0);
    await expectStarred(page, button);
    gate.release();
    await expect
      .poll(
        async () => (await readAnalyses(page, lesson))[0].isReferenceSolution,
      )
      .toBe(true);
    await expectStarred(page, button);
  });

  test("asks for the analyses and the solutions of the task again after the patch", async ({
    browser,
    baseURL,
    request,
    apiURL,
    page,
  }) => {
    const lesson = await freshLesson(browser, baseURL!, request, apiURL);
    const student = await realStudent(browser, lesson, await versions.first());
    await openAnalysed(page, baseURL!, lesson, student);
    const button = starButton(rowOf(page, student.nickname));
    // the button shows once the page has both lists
    await expect(button).toBeVisible();
    const analyses = countRequestsTo(page, "GET", analysesPathOf(lesson));
    const solutions = countRequestsTo(
      page,
      "GET",
      getSolutionsControllerFindAllStudentSolutionsV0Url(
        lesson.classId,
        lesson.sessionId,
        lesson.taskIds[0],
      ),
    );
    const before = { analyses: analyses.count, solutions: solutions.count };

    await button.click();

    await expect(resultIcon(button)).toHaveAttribute(
      "data-testid",
      "success-icon",
    );
    await expect
      .poll(() => analyses.count - before.analyses)
      .toBeGreaterThanOrEqual(1);
    await expect
      .poll(() => solutions.count - before.solutions)
      .toBeGreaterThanOrEqual(1);
    expect(analyses.count - before.analyses).toBe(1);
    expect(solutions.count - before.solutions).toBe(1);
  });
});

test.describe("/class/{id}/session/{id}/task/{id}/student: the star over time", () => {
  test.afterEach(async () => {
    await closeStudents();
  });

  test("offers the star only once the latest solution is analysed", async ({
    browser,
    baseURL,
    request,
    apiURL,
    page,
  }) => {
    const lesson = await freshLesson(browser, baseURL!, request, apiURL);
    const student = await realStudent(browser, lesson, await versions.first());
    await openList(page, baseURL!, lesson);
    await waitForAnalysis(page, lesson, student.studentId, student.hash);
    // the page is told that no solution has been analysed yet
    const letThrough = await answerWithAnalyses(page, lesson, {
      studentAnalyses: [],
      referenceAnalyses: [],
    });
    await page.reload();

    const row = rowOf(page, student.nickname);
    await expect(row).toBeVisible();
    await expect(starButton(row)).toHaveCount(0);

    await letThrough();
    await expect(async () => {
      await page.evaluate(() => window.dispatchEvent(new Event("focus")));
      await expect(starButton(row)).toHaveCount(1, { timeout: 1500 });
    }).toPass({ intervals: [500, 1000], timeout: 25_000 });
    await expectUnstarred(page, starButton(row));
  });

  test("shows a star set elsewhere once the list is refreshed", async ({
    browser,
    baseURL,
    request,
    apiURL,
    page,
  }) => {
    const lesson = await freshLesson(browser, baseURL!, request, apiURL);
    const student = await realStudent(browser, lesson, await versions.first());
    await openAnalysed(page, baseURL!, lesson, student);
    const button = starButton(rowOf(page, student.nickname));
    await expectUnstarred(page, button);

    await star(request, apiURL, lesson, student.studentId, [student.hash]);

    await expect(async () => {
      await page.evaluate(() => window.dispatchEvent(new Event("focus")));
      await expectStarred(page, button);
    }).toPass({ intervals: [500, 1000], timeout: 25_000 });
    await expect(resultIcon(button)).toHaveCount(0);
  });

  test("keeps the star after the page is loaded again", async ({
    browser,
    baseURL,
    request,
    apiURL,
    page,
  }) => {
    const lesson = await freshLesson(browser, baseURL!, request, apiURL);
    const student = await realStudent(browser, lesson, await versions.first());
    await openAnalysed(page, baseURL!, lesson, student);
    const button = starButton(rowOf(page, student.nickname));
    await button.click();
    await expect(resultIcon(button)).toHaveAttribute(
      "data-testid",
      "success-icon",
    );
    await expect
      .poll(
        async () => (await readAnalyses(page, lesson))[0].isReferenceSolution,
      )
      .toBe(true);

    await page.reload();

    await expectStarred(page, starButton(rowOf(page, student.nickname)));
  });
});
