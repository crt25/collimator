import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { clickAxisStrip } from "./analysis-filter-state-helpers";
import {
  chartBox,
  clickCross,
  cornerAbove,
  cornerBelow,
  corners,
  crossesOf,
  four,
  groupHeadings,
  groupsOf,
  horizontalYs,
  letterTexts,
  middle,
  namesOf,
  openSplitChart,
  row,
  splitsOf,
  verticalXs,
} from "./chart-split-lines-helpers";
import { clickYStrip } from "./chart-rendering-helpers";

const names = namesOf(four);

test.describe("/class/{id}/session/{id}/task/{id}/analysis: split lines made with a click", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("puts all students in one group and draws no split line before anything is clicked", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openSplitChart(page, baseURL!, request, apiURL, four);

    await expect(groupHeadings(page)).toHaveText(["Group: A"]);
    await expect.poll(() => groupsOf(page, names)).toEqual({ A: names });
    expect(await splitsOf(page)).toEqual([]);
    expect(await crossesOf(page)).toEqual([]);
    expect(await letterTexts(page)).toEqual(["A"]);
  });

  test("cuts the students left and right of a click in the strip below the plot with a vertical line", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { circles, plot } = await openSplitChart(
      page,
      baseURL!,
      request,
      apiURL,
      four,
    );
    const x = middle(circles[1].x, circles[2].x);

    await clickAxisStrip(page, x);

    await expect(groupHeadings(page)).toHaveCount(2);
    await expect
      .poll(() => groupsOf(page, names))
      .toEqual({
        A: [names[0], names[1]],
        B: [names[2], names[3]],
      });
    expect(await verticalXs(page)).toEqual([Math.round(x)]);
    expect(await horizontalYs(page)).toEqual([]);
    const [line] = await splitsOf(page);
    expect(Math.abs(line.y1 - plot.top)).toBeLessThanOrEqual(1);
    expect(Math.abs(line.y2 - plot.bottom)).toBeLessThanOrEqual(1);
  });

  test("cuts the students below and above a click in the strip left of the plot with a horizontal line", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { circles, plot } = await openSplitChart(
      page,
      baseURL!,
      request,
      apiURL,
      four,
    );
    // the circles are on a diagonal: the first two are the upper ones
    const y = middle(circles[1].y, circles[2].y);

    await clickYStrip(page, y);

    await expect(groupHeadings(page)).toHaveCount(2);
    await expect
      .poll(() => groupsOf(page, names))
      .toEqual({
        A: [names[0], names[1]],
        B: [names[2], names[3]],
      });
    expect(await horizontalYs(page)).toEqual([Math.round(y)]);
    expect(await verticalXs(page)).toEqual([]);
    const [line] = await splitsOf(page);
    expect(Math.abs(line.x1 - plot.left)).toBeLessThanOrEqual(1);
    expect(Math.abs(line.x2 - plot.right)).toBeLessThanOrEqual(1);
  });

  test("adds nothing for a click inside the plot", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { plot } = await openSplitChart(
      page,
      baseURL!,
      request,
      apiURL,
      four,
    );
    const box = await chartBox(page);

    // a place far from the diagonal on which the students lie
    await page.mouse.click(box.x + plot.right - 100, box.y + plot.top + 40);

    await expect(groupHeadings(page)).toHaveText(["Group: A"]);
    expect(await splitsOf(page)).toEqual([]);
    expect(await crossesOf(page)).toEqual([]);
  });

  test("cuts at the left edge of the plot for a click in the corner below and left of the plot, where the strip below wins over the strip on the left", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const geometry = await openSplitChart(
      page,
      baseURL!,
      request,
      apiURL,
      four,
    );
    const { plot } = geometry;
    const corner = cornerBelow(geometry);
    const box = await chartBox(page);

    await page.mouse.click(box.x + corner.x, box.y + corner.y);

    await expect.poll(async () => (await splitsOf(page)).length).toBe(1);
    const [line] = await splitsOf(page);
    // a vertical line at the left edge of the plot, not a horizontal one
    expect(line.x1).toBe(line.x2);
    expect(Math.abs(line.x1 - plot.left)).toBeLessThanOrEqual(1);
    expect(
      Math.abs(line.y2 - line.y1 - (plot.bottom - plot.top)),
    ).toBeLessThanOrEqual(2);
  });

  test("puts a student who lies exactly on a vertical line in the group right of it", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const geometry = await openSplitChart(
      page,
      baseURL!,
      request,
      apiURL,
      four,
    );
    const corner = cornerBelow(geometry);
    const box = await chartBox(page);

    // the corner below the plot is clamped to the lowest value of the x axis,
    // which is the x of the first student
    await page.mouse.click(box.x + corner.x, box.y + corner.y);

    await expect.poll(async () => (await splitsOf(page)).length).toBe(1);
    // nobody is left of the line: the group left of it is empty and has no heading
    await expect(groupHeadings(page)).toHaveText(["Group: A"]);
    await expect.poll(() => groupsOf(page, names)).toEqual({ A: names });
  });

  test("puts a student who lies exactly on a horizontal line in the group above it", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openSplitChart(page, baseURL!, request, apiURL, four);
    const box = await chartBox(page);

    // a click above the strip on the left is clamped to the highest value of the
    // y axis, which is the y of the first student
    await page.mouse.click(box.x + cornerAbove.x, box.y + cornerAbove.y);

    await expect.poll(async () => (await splitsOf(page)).length).toBe(1);
    await expect(groupHeadings(page)).toHaveCount(2);
    await expect
      .poll(() => groupsOf(page, names))
      .toEqual({
        A: [names[0]],
        B: [names[1], names[2], names[3]],
      });
    expect(await verticalXs(page)).toEqual([]);
  });

  test("makes up to four groups of a vertical and a horizontal line, lettered in the order of the students", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { circles } = await openSplitChart(
      page,
      baseURL!,
      request,
      apiURL,
      corners,
    );
    const cornerNames = namesOf(corners);
    const x = middle(circles[0].x, circles[3].x);
    const y = middle(circles[0].y, circles[3].y);

    await clickAxisStrip(page, x);
    await clickYStrip(page, y);

    await expect(groupHeadings(page)).toHaveCount(4);
    await expect
      .poll(() => groupsOf(page, cornerNames))
      .toEqual({
        A: [cornerNames[0]],
        B: [cornerNames[1]],
        C: [cornerNames[2]],
        D: [cornerNames[3]],
      });
    expect(await letterTexts(page)).toEqual(
      expect.arrayContaining(["A", "B", "C", "D"]),
    );
    expect(await letterTexts(page)).toHaveLength(4);
    expect(await verticalXs(page)).toEqual([Math.round(x)]);
    expect(await horizontalYs(page)).toEqual([Math.round(y)]);
  });

  test("gives no heading and no letter to a quarter without a student", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const three = corners.slice(0, 3);
    const { circles } = await openSplitChart(
      page,
      baseURL!,
      request,
      apiURL,
      three,
    );
    const threeNames = namesOf(three);
    const x = middle(circles[0].x, circles[2].x);
    const y = middle(circles[0].y, circles[2].y);

    await clickAxisStrip(page, x);
    await clickYStrip(page, y);

    await expect(groupHeadings(page)).toHaveCount(3);
    await expect
      .poll(() => groupsOf(page, threeNames))
      .toEqual({
        A: [threeNames[0]],
        B: [threeNames[1]],
        C: [threeNames[2]],
      });
    expect((await letterTexts(page)).sort()).toEqual(["A", "B", "C"]);
  });

  for (const order of [
    ["right", "left"],
    ["left", "right"],
  ] as const) {
    test(`makes three columns of two vertical lines made ${order[0]} one first, then the ${order[1]} one`, async ({
      page,
      baseURL,
      request,
      apiURL,
    }) => {
      const { circles } = await openSplitChart(
        page,
        baseURL!,
        request,
        apiURL,
        row,
      );
      const rowNames = namesOf(row);
      const places = {
        left: middle(circles[0].x, circles[1].x),
        right: middle(circles[1].x, circles[2].x),
      };

      await clickAxisStrip(page, places[order[0]]);
      await expect.poll(async () => (await splitsOf(page)).length).toBe(1);
      await clickAxisStrip(page, places[order[1]]);

      await expect(groupHeadings(page)).toHaveCount(3);
      await expect
        .poll(() => groupsOf(page, rowNames))
        .toEqual({
          A: [rowNames[0]],
          B: [rowNames[1]],
          C: [rowNames[2]],
        });
      expect(await verticalXs(page)).toEqual([
        Math.round(places.left),
        Math.round(places.right),
      ]);
      expect(await crossesOf(page)).toHaveLength(2);
    });
  }

  test("removes the group of a line with a click on its label and no other", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { circles } = await openSplitChart(
      page,
      baseURL!,
      request,
      apiURL,
      row,
    );
    const rowNames = namesOf(row);
    await clickAxisStrip(page, middle(circles[0].x, circles[1].x));
    await clickAxisStrip(page, middle(circles[1].x, circles[2].x));
    await expect(groupHeadings(page)).toHaveCount(3);
    const [left] = await crossesOf(page);

    await clickCross(page, left);

    await expect(groupHeadings(page)).toHaveCount(2);
    await expect
      .poll(() => groupsOf(page, rowNames))
      .toEqual({
        A: [rowNames[0], rowNames[1]],
        B: [rowNames[2]],
      });
    expect(await verticalXs(page)).toEqual([
      Math.round(middle(circles[1].x, circles[2].x)),
    ]);
  });
});
