import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  openChart,
  readPicture,
  referenceAnalysis,
  type Student,
} from "./chart-points-helpers";
import {
  comparisonTag,
  dragOnChart,
  nameOf,
} from "./analysis-filter-state-helpers";

const yellow = "241,196,15,1.00";
const black = "0,0,0,1.00";

/**
 * Three students with one point each, far apart: the second point lies in the
 * middle of the plot, so a rectangle can be dragged around it.
 */
const three: Student[] = [
  { statements: 1, tests: [true, true, true] },
  { statements: 3, tests: [true, true, false] },
  { statements: 5, tests: [false, false, false] },
];

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the border of the selected points", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("draws a point selected for the comparison with a yellow border of width 5 and a larger radius", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, three);
    await expect
      .poll(async () => (await readPicture(page)).circles.map((c) => c.r))
      .toEqual([8, 8, 8]);

    await comparisonTag(page, nameOf(1)).click();

    await expect
      .poll(async () => (await readPicture(page)).circles.map((c) => c.r))
      .toEqual([8, 10.5, 8]);
    const [, selected] = (await readPicture(page)).circles;
    expect(selected.border).toBe(yellow);
    expect(selected.borderWidth).toBe(5);
  });

  test("draws a point selected with a rectangle with a black border of width 5 and a larger radius", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, three);
    await expect
      .poll(async () => (await readPicture(page)).circles.length)
      .toBe(3);
    const target = (await readPicture(page)).circles[1];

    await dragOnChart(
      page,
      { x: target.x - 25, y: target.y - 25 },
      { x: target.x + 25, y: target.y + 25 },
    );

    await expect
      .poll(async () => (await readPicture(page)).circles.map((c) => c.r))
      .toEqual([8, 10.5, 8]);
    const [, selected] = (await readPicture(page)).circles;
    expect(selected.border).toBe(black);
    expect(selected.borderWidth).toBe(5);
  });

  test("draws the yellow border of the comparison when a point is selected both ways", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, three);
    await expect
      .poll(async () => (await readPicture(page)).circles.length)
      .toBe(3);
    const target = (await readPicture(page)).circles[1];
    await dragOnChart(
      page,
      { x: target.x - 25, y: target.y - 25 },
      { x: target.x + 25, y: target.y + 25 },
    );
    await expect
      .poll(async () => (await readPicture(page)).circles[1].borderWidth)
      .toBe(5);

    await comparisonTag(page, nameOf(1)).click();

    await expect
      .poll(async () => (await readPicture(page)).circles[1].border)
      .toBe(yellow);
    expect((await readPicture(page)).circles[1].r).toBe(10.5);
  });

  test("draws a border on each point which is selected one way or the other", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, three);
    await expect
      .poll(async () => (await readPicture(page)).circles.length)
      .toBe(3);
    const target = (await readPicture(page)).circles[2];
    await dragOnChart(
      page,
      { x: target.x - 25, y: target.y - 25 },
      { x: target.x + 25, y: target.y + 25 },
    );

    await comparisonTag(page, nameOf(0)).click();

    await expect
      .poll(async () =>
        (await readPicture(page)).circles.map((circle) => circle.borderWidth),
      )
      .toEqual([5, 1, 5]);
    const picture = await readPicture(page);
    expect(picture.circles.map((circle) => circle.r)).toEqual([10.5, 8, 10.5]);
    expect(picture.circles[0].border).toBe(yellow);
    expect(picture.circles[2].border).toBe(black);
  });

  test("takes the border away when the selection is cleared", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, three);
    await comparisonTag(page, nameOf(1)).click();
    await expect
      .poll(async () => (await readPicture(page)).circles.map((c) => c.r))
      .toEqual([8, 10.5, 8]);

    await comparisonTag(page, nameOf(1)).click();

    await expect
      .poll(async () => (await readPicture(page)).circles.map((c) => c.r))
      .toEqual([8, 8, 8]);
  });

  test("draws the border around a point of two students when only one of them is selected", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, [
      { statements: 2, tests: [true] },
      { statements: 2, tests: [true] },
      { statements: 4, tests: [true] },
    ]);
    await expect
      .poll(async () => (await readPicture(page)).circles.map((c) => c.r))
      .toEqual([16, 8]);

    await comparisonTag(page, nameOf(1)).click();

    await expect
      .poll(async () => (await readPicture(page)).circles.map((c) => c.r))
      .toEqual([18.5, 8]);
    expect((await readPicture(page)).circles[0].border).toBe(yellow);
  });

  test("draws a border into the star of a selected starred student", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, [
      { statements: 2, tests: [true], starred: true },
      { statements: 4, tests: [true] },
    ]);
    await expect
      .poll(async () => (await readPicture(page)).symbols.length)
      .toBe(1);
    const before = (await readPicture(page)).symbols[0];
    expect(before.yellow).toBe(0);
    expect(before.width).toBe(39);

    await comparisonTag(page, nameOf(0)).click();

    await expect
      .poll(async () => (await readPicture(page)).symbols[0]?.yellow)
      .toBeGreaterThan(0);
    // the border is already part of the size: (8 + 5) times 3, as before
    expect((await readPicture(page)).symbols[0].width).toBe(39);
  });

  test("draws a black border into the reference symbol of a reference point selected with a rectangle", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(
      page,
      baseURL!,
      request,
      apiURL,
      [
        { statements: 1, tests: [true, true] },
        { statements: 5, tests: [true, true] },
      ],
      (lesson) => [referenceAnalysis(lesson, { parts: [{ statements: 3 }] })],
    );
    await expect
      .poll(async () => (await readPicture(page)).symbols.length)
      .toBe(1);
    const before = (await readPicture(page)).symbols[0];
    expect(before.black).toBe(0);

    // the point of the reference solution lies at the bottom of the plot
    await dragOnChart(
      page,
      { x: before.x - 25, y: before.y - 25 },
      { x: before.x + 25, y: before.y + 5 },
    );

    await expect
      .poll(async () => (await readPicture(page)).symbols[0]?.black)
      .toBeGreaterThan(0);
  });
});
