/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { useAdminUser } from "../../authentication-helpers";
import { focusUntil } from "../robustness/data-loading-helpers";
import { expect, test } from "../../helpers";
import {
  analysesBody,
  cardNames,
  cardOf,
  closeOf,
  comparisonTag,
  fileOf,
  loadsOf,
  nicknameFor,
  openComparison,
  referenceAnalysis,
  shown,
  students,
  taskFileOf,
  waitForShown,
} from "./code-comparison-helpers";
import { analysesBody as body } from "./analysis-page-helpers";

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the cards of the chosen solutions", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("shows a card with the name, the star button, the close button and the app which loads the task and the file of the solution", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { app, lesson, sent } = await openComparison(
      page,
      baseURL!,
      request,
      apiURL,
      (current) =>
        analysesBody(students(current, [{ statements: 2 }, { statements: 5 }])),
    );

    await comparisonTag(page, nicknameFor(1001)).click();

    const card = cardOf(page, nicknameFor(1001));
    await expect(card).toBeVisible();
    await expect(
      card.getByTestId("star-analysis-STUDENT:9001-button"),
    ).toHaveText("Add to showcase");
    await expect(closeOf(card)).toBeVisible();
    await expect(card.locator("iframe")).toHaveCount(1);
    await waitForShown(app, 1);
    expect(loadsOf(app)).toHaveLength(1);
    expect(loadsOf(app)[0].task).toBe(taskFileOf(lesson.taskIds[0]));
    expect(loadsOf(app)[0].submission).toBe(
      fileOf(sent.studentAnalyses[0].solutionHash),
    );
    expect(app.served.map((url) => new URL(url).pathname)).toEqual([
      "/scratch/show",
    ]);
    expect(await cardNames(page)).toEqual([nicknameFor(1001)]);
  });

  test("removes the card with the tag clicked a second time, with its app", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { app } = await openComparison(
      page,
      baseURL!,
      request,
      apiURL,
      (lesson) =>
        analysesBody(students(lesson, [{ statements: 2 }, { statements: 5 }])),
    );
    await comparisonTag(page, nicknameFor(1001)).click();
    await waitForShown(app, 1);
    await expect(page.locator("iframe")).toHaveCount(1);

    await comparisonTag(page, nicknameFor(1001)).click();

    await expect.poll(() => cardNames(page)).toEqual([]);
    await expect(page.locator("iframe")).toHaveCount(0);
  });

  test("puts the cards two in a row on a wide screen and one below the other on a narrow one", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await openComparison(page, baseURL!, request, apiURL, (lesson) =>
      analysesBody(
        students(lesson, [
          { statements: 1 },
          { statements: 2 },
          { statements: 3 },
        ]),
      ),
    );
    for (const index of [1001, 1002, 1003]) {
      await comparisonTag(page, nicknameFor(index)).click();
    }
    await expect.poll(() => cardNames(page)).toHaveLength(3);
    const box = async (index: number) =>
      (await cardOf(page, nicknameFor(index)).boundingBox())!;

    const [first, second, third] = [
      await box(1001),
      await box(1002),
      await box(1003),
    ];

    expect(second.y).toBeCloseTo(first.y, 0);
    expect(second.x).toBeGreaterThan(first.x + first.width / 2);
    expect(third.y).toBeGreaterThan(first.y + first.height - 1);
    expect(third.x).toBeCloseTo(first.x, 0);

    await page.setViewportSize({ width: 600, height: 900 });

    await expect
      .poll(async () => (await box(1002)).y > (await box(1001)).y)
      .toBe(true);
    const [narrowFirst, narrowSecond] = [await box(1001), await box(1002)];
    expect(narrowSecond.x).toBeCloseTo(narrowFirst.x, 0);
    expect(narrowFirst.width).toBeGreaterThan(500);
    expect(narrowSecond.width).toBeCloseTo(narrowFirst.width, 0);
  });

  test("lists the cards in the order of the data and not in the order of the clicks", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openComparison(page, baseURL!, request, apiURL, (lesson) =>
      analysesBody(
        students(lesson, [
          { statements: 1 },
          { statements: 2 },
          { statements: 3 },
        ]),
      ),
    );

    await comparisonTag(page, nicknameFor(1003)).click();
    await comparisonTag(page, nicknameFor(1001)).click();
    await comparisonTag(page, nicknameFor(1002)).click();

    await expect
      .poll(() => cardNames(page))
      .toEqual([nicknameFor(1001), nicknameFor(1002), nicknameFor(1003)]);
  });

  test("takes only its own card away with the close button, keeps the app of the other and brings the card back with the tag", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { app } = await openComparison(
      page,
      baseURL!,
      request,
      apiURL,
      (lesson) =>
        analysesBody(students(lesson, [{ statements: 1 }, { statements: 2 }])),
    );
    await comparisonTag(page, nicknameFor(1001)).click();
    await comparisonTag(page, nicknameFor(1002)).click();
    await waitForShown(app, 2);
    await expect(page.locator("iframe")).toHaveCount(2);

    await closeOf(cardOf(page, nicknameFor(1001))).click();

    await expect.poll(() => cardNames(page)).toEqual([nicknameFor(1002)]);
    await expect(page.locator("iframe")).toHaveCount(1);
    expect(loadsOf(app)).toHaveLength(2);

    await comparisonTag(page, nicknameFor(1001)).click();

    await expect
      .poll(() => cardNames(page))
      .toEqual([nicknameFor(1001), nicknameFor(1002)]);
    await waitForShown(app, 3);
    expect(loadsOf(app)).toHaveLength(3);
  });

  test("shows one card again each time the same solution is chosen after it was closed", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openComparison(page, baseURL!, request, apiURL, (lesson) =>
      analysesBody(students(lesson, [{ statements: 1 }, { statements: 2 }])),
    );

    for (let round = 0; round < 2; round++) {
      await comparisonTag(page, nicknameFor(1001)).click();
      await expect.poll(() => cardNames(page)).toEqual([nicknameFor(1001)]);
      await closeOf(cardOf(page, nicknameFor(1001))).click();
      await expect.poll(() => cardNames(page)).toEqual([]);
    }
  });

  test("loads the file of a reference solution into the card of the reference solution", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { app, files } = await openComparison(
      page,
      baseURL!,
      request,
      apiURL,
      (lesson) =>
        analysesBody(students(lesson, [{ statements: 1 }]), [
          referenceAnalysis(lesson, {
            parts: [{ statements: 2 }],
            initial: true,
          }),
        ]),
    );

    await comparisonTag(page, "Initial task solution").click();

    await expect(cardOf(page, "Initial task solution")).toBeVisible();
    await waitForShown(app, 1);
    expect(shown(app)[0]).toMatch(/^file of reference-\d+$/);
    expect(files.downloads).toHaveLength(1);
    expect(shown(app)[0]).toBe(fileOf(files.downloads[0]));
  });

  test("removes the card of a solution which a new answer leaves out, and shows it again when the solution is back", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { app, answered, sent } = await openComparison(
      page,
      baseURL!,
      request,
      apiURL,
      (current) =>
        analysesBody(students(current, [{ statements: 1 }, { statements: 2 }])),
    );
    const both = sent.studentAnalyses;
    await comparisonTag(page, nicknameFor(1002)).click();
    await waitForShown(app, 1);
    await expect.poll(() => cardNames(page)).toEqual([nicknameFor(1002)]);
    let before = answered.urls.length;
    answered.use(body([both[0]]));

    await focusUntil(page, () => answered.urls.length > before);

    await expect.poll(() => cardNames(page)).toEqual([]);
    await expect(comparisonTag(page, nicknameFor(1002))).toHaveCount(0);
    before = answered.urls.length;
    answered.use(body(both));

    await focusUntil(page, () => answered.urls.length > before);

    await expect(comparisonTag(page, nicknameFor(1002))).toBeVisible();
    await expect.poll(() => cardNames(page)).toEqual([nicknameFor(1002)]);
  });

  test("adds the tag of a new solution when a later answer has one more, without disturbing the chosen card", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { app, answered, lesson, sent } = await openComparison(
      page,
      baseURL!,
      request,
      apiURL,
      (current) => analysesBody(students(current, [{ statements: 1 }])),
    );
    await comparisonTag(page, nicknameFor(1001)).click();
    await waitForShown(app, 1);
    const before = answered.urls.length;
    // the first student keeps the file of the first answer
    answered.use(
      body([
        ...sent.studentAnalyses,
        ...students(lesson, [
          { statements: 4, solutionId: 9002, studentId: 1002 },
        ]),
      ]),
    );

    await focusUntil(page, () => answered.urls.length > before);

    await expect(comparisonTag(page, nicknameFor(1002))).toBeVisible();
    await expect.poll(() => cardNames(page)).toEqual([nicknameFor(1001)]);
    await expect(page.locator("iframe")).toHaveCount(1);
    expect(loadsOf(app)).toHaveLength(1);
  });
});
