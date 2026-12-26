import { APIRequestContext, Browser, Locator, Page } from "@playwright/test";
import { expect, test } from "../../helpers";
import {
  closeStudents,
  failRequests,
  joinAsStudent,
  Lesson,
  passingSolution,
  solutionWithAssertion,
} from "./solve-submit-helpers";
import {
  confirmationModal,
  countRequestsTo,
  freshLesson,
  listPath,
  nicknameOf,
  openList,
  passing,
  patchReference,
  previousCell,
  progressCell,
  readAnalyses,
  readyForNextSubmit,
  referencePath,
  removeButton,
  removeErrorToast,
  removeToast,
  rowOf,
  starButton,
  submitRealSolution,
  submitStub,
  waitForAnalysis,
} from "./submission-list-helpers";

const transparent = "rgba(0, 0, 0, 0)";

/**
 * The background of a button once the pointer is away (a pointer on it colours
 * a ghost button too) and its transition has settled.
 */
const settledBackground = async (
  page: Page,
  button: Locator,
): Promise<string> => {
  await page.mouse.move(0, 0);
  let previous = "";
  await expect
    .poll(async () => {
      const current = await button.evaluate(
        (element) => getComputedStyle(element).backgroundColor,
      );
      const settled = current === previous;
      previous = current;

      return settled;
    })
    .toBe(true);

  return previous;
};

const expectUnstarred = async (page: Page, button: Locator): Promise<void> =>
  expect(await settledBackground(page, button)).toBe(transparent);

const expectStarred = async (page: Page, button: Locator): Promise<void> =>
  expect(await settledBackground(page, button)).not.toBe(transparent);

const resultIcon = (button: Locator): Locator =>
  button.locator("[data-testid$='-icon']");

type Real = {
  page: Page;
  nickname: string;
  studentId: number;
  hash: string;
};

/** A student with the real app, who submitted a solution of the task. */
const realStudent = async (
  browser: Browser,
  lesson: Lesson,
  solution: Buffer,
): Promise<Real> => {
  const page = await joinAsStudent(browser, lesson);
  const { studentId, hash } = await submitRealSolution(page, lesson, solution);

  return { page, nickname: await nicknameOf(page), studentId, hash };
};

/** Opens the list once the backend has analysed the solution. */
const openAnalysed = async (
  page: Page,
  baseURL: string,
  lesson: Lesson,
  student: Real,
): Promise<void> => {
  await openList(page, baseURL, lesson);
  await waitForAnalysis(page, lesson, student.studentId, student.hash);
  await page.reload();
};

/**
 * A student whose first solution is starred and who then submitted a second,
 * different one: the star belongs to an earlier version.
 */
const studentWithPastStar = async (
  browser: Browser,
  page: Page,
  baseURL: string,
  request: APIRequestContext,
  apiURL: string,
  lesson: Lesson,
): Promise<Real & { secondHash: string }> => {
  const student = await realStudent(
    browser,
    lesson,
    await solutionWithAssertion({ expected: "10" }),
  );
  await openList(page, baseURL, lesson);
  await waitForAnalysis(page, lesson, student.studentId, student.hash);
  await patchReference(
    request,
    apiURL,
    lesson,
    student.studentId,
    [student.hash],
    true,
  );

  await readyForNextSubmit(student.page);
  const second = await submitRealSolution(
    student.page,
    lesson,
    await solutionWithAssertion({ expected: "50" }),
  );
  expect(second.hash).not.toBe(student.hash);
  await waitForAnalysis(page, lesson, student.studentId, second.hash);
  await page.reload();

  return { ...student, secondHash: second.hash };
};

