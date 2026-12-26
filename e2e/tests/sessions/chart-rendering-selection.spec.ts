import { Page } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { dragOnChart } from "./analysis-filter-state-helpers";
import {
  clickLegend,
  openChart,
  readPicture,
  type Circle,
  type Student,
} from "./chart-points-helpers";

const black = "0,0,0,1.00";

/**
 * Four points from left to right: two at the edges of the plot (they fix the
 * axes) and two inside it, the second (3 statements, 2 tests passed) and the
 * third (5 statements, 1 test passed).
 */
const four: Student[] = [
  { statements: 1, tests: [false, false, false] },
  { statements: 3, tests: [true, true, false] },
  { statements: 5, tests: [true, false, false] },
  { statements: 7, tests: [true, true, true] },
];

const circlesOf = async (page: Page): Promise<Circle[]> => {
  await expect
    .poll(async () => (await readPicture(page)).circles.length)
    .toBe(4);

  return (await readPicture(page)).circles;
};

const radii = async (page: Page): Promise<number[]> =>
  (await readPicture(page)).circles.map((circle) => circle.r);

/** Drags a rectangle of 25 pixels around the place and onto the other. */
const around = (
  from: Circle,
  to: Circle,
): { from: { x: number; y: number }; to: { x: number; y: number } } => ({
  from: { x: from.x - 25, y: from.y - 25 },
  to: { x: to.x + 25, y: to.y + 25 },
});

test.describe("/class/{id}/session/{id}/task/{id}/analysis: selecting the points of the chart with a rectangle", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("selects every point inside the rectangle and no other", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, four);
    const [, second, third] = await circlesOf(page);
    expect(await radii(page)).toEqual([8, 8, 8, 8]);
    const { from, to } = around(
      { ...second, y: Math.min(second.y, third.y) },
      { ...third, y: Math.max(second.y, third.y) },
    );

    await dragOnChart(page, from, to);

    await expect.poll(() => radii(page)).toEqual([8, 10.5, 10.5, 8]);
    const circles = (await readPicture(page)).circles;
    expect(circles[1].border).toBe(black);
    expect(circles[2].border).toBe(black);
    expect(circles[1].borderWidth).toBe(5);
    expect(circles[2].borderWidth).toBe(5);
  });

  test("selects every student of a point of several students", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, [
      ...four.slice(0, 2),
      { statements: 3, tests: [true, true, false] },
      { statements: 3, tests: [true, true, false] },
      ...four.slice(2),
    ]);
    await expect.poll(() => radii(page)).toEqual([8, 24, 8, 8]);
    const [, point] = (await readPicture(page)).circles;

    await dragOnChart(
      page,
      { x: point.x - 30, y: point.y - 30 },
      { x: point.x + 30, y: point.y + 30 },
    );

    await expect.poll(() => radii(page)).toEqual([8, 26.5, 8, 8]);
    // each of the three students of the point is chosen: the comparison
    // tag of none of them is needed to see the border
    expect((await readPicture(page)).circles[1].border).toBe(black);
  });

  test("clears the selection when a rectangle holds no point", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, four);
    const [first, second, third, last] = await circlesOf(page);
    const both = around(
      { ...second, y: Math.min(second.y, third.y) },
      { ...third, y: Math.max(second.y, third.y) },
    );
    await dragOnChart(page, both.from, both.to);
    await expect.poll(() => radii(page)).toEqual([8, 10.5, 10.5, 8]);

    // above the second point, in the upper part of the plot where nothing lies
    const x = (first.x + second.x) / 2;
    const y = (last.y + second.y) / 2;
    await dragOnChart(page, { x: x - 25, y: y - 25 }, { x: x + 25, y: y + 25 });

    await expect.poll(() => radii(page)).toEqual([8, 8, 8, 8]);
  });

  test("selects the points of a hidden category too (known quirk: the rectangle does not look at the legend)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, four);
    const [, second] = await circlesOf(page);
    const entry = (await readPicture(page)).legend.find(
      (candidate) => candidate.text === "Some tests pass",
    )!;
    await clickLegend(page, entry);
    await expect.poll(() => radii(page)).toEqual([8, 8]);

    // the rectangle lies over the place of the hidden point
    await dragOnChart(
      page,
      { x: second.x - 25, y: second.y - 25 },
      { x: second.x + 25, y: second.y + 25 },
    );

    // the selection changes the data and the point shows again, already selected
    await expect.poll(() => radii(page)).toEqual([8, 10.5, 8, 8]);
    expect((await readPicture(page)).circles[1].border).toBe(black);
  });
});
