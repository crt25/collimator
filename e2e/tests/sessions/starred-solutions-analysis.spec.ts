/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { test } from "../../helpers";
import { failRequests } from "../task/solve-submit-helpers";
import {
  analysisPath,
  analysisStarButton,
  analysesPathOf,
  closeStudents,
  countRequestsTo,
  expect,
  freshLesson,
  holdRequests,
  openList,
  readAnalyses,
  realStudent,
  referencePath,
  resultIcon,
  rowOf,
  solutionIdOf,
  star,
  starButton,
  storedOf,
  studentWithPastStar,
  tagOf,
  toasts,
  versions,
  waitForAnalysis,
  watchPageErrors,
} from "./starred-solutions-helpers";
import { referenceWithTree } from "./student-names-helpers";

const removeLabel = "Remove from showcase";
const addLabel = "Add to showcase";

/** Two analysed students on the analysis page of the lesson's first task. */
const twoStudents = async (
  browser: Parameters<typeof freshLesson>[0],
  baseURL: string,
  request: Parameters<typeof freshLesson>[2],
  apiURL: string,
  page: Parameters<typeof openList>[0],
) => {
  const lesson = await freshLesson(browser, baseURL, request, apiURL);
  const first = await realStudent(browser, lesson, await versions.first());
  const second = await realStudent(browser, lesson, await versions.second());
  await openList(page, baseURL, lesson);
  await waitForAnalysis(page, lesson, first.studentId, first.hash);
  await waitForAnalysis(page, lesson, second.studentId, second.hash);

  return { lesson, first, second };
};

test.describe("/class/{id}/session/{id}/task/{id}/analysis: adding to the showcase", () => {
  test.afterEach(async () => {
    await closeStudents();
  });

  test("stars a selected solution with the add to showcase tag and offers to remove it", async ({
    browser,
    baseURL,
    request,
    apiURL,
    page,
  }) => {
    const { lesson, first, second } = await twoStudents(
      browser,
      baseURL!,
      request,
      apiURL,
      page,
    );
    await page.goto(`${baseURL}${analysisPath(lesson)}`);
    await tagOf(page, first.nickname).click();
    const button = analysisStarButton(
      page,
      await solutionIdOf(page, lesson, first.studentId, first.hash),
    );
    await expect(button).toHaveText(addLabel);
    await expect(tagOf(page, first.nickname).locator("svg")).toHaveCount(0);
    const patches = countRequestsTo(
      page,
      "PATCH",
      referencePath(lesson, first.studentId),
    );

    await button.click();

    await expect(button).toHaveText(removeLabel);
    await expect(tagOf(page, first.nickname).locator("svg")).toHaveCount(1);
    expect(patches.bodies).toEqual([
      { isReference: true, solutionHashes: [first.hash] },
    ]);
    expect(await storedOf(page, lesson, first.studentId)).toEqual([
      { hash: first.hash, isLatest: true, starred: true },
    ]);
    expect(await storedOf(page, lesson, second.studentId)).toEqual([
      { hash: second.hash, isLatest: true, starred: false },
    ]);
    await expect(tagOf(page, second.nickname).locator("svg")).toHaveCount(0);
  });

  test("removes the star with the remove from showcase tag", async ({
    browser,
    baseURL,
    request,
    apiURL,
    page,
  }) => {
    const { lesson, first } = await twoStudents(
      browser,
      baseURL!,
      request,
      apiURL,
      page,
    );
    await star(request, apiURL, lesson, first.studentId, [first.hash]);
    await page.goto(`${baseURL}${analysisPath(lesson)}`);
    await tagOf(page, first.nickname).click();
    const button = analysisStarButton(
      page,
      await solutionIdOf(page, lesson, first.studentId, first.hash),
    );
    await expect(button).toHaveText(removeLabel);
    const patches = countRequestsTo(
      page,
      "PATCH",
      referencePath(lesson, first.studentId),
    );

    await button.click();

    await expect(button).toHaveText(addLabel);
    await expect(tagOf(page, first.nickname).locator("svg")).toHaveCount(0);
    expect(patches.bodies).toEqual([
      { isReference: false, solutionHashes: [first.hash] },
    ]);
    expect(await storedOf(page, lesson, first.studentId)).toEqual([
      { hash: first.hash, isLatest: true, starred: false },
    ]);
  });

  test("offers no star for a reference solution of the task but still for a selected student", async ({
    browser,
    baseURL,
    request,
    apiURL,
    page,
  }) => {
    const { lesson, first } = await twoStudents(
      browser,
      baseURL!,
      request,
      apiURL,
      page,
    );
    // the list gets a reference solution of the task next to the real students
    await page.route(
      (url) => url.pathname === analysesPathOf(lesson),
      async (route) => {
        if (route.request().method() !== "GET") {
          return route.fallback();
        }
        const real = await route.fetch();
        const body = await real.json();
        body.referenceAnalyses = [
          { ...referenceWithTree(lesson), title: "model answer" },
        ];

        return route.fulfill({ response: real, json: body });
      },
    );
    await page.goto(`${baseURL}${analysisPath(lesson)}`);
    await tagOf(page, "model answer").click();
    await tagOf(page, first.nickname).click();

    const studentButton = analysisStarButton(
      page,
      await solutionIdOf(page, lesson, first.studentId, first.hash),
    );
    await expect(studentButton).toHaveText(addLabel);
    await expect(page.locator("[data-testid^='star-analysis-']")).toHaveCount(
      1,
    );
    await expect(
      page.getByRole("heading", { name: "model answer" }),
    ).toBeVisible();
  });

  test("gives no feedback when the request is refused, and the page raises an error (known quirk)", async ({
    browser,
    baseURL,
    request,
    apiURL,
    page,
  }) => {
    const { lesson, first } = await twoStudents(
      browser,
      baseURL!,
      request,
      apiURL,
      page,
    );
    await page.goto(`${baseURL}${analysisPath(lesson)}`);
    await tagOf(page, first.nickname).click();
    const button = analysisStarButton(
      page,
      await solutionIdOf(page, lesson, first.studentId, first.hash),
    );
    await expect(button).toHaveText(addLabel);
    const errors = watchPageErrors(page);
    const refused = page.waitForResponse(
      (response) =>
        response.request().method() === "PATCH" && response.status() === 500,
    );
    await failRequests(page, referencePath(lesson, first.studentId), 500);

    await button.click();

    await refused;
    await expect.poll(() => errors.length).toBeGreaterThan(0);
    await expect(button).toHaveText(addLabel);
    await expect(button.locator("[data-testid$='-icon']")).toHaveCount(0);
    await expect(toasts(page)).toHaveCount(0);
    expect(await storedOf(page, lesson, first.studentId)).toEqual([
      { hash: first.hash, isLatest: true, starred: false },
    ]);
  });

  test("sends a second request for a second click while the first is open (known quirk)", async ({
    browser,
    baseURL,
    request,
    apiURL,
    page,
  }) => {
    const { lesson, first } = await twoStudents(
      browser,
      baseURL!,
      request,
      apiURL,
      page,
    );
    await page.goto(`${baseURL}${analysisPath(lesson)}`);
    await tagOf(page, first.nickname).click();
    const button = analysisStarButton(
      page,
      await solutionIdOf(page, lesson, first.studentId, first.hash),
    );
    await expect(button).toHaveText(addLabel);
    const patches = countRequestsTo(
      page,
      "PATCH",
      referencePath(lesson, first.studentId),
    );
    const gate = await holdRequests(
      page,
      "PATCH",
      referencePath(lesson, first.studentId),
    );

    await button.click();
    await button.click();

    await expect.poll(() => gate.seen.count).toBe(2);
    gate.release();
    await expect(button).toHaveText(removeLabel);
    expect(patches.bodies).toEqual([
      { isReference: true, solutionHashes: [first.hash] },
      { isReference: true, solutionHashes: [first.hash] },
    ]);
  });
});

