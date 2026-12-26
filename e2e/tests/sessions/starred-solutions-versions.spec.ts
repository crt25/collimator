import { test } from "../../helpers";
import { failRequests } from "../task/solve-submit-helpers";
import {
  closeStudents,
  confirmationModal,
  countRequestsTo,
  expect,
  expectStarred,
  expectUnstarred,
  freshLesson,
  holdRequests,
  openList,
  previousCell,
  readAnalyses,
  realStudent,
  referencePath,
  removeButton,
  removeErrorToast,
  removeLabel,
  removeToast,
  rowOf,
  star,
  starButton,
  storedOf,
  storedSolutionCount,
  studentWithPastStar,
  submitAnother,
  toasts,
  versions,
  waitForAnalysis,
} from "./starred-solutions-helpers";

test.describe("/class/{id}/session/{id}/task/{id}/student: starred earlier versions", () => {
  test.afterEach(async () => {
    await closeStudents();
  });

  test("moves a starred version to the previous version column when a newer one is analysed", async ({
    browser,
    baseURL,
    request,
    apiURL,
    page,
  }) => {
    const lesson = await freshLesson(browser, baseURL!, request, apiURL);

    const student = await studentWithPastStar(
      browser,
      page,
      baseURL!,
      request,
      apiURL,
      lesson,
    );

    const row = rowOf(page, student.nickname);
    await expectUnstarred(page, starButton(row));
    await expect(removeButton(row)).toBeVisible();
    await expect(previousCell(row).getByRole("button")).toHaveCount(1);
    await expect(
      previousCell(row).getByRole("button", { name: removeLabel }),
    ).toHaveCount(1);
    const [first, second] = student.hashes;
    expect(await storedOf(page, lesson, student.studentId)).toEqual(
      expect.arrayContaining([
        { hash: first, isLatest: false, starred: true },
        { hash: second, isLatest: true, starred: false },
      ]),
    );
  });

  test("keeps the same file as the current version, starred, when the student submits it again", async ({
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
    await star(request, apiURL, lesson, student.studentId, [student.hash]);

    const again = await submitAnother(student, lesson, await versions.first());

    expect(again).toBe(student.hash);
    await expect
      .poll(() => storedSolutionCount(page, lesson, student.studentId))
      .toBe(2);
    await page.reload();
    const row = rowOf(page, student.nickname);
    await expectStarred(page, starButton(row));
    await expect(removeButton(row)).toHaveCount(0);
    await expect(previousCell(row).getByRole("button")).toHaveCount(0);
    expect(await storedOf(page, lesson, student.studentId)).toEqual([
      { hash: student.hash, isLatest: true, starred: true },
    ]);
  });

  test("removes every earlier star with one request", async ({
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
    await star(request, apiURL, lesson, student.studentId, [student.hash]);
    const second = await submitAnother(
      student,
      lesson,
      await versions.second(),
    );
    await waitForAnalysis(page, lesson, student.studentId, second);
    await star(request, apiURL, lesson, student.studentId, [second]);
    const third = await submitAnother(student, lesson, await versions.third());
    await waitForAnalysis(page, lesson, student.studentId, third);
    await page.reload();
    const row = rowOf(page, student.nickname);
    await expect(removeButton(row)).toBeVisible();
    const patches = countRequestsTo(
      page,
      "PATCH",
      referencePath(lesson, student.studentId),
    );

    await removeButton(row).click();
    await confirmationModal(page)
      .getByRole("button", { name: "Remove" })
      .click();

    await expect(page.getByText(removeToast)).toBeVisible();
    await expect(removeButton(row)).toHaveCount(0);
    expect(patches.count).toBe(1);
    expect(patches.bodies[0]).toEqual({
      isReference: false,
      solutionHashes: expect.arrayContaining([student.hash, second]),
    });
    expect(
      (patches.bodies[0] as { solutionHashes: string[] }).solutionHashes,
    ).toHaveLength(2);
    // the backend lists only the latest analysis and the starred ones
    expect(await storedOf(page, lesson, student.studentId)).toEqual([
      { hash: third, isLatest: true, starred: false },
    ]);
  });

  test("keeps the star of the current version when the earlier ones are removed", async ({
    browser,
    baseURL,
    request,
    apiURL,
    page,
  }) => {
    const lesson = await freshLesson(browser, baseURL!, request, apiURL);
    const student = await studentWithPastStar(
      browser,
      page,
      baseURL!,
      request,
      apiURL,
      lesson,
    );
    const [first, second] = student.hashes;
    await star(request, apiURL, lesson, student.studentId, [second]);
    await page.reload();
    const row = rowOf(page, student.nickname);
    await expectStarred(page, starButton(row));
    await expect(removeButton(row)).toBeVisible();
    const patches = countRequestsTo(
      page,
      "PATCH",
      referencePath(lesson, student.studentId),
    );

    await removeButton(row).click();
    await confirmationModal(page)
      .getByRole("button", { name: "Remove" })
      .click();

    await expect(page.getByText(removeToast)).toBeVisible();
    await expect(removeButton(row)).toHaveCount(0);
    expect(patches.bodies).toEqual([
      { isReference: false, solutionHashes: [first] },
    ]);
    await expectStarred(page, starButton(row));
    // the backend lists only the latest analysis and the starred ones
    expect(await storedOf(page, lesson, student.studentId)).toEqual([
      { hash: second, isLatest: true, starred: true },
    ]);
  });

  test("closes the confirmation, shows the error and keeps the star when the removal fails", async ({
    browser,
    baseURL,
    request,
    apiURL,
    page,
  }) => {
    const lesson = await freshLesson(browser, baseURL!, request, apiURL);
    const student = await studentWithPastStar(
      browser,
      page,
      baseURL!,
      request,
      apiURL,
      lesson,
    );
    const row = rowOf(page, student.nickname);
    await failRequests(page, referencePath(lesson, student.studentId), 500);
    await removeButton(row).click();

    await confirmationModal(page)
      .getByRole("button", { name: "Remove" })
      .click();

    await expect(page.getByText(removeErrorToast)).toBeVisible();
    await expect(confirmationModal(page)).toBeHidden();
    await expect(removeButton(row)).toBeVisible();
    expect(await toasts(page).count()).toBe(1);
    const [first, second] = student.hashes;
    expect(await storedOf(page, lesson, student.studentId)).toEqual(
      expect.arrayContaining([
        { hash: first, isLatest: false, starred: true },
        { hash: second, isLatest: true, starred: false },
      ]),
    );
  });

  test("closes the confirmation as soon as the removal is confirmed, before the request ends", async ({
    browser,
    baseURL,
    request,
    apiURL,
    page,
  }) => {
    const lesson = await freshLesson(browser, baseURL!, request, apiURL);
    const student = await studentWithPastStar(
      browser,
      page,
      baseURL!,
      request,
      apiURL,
      lesson,
    );
    const row = rowOf(page, student.nickname);
    const gate = await holdRequests(
      page,
      "PATCH",
      referencePath(lesson, student.studentId),
    );
    await removeButton(row).click();

    await confirmationModal(page)
      .getByRole("button", { name: "Remove" })
      .click();

    await expect(confirmationModal(page)).toBeHidden();
    await expect.poll(() => gate.seen.count).toBe(1);
    await expect(removeButton(row)).toBeVisible();
    await expect(toasts(page)).toHaveCount(0);
    gate.release();
    await expect(page.getByText(removeToast)).toBeVisible();
    await expect(removeButton(row)).toHaveCount(0);
  });

  test("lists nothing as previous version for a student without a starred earlier version", async ({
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
    const second = await submitAnother(
      student,
      lesson,
      await versions.second(),
    );
    await waitForAnalysis(page, lesson, student.studentId, second);
    await page.reload();

    const row = rowOf(page, student.nickname);
    await expect(starButton(row)).toHaveCount(1);
    await expect(previousCell(row)).toHaveText("");
    await expect(removeButton(row)).toHaveCount(0);
    expect(
      (await readAnalyses(page, lesson)).filter((a) => a.isReferenceSolution),
    ).toEqual([]);
  });
});