test.describe("/class/{id}/session/{id}/task/{id}/student: the stars", () => {
  test.afterEach(async () => {
    await closeStudents();
  });

  test("shows no star for a solution which was not analysed", async ({
    browser,
    baseURL,
    request,
    apiURL,
    page,
  }) => {
    const lesson = await freshLesson(browser, baseURL!, request, apiURL);
    const student = await joinAsStudent(browser, lesson, { stub: true });
    await submitStub(student, lesson, { passed: [passing] });
    const nickname = await nicknameOf(student);

    await openList(page, baseURL!, lesson);

    const row = rowOf(page, nickname);
    await expect(progressCell(row)).toHaveText("Complete");
    expect(await readAnalyses(page, lesson)).toEqual([]);
    await expect(starButton(row)).toHaveCount(0);
  });

  test("shows an unstarred star button for an analysed solution", async ({
    browser,
    baseURL,
    request,
    apiURL,
    page,
  }) => {
    const lesson = await freshLesson(browser, baseURL!, request, apiURL);
    const student = await realStudent(browser, lesson, await passingSolution());

    await openAnalysed(page, baseURL!, lesson, student);

    const row = rowOf(page, student.nickname);
    await expect(starButton(row)).toHaveCount(1);
    await expect(starButton(row)).toBeVisible();
    await expectUnstarred(page, starButton(row));
    await expect(previousCell(row).getByRole("button")).toHaveCount(0);
  });

  test("stars the current version with a click and removes the star with a second click", async ({
    browser,
    baseURL,
    request,
    apiURL,
    page,
  }) => {
    const lesson = await freshLesson(browser, baseURL!, request, apiURL);
    const student = await realStudent(browser, lesson, await passingSolution());
    await openAnalysed(page, baseURL!, lesson, student);
    const button = starButton(rowOf(page, student.nickname));
    await expectUnstarred(page, button);
    const patches = countRequestsTo(
      page,
      "PATCH",
      referencePath(lesson, student.studentId),
    );

    await button.click();

    await expect(resultIcon(button)).toHaveAttribute(
      "data-testid",
      "success-icon",
    );
    await expectStarred(page, button);
    expect(patches.bodies).toEqual([
      { isReference: true, solutionHashes: [student.hash] },
    ]);
    // the button ignores clicks while it shows the result
    await expect(resultIcon(button)).toHaveCount(0);

    await button.click();

    await expect(resultIcon(button)).toHaveAttribute(
      "data-testid",
      "success-icon",
    );
    await expectUnstarred(page, button);
    expect(patches.bodies).toEqual([
      { isReference: true, solutionHashes: [student.hash] },
      { isReference: false, solutionHashes: [student.hash] },
    ]);
    await expect
      .poll(
        async () => (await readAnalyses(page, lesson))[0]?.isReferenceSolution,
      )
      .toBe(false);
  });

  test("keeps the star unchanged and shows the failure when the request fails", async ({
    browser,
    baseURL,
    request,
    apiURL,
    page,
  }) => {
    const lesson = await freshLesson(browser, baseURL!, request, apiURL);
    const student = await realStudent(browser, lesson, await passingSolution());
    await openAnalysed(page, baseURL!, lesson, student);
    const button = starButton(rowOf(page, student.nickname));
    await expectUnstarred(page, button);
    await failRequests(page, referencePath(lesson, student.studentId), 500);

    await button.click();

    await expect(resultIcon(button)).toHaveAttribute(
      "data-testid",
      "failure-icon",
    );
    await expectUnstarred(page, button);
    expect((await readAnalyses(page, lesson))[0].isReferenceSolution).toBe(
      false,
    );
  });

  test("does not open the solution of the student when the star is clicked", async ({
    browser,
    baseURL,
    request,
    apiURL,
    page,
  }) => {
    const lesson = await freshLesson(browser, baseURL!, request, apiURL);
    const student = await realStudent(browser, lesson, await passingSolution());
    await openAnalysed(page, baseURL!, lesson, student);
    const button = starButton(rowOf(page, student.nickname));

    await button.click();

    await expect(resultIcon(button)).toHaveAttribute(
      "data-testid",
      "success-icon",
    );
    await expectStarred(page, button);
    expect(new URL(page.url()).pathname).toBe(listPath(lesson));
  });

  test("shows no button for earlier versions while the current version is the starred one", async ({
    browser,
    baseURL,
    request,
    apiURL,
    page,
  }) => {
    const lesson = await freshLesson(browser, baseURL!, request, apiURL);
    const student = await realStudent(browser, lesson, await passingSolution());
    await openList(page, baseURL!, lesson);
    await waitForAnalysis(page, lesson, student.studentId, student.hash);
    await patchReference(
      request,
      apiURL,
      lesson,
      student.studentId,
      [student.hash],
      true,
    );

    await page.reload();

    const row = rowOf(page, student.nickname);
    await expectStarred(page, starButton(row));
    await expect(removeButton(row)).toHaveCount(0);
    await expect(previousCell(row).getByRole("button")).toHaveCount(0);
  });

  test("offers to remove the stars of earlier versions after a newer submission", async ({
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
    await expect(removeButton(row)).toBeVisible();
    await expect(removeButton(row)).toHaveCount(1);
    await expect(starButton(row)).toHaveCount(1);
    await expectUnstarred(page, starButton(row));
  });

  test("closes the confirmation of the removal with cancel and sends nothing", async ({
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
    const patches = countRequestsTo(
      page,
      "PATCH",
      referencePath(lesson, student.studentId),
    );

    await removeButton(row).click();

    const modal = confirmationModal(page);
    await expect(modal).toBeVisible();
    await expect(
      modal.getByText("Remove previously starred solutions"),
    ).toBeVisible();
    await expect(
      modal.getByText(
        "This will remove all previously starred solutions for this student. This action cannot be undone. Are you sure you want to continue?",
      ),
    ).toBeVisible();
    await modal.getByRole("button", { name: "Cancel" }).click();

    await expect(modal).toBeHidden();
    await expect(removeButton(row)).toBeVisible();
    expect(patches.count).toBe(0);
    await expect(page.getByText(removeToast)).toHaveCount(0);
  });

  test("removes the stars of earlier versions when the removal is confirmed", async ({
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
      { isReference: false, solutionHashes: [student.hash] },
    ]);
    expect(
      (await readAnalyses(page, lesson)).filter((a) => a.isReferenceSolution),
    ).toEqual([]);
  });

  test("shows an error and keeps the button when the removal fails", async ({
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
    await expect(page.getByText(removeToast)).toHaveCount(0);
    await expect(removeButton(row)).toBeVisible();
    expect(
      (await readAnalyses(page, lesson)).filter((a) => a.isReferenceSolution),
    ).toHaveLength(1);
  });

  test("does not open the solution of the student when the removal button is clicked", async ({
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

    await removeButton(rowOf(page, student.nickname)).click();

    await expect(confirmationModal(page)).toBeVisible();
    expect(new URL(page.url()).pathname).toBe(listPath(lesson));
  });

  test("removes only the earlier stars of the student of the row", async ({
    browser,
    baseURL,
    request,
    apiURL,
    page,
  }) => {
    const lesson = await freshLesson(browser, baseURL!, request, apiURL);
    const first = await studentWithPastStar(
      browser,
      page,
      baseURL!,
      request,
      apiURL,
      lesson,
    );
    const second = await studentWithPastStar(
      browser,
      page,
      baseURL!,
      request,
      apiURL,
      lesson,
    );
    const firstRow = rowOf(page, first.nickname);
    const secondRow = rowOf(page, second.nickname);
    await expect(removeButton(firstRow)).toBeVisible();
    await expect(removeButton(secondRow)).toBeVisible();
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

    await removeButton(firstRow).click();
    await confirmationModal(page)
      .getByRole("button", { name: "Remove" })
      .click();

    await expect(removeButton(firstRow)).toHaveCount(0);
    await expect(removeButton(secondRow)).toBeVisible();
    expect(patches.count).toBe(1);
    expect(others.count).toBe(0);
    const stars = (await readAnalyses(page, lesson)).filter(
      (a) => a.isReferenceSolution,
    );
    expect(stars.map((a) => a.studentId)).toEqual([second.studentId]);
  });
});
