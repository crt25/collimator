import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { put } from "./chart-axes-helpers";
import {
  addFilter,
  comparisonTag,
  criteria,
  groupingCheckbox,
  nameOf,
  press as pressKey,
  readOut,
  thumbs,
  toggleGrouping,
} from "./analysis-filter-state-helpers";
import { clickLegend, looksOf } from "./chart-points-helpers";
import { referenceAnalysis } from "./analysis-page-helpers";
import {
  bordersOf,
  chartBox,
  clickAt,
  dragAt,
  dragBetween,
  emptyNow,
  errorsDuring,
  expectBlack,
  geometryNow,
  openSelectable,
  placeOf,
  readPicture,
  row,
} from "./chart-selection-helpers";

const reach = 25;

test.describe("/class/{id}/session/{id}/task/{id}/analysis: which points a selection finds and what it leaves alone", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("selects a point which a filter fades when it lies in the box", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openSelectable(page, baseURL!, request, apiURL, row);
    const form = await addFilter(page, criteria.test);
    // two or three passed tests: the points of one passed test and of none are faded
    await pressKey(page, thumbs(form).nth(0), "ArrowRight", 2);
    await expect(readOut(form)).toHaveText("2 - 3");
    await expect
      .poll(async () =>
        looksOf(await readPicture(page)).map((look) => look.includes("faded")),
      )
      .toEqual([true, false, true, false, false]);

    await dragBetween(
      page,
      { index: 2, dx: -reach, dy: -reach },
      { index: 2, dx: reach, dy: reach },
    );

    await expectBlack(page, [2], 5);
    expect(looksOf(await readPicture(page))[2]).toContain("faded");
  });

  test("selects the points of a category which the legend hides when they lie in the box (known quirk: the legend is not looked at)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { geometry } = await openSelectable(
      page,
      baseURL!,
      request,
      apiURL,
      row,
    );
    const hidden = geometry.circles[2];
    const entry = (await readPicture(page)).legend.find(
      (candidate) => candidate.text === "Some tests pass",
    )!;
    await clickLegend(page, entry);
    await expect
      .poll(async () => (await readPicture(page)).circles.length)
      .toBe(2);

    // over the place of the hidden point 2
    await dragAt(
      page,
      { x: Math.round(hidden.x) - reach, y: Math.round(hidden.y) - reach },
      { x: Math.round(hidden.x) + reach, y: Math.round(hidden.y) + reach },
    );

    // the selection draws the chart again: the category shows again and the point has the border
    await expect
      .poll(async () => (await readPicture(page)).circles.length)
      .toBe(5);
    expect(await bordersOf(page)).toEqual([
      "none",
      "none",
      "black",
      "none",
      "none",
    ]);
    expect((await readPicture(page)).legend.map((e) => e.struck)).toEqual([
      false,
      false,
      false,
    ]);
  });

  test("selects a reference solution with a click on its symbol", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openSelectable(
      page,
      baseURL!,
      request,
      apiURL,
      [
        { statements: 1, tests: [true, true] },
        { statements: 5, tests: [true, true] },
      ],
      {
        points: 2,
        references: (lesson) => [
          referenceAnalysis(lesson, { parts: [{ statements: 3 }] }),
        ],
      },
    );
    await expect
      .poll(async () => (await readPicture(page)).symbols.length)
      .toBe(1);
    const symbol = (await readPicture(page)).symbols[0];
    expect(symbol.black).toBe(0);

    await clickAt(page, {
      x: Math.round(symbol.x),
      y: Math.round(symbol.y) - 5,
    });

    await expect
      .poll(async () => (await readPicture(page)).symbols[0]?.black)
      .toBeGreaterThan(0);
  });

  test("keeps the selection on the same students when the axes are changed", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openSelectable(page, baseURL!, request, apiURL, row);
    await clickAt(page, await placeOf(page, 2));
    await expectBlack(page, [2], 5);

    await put(page, "x", "condition");

    // no student has a condition: the points lie in one column, the second and the fourth in one point
    await expect
      .poll(async () => (await bordersOf(page)).join())
      .toBe("none,black,none,none");
  });

  test("draws the border of a box selection and the yellow border of the comparison on different points, whichever is made first", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openSelectable(page, baseURL!, request, apiURL, row);
    await comparisonTag(page, nameOf(1)).click();
    await expect
      .poll(async () => (await bordersOf(page)).join())
      .toBe("none,yellow,none,none,none");

    await clickAt(page, await placeOf(page, 3));

    await expect
      .poll(async () => (await bordersOf(page)).join())
      .toBe("none,yellow,none,black,none");

    await clickAt(page, await emptyNow(page));

    await expect
      .poll(async () => (await bordersOf(page)).join())
      .toBe("none,yellow,none,none,none");
  });

  test("selects the point of the group while the automatic grouping is on", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openSelectable(page, baseURL!, request, apiURL, row);
    await toggleGrouping(page);
    await expect(groupingCheckbox(page)).toBeChecked();
    // all five students are one group: one point
    await expect
      .poll(async () => (await geometryNow(page)).circles.length)
      .toBe(1);
    expect(await bordersOf(page)).toEqual(["none"]);

    await dragBetween(
      page,
      { index: 0, dx: -reach, dy: -reach },
      { index: 0, dx: reach, dy: reach },
    );

    await expectBlack(page, [0], 1);
  });

  test("lets a click and a drag on a chart without students end without an error", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openSelectable(page, baseURL!, request, apiURL, [], { points: 0 });
    const box = await chartBox(page);

    const errors = await errorsDuring(page, async () => {
      await clickAt(page, { x: 200, y: 100 });
      await dragAt(
        page,
        { x: 150, y: 80 },
        { x: Math.min(350, box.width - 10), y: 200 },
      );
    });

    expect(errors).toEqual([]);
    expect((await readPicture(page)).circles).toHaveLength(0);
    // the page still answers: an axis can be changed
    await put(page, "x", "condition");
  });
});
