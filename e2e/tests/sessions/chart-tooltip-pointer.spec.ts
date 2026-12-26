import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  boxOf,
  boxRect,
  chartBox,
  emptyPlace,
  hover,
  moveOnChart,
  nicknameFor,
  openChart,
  passing,
  placesAfter,
  pxOf,
  readBox,
  walkTo,
  wrapper,
} from "./chart-tooltip-helpers";

/**
 * Three points whose boxes overlap the next point: a (2 statements, 6 tests
 * passed), b (3, 5) and a far one (10, 0). The box of a lies over b.
 */
const overlapping = [
  { statements: 2, tests: passing(6, 6) },
  { statements: 3, tests: passing(5, 6) },
  { statements: 10, tests: passing(0, 6) },
];

/**
 * Two points in one column, 24 pixels apart (the upper has 15 tests passed,
 * the lower 14), and a far one: the hidden box of the upper lies over the lower.
 */
const columnOf = [
  { statements: 2, tests: passing(15, 15) },
  { statements: 2, tests: passing(14, 15) },
  { statements: 10, tests: passing(0, 15) },
];

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the tooltip box follows the pointer", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("replaces the content and moves the box when the pointer goes from one point to another", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, [
      { statements: 2, tests: passing(1, 2) },
      { statements: 5, tests: passing(2, 2) },
    ]);
    const [first, second] = await placesAfter(page, 2);

    await hover(page, first);
    const before = await readBox(page);
    await moveOnChart(page, second);

    await expect
      .poll(async () => (await readBox(page)).points[0].x[1])
      .toBe("5");
    const after = await readBox(page);
    expect(before.points).toHaveLength(1);
    expect(before.points[0].x[1]).toBe("2");
    expect(after.points).toHaveLength(1);
    expect(after.points[0].groups[0].students?.titles).toEqual([
      nicknameFor(1002),
    ]);
    expect(after.left).not.toBe(before.left);
    expect(after.top).not.toBe(before.top);
  });

  test("places the box 15 pixels under the centre of the point and 16 pixels to the left of it (known quirk: the padding of the chart is not counted)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, [
      { statements: 2, tests: passing(1, 2) },
      { statements: 5, tests: passing(2, 2) },
    ]);
    const [first, second] = await placesAfter(page, 2);

    await hover(page, first);

    const state = await readBox(page);
    expect(pxOf(state.left)).toBeCloseTo(first.x, 0);
    expect(pxOf(state.top)).toBeCloseTo(first.y + 15, 0);
    const canvas = await chartBox(page);
    const rect = await boxRect(page);
    expect(rect.x - canvas.x).toBeCloseTo(first.x - 16, 0);
    expect(rect.y - canvas.y).toBeCloseTo(first.y + 15, 0);

    await moveOnChart(page, second);
    await expect
      .poll(async () => (await readBox(page)).points[0].x[1])
      .toBe("5");
    const moved = await readBox(page);
    expect(pxOf(moved.left)).toBeCloseTo(second.x, 0);
    expect(pxOf(moved.top)).toBeCloseTo(second.y + 15, 0);
  });

  test("hides the box and clears its content when the pointer leaves the point for an empty place of the chart", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, [
      { statements: 2, tests: passing(1, 2) },
      { statements: 5, tests: passing(2, 2) },
    ]);
    const places = await placesAfter(page, 2);
    await hover(page, places[0]);

    await moveOnChart(page, await emptyPlace(page, places));

    await expect(boxOf(page)).toHaveCSS("opacity", "0");
    expect((await readBox(page)).points).toEqual([]);
    await expect(wrapper(page)).not.toContainText("Group");
  });

  test("hides the box when the pointer leaves the chart altogether", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, [
      { statements: 2, tests: passing(1, 2) },
      { statements: 5, tests: passing(2, 2) },
    ]);
    const [first] = await placesAfter(page, 2);
    await hover(page, first);
    const canvas = await chartBox(page);

    await page.mouse.move(canvas.x - 150, canvas.y + canvas.height / 2, {
      steps: 6,
    });

    await expect(boxOf(page)).toHaveCSS("opacity", "0");
    expect((await readBox(page)).points).toEqual([]);
  });

  test("keeps the box of a point of five students while the pointer walks from the point onto the box, and while it stays there", async ({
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
      Array.from({ length: 5 }, () => ({
        statements: 4,
        tests: passing(1, 2),
      })).concat([{ statements: 1, tests: passing(0, 2) }]),
    );
    const [, large] = await placesAfter(page, 2);
    await hover(page, large);
    const shown = await readBox(page);
    const rect = await boxRect(page);

    await walkTo(page, large, {
      x: rect.x + rect.width / 2,
      y: rect.y + rect.height / 2,
    });
    await page.mouse.move(rect.x + rect.width / 2, rect.y + 30);
    await page.mouse.move(rect.x + rect.width / 2, rect.y + 40);

    await expect(boxOf(page)).toHaveCSS("opacity", "1");
    expect(await readBox(page)).toEqual(shown);
    expect(shown.points[0].groups[0].students?.titles).toHaveLength(5);
  });

  test("keeps the box of a single student while the pointer jumps from the small point onto the box", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, [
      { statements: 2, tests: passing(1, 2) },
      { statements: 5, tests: passing(2, 2) },
    ]);
    const [first] = await placesAfter(page, 2);
    await hover(page, first);
    const shown = await readBox(page);
    const rect = await boxRect(page);

    await walkTo(
      page,
      first,
      { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 },
      1,
    );
    await page.mouse.move(rect.x + rect.width / 2, rect.y + 40);

    await expect(boxOf(page)).toHaveCSS("opacity", "1");
    expect(await readBox(page)).toEqual(shown);
  });

  test("hides the box of a single student when the pointer crosses the gap to it in small steps (known quirk: a slow hand loses the box of a small point)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, [
      { statements: 2, tests: passing(1, 2) },
      { statements: 5, tests: passing(2, 2) },
    ]);
    const [first] = await placesAfter(page, 2);
    await hover(page, first);
    const rect = await boxRect(page);

    // the box starts 15 pixels under the centre of a point of radius 8
    await walkTo(
      page,
      first,
      { x: rect.x + rect.width / 2, y: rect.y + 10 },
      60,
    );

    await expect(boxOf(page)).toHaveCSS("opacity", "0");
    expect((await readBox(page)).points).toEqual([]);
  });

  test("does not change the box while the pointer is on it, although it lies over another point", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, overlapping);
    const [a, b] = await placesAfter(page, 3);
    await hover(page, a);
    const shown = await readBox(page);
    const rect = await boxRect(page);
    const canvas = await chartBox(page);
    // the precondition: the place of b lies inside the box of a
    expect(canvas.x + b.x).toBeGreaterThan(rect.x);
    expect(canvas.x + b.x).toBeLessThan(rect.x + rect.width);
    expect(canvas.y + b.y).toBeGreaterThan(rect.y);
    expect(canvas.y + b.y).toBeLessThan(rect.y + rect.height);

    // onto the box first (a jump: a hand is quick), then over the place of b
    await walkTo(page, a, { x: rect.x + rect.width / 2, y: rect.y + 20 }, 1);
    await page.mouse.move(canvas.x + b.x, canvas.y + b.y, { steps: 8 });
    await page.mouse.move(canvas.x + b.x + 1, canvas.y + b.y + 1);

    await expect(boxOf(page)).toHaveCSS("opacity", "1");
    expect(await readBox(page)).toEqual(shown);
    expect(shown.points[0].y).toEqual(["Passed Tests", "6"]);
  });

  test("hides the box and clears its content when the pointer leaves the box for an empty place", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, overlapping);
    const places = await placesAfter(page, 3);
    const [a] = places;
    await hover(page, a);
    const rect = await boxRect(page);
    await walkTo(
      page,
      a,
      { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 },
      1,
    );

    await moveOnChart(page, await emptyPlace(page, places));

    await expect(boxOf(page)).toHaveCSS("opacity", "0");
    expect((await readBox(page)).points).toEqual([]);
  });

  test("shows the box again with the same content when the pointer goes from the box back onto the point", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, overlapping);
    const [a] = await placesAfter(page, 3);
    await hover(page, a);
    const shown = await readBox(page);
    const rect = await boxRect(page);
    await walkTo(
      page,
      a,
      { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 },
      1,
    );
    const canvas = await chartBox(page);

    await page.mouse.move(canvas.x + a.x, canvas.y + a.y, { steps: 8 });

    await expect(boxOf(page)).toHaveCSS("opacity", "1");
    expect(await readBox(page)).toEqual(shown);
  });

  test("lets the box of a point at the right edge reach beyond the chart (known quirk: the box is not kept inside the chart)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, [
      { statements: 1, tests: passing(1, 2) },
      { statements: 8, tests: passing(2, 2) },
    ]);
    const [, right] = await placesAfter(page, 2);

    await hover(page, right);

    const rect = await boxRect(page);
    const wrap = (await wrapper(page).boundingBox())!;
    expect(rect.x + rect.width).toBeGreaterThan(wrap.x + wrap.width);
  });

  test("does not show a point which lies under the hidden box of the point hovered before it (known quirk: the invisible box keeps the pointer)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, columnOf);
    const places = await placesAfter(page, 3);
    const [lower, upper, far] = places;
    await hover(page, upper);
    await moveOnChart(page, await emptyPlace(page, places));
    await expect(boxOf(page)).toHaveCSS("opacity", "0");
    const canvas = await chartBox(page);
    const aim = { x: canvas.x + lower.x, y: canvas.y + lower.y };

    await page.mouse.move(aim.x, aim.y, { steps: 4 });

    // the empty box lies over the point, so the chart never sees the pointer
    expect(
      await boxOf(page).evaluate(
        (box, at) => box === document.elementFromPoint(at.x, at.y),
        aim,
      ),
    ).toBe(true);
    await expect(boxOf(page)).toHaveCSS("opacity", "0");
    expect((await readBox(page)).points).toEqual([]);

    // the point can be hovered once the box has gone to another point
    await hover(page, far);
    await hover(page, lower);
    expect((await readBox(page)).points[0].y).toEqual(["Passed Tests", "14"]);
  });
});