test.describe("/class/{id}/session/{id}/task/{id}/analysis: which solutions it lists", () => {
  test.afterEach(async () => {
    await closeStudents();
  });

  test("lists one tag for a student whose earlier version is starred, the current version", async ({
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
    expect(await storedOf(page, lesson, student.studentId)).toHaveLength(2);

    await page.goto(`${baseURL}${analysisPath(lesson)}`);

    // the page lists the solutions only after its first fetch has ended
    await expect(tagOf(page, student.nickname)).toHaveCount(1, {
      timeout: 30_000,
    });
    await tagOf(page, student.nickname).click();
    const selected = page.locator("[data-testid^='star-analysis-']");
    await expect(selected).toHaveCount(1);
    await expect(selected).toHaveText(addLabel);
    expect(await solutionIdOf(page, lesson, student.studentId, second)).toBe(
      await selected
        .getAttribute("data-testid")
        .then((id) =>
          id!.replace(/^star-analysis-/, "").replace(/-button$/, ""),
        ),
    );
    expect(first).not.toBe(second);
  });

  test("shows a solution starred on the list as starred and in the showcase without loading the page again", async ({
    browser,
    baseURL,
    request,
    apiURL,
    page,
  }) => {
    const { lesson, first, second } = await twoStudents(
      browser,
      baseURL!,
      request,
      apiURL,
      page,
    );
    await page.reload();
    const button = starButton(rowOf(page, first.nickname));
    await button.click();
    await expect(resultIcon(button)).toHaveAttribute(
      "data-testid",
      "success-icon",
    );
    await expect
      .poll(
        async () =>
          (await readAnalyses(page, lesson)).filter(
            (a) => a.isReferenceSolution,
          ).length,
      )
      .toBe(1);

    await page.getByTestId("task-instance-analysis-tab").click();

    await page.waitForURL(`**${analysisPath(lesson)}`);
    await expect(tagOf(page, first.nickname).locator("svg")).toHaveCount(1);
    await expect(tagOf(page, second.nickname).locator("svg")).toHaveCount(0);
    await tagOf(page, first.nickname).click();
    await expect(
      analysisStarButton(
        page,
        await solutionIdOf(page, lesson, first.studentId, first.hash),
      ),
    ).toHaveText(removeLabel);

    await page.getByTestId("task-instance-showcase-tab").click();

    await page.waitForURL("**/showcase");
    await expect(page.getByRole("option")).toHaveCount(1);
    await expect(page.getByRole("option")).toContainText(first.nickname);
  });
});
