import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { expectKnownDefect } from "../task/task-form-fields-helpers";
import {
  chartBox,
  crossesOf,
  drag,
  four,
  groupHeadings,
  groupsOf,
  horizontalYs,
  middle,
  moveTo,
  namesOf,
  openSplitChart,
  overlayInk,
  press,
  release,
  splitsOf,
  verticalXs,
  xStrip,
  yStrip,
} from "./chart-split-lines-helpers";

const names = namesOf(four);
const halves = {
  A: [names[0], names[1]],
  B: [names[2], names[3]],
};

/** The distinct places of the lines: a dragged split is there twice, see the defect test. */
const distinct = (values: number[]): number[] => [...new Set(values)];

test.describe("/class/{id}/session/{id}/task/{id}/analysis: split lines made with a drag", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("cuts at the place where the mouse is released, not where it was pressed, for a drag along the strip below the plot", async ({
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
    const { circles } = geometry;
    const from = circles[0].x + 40;
    const to = middle(circles[1].x, circles[2].x);

    await drag(page, xStrip(geometry, from), xStrip(geometry, to));

    await expect(groupHeadings(page)).toHaveCount(2);
    await expect.poll(() => groupsOf(page, names)).toEqual(halves);
    expect(distinct(await verticalXs(page))).toEqual([to]);
    expect(await horizontalYs(page)).toEqual([]);
  });

  test("cuts at the height where the mouse is released for a drag along the strip left of the plot", async ({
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
      four,
    );
    const from = circles[0].y + 40;
    const to = middle(circles[1].y, circles[2].y);

    await drag(page, yStrip(from), yStrip(to));

    await expect(groupHeadings(page)).toHaveCount(2);
    await expect.poll(() => groupsOf(page, names)).toEqual(halves);
    expect(distinct(await horizontalYs(page))).toEqual([to]);
    expect(await verticalXs(page)).toEqual([]);
  });

  test("goes up from the strip below the plot into the plot and still makes a vertical split at the place of release", async ({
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
    const { circles, plot } = geometry;
    const from = circles[1].x - 30;
    const to = middle(circles[1].x, circles[2].x);

    await drag(
      page,
      xStrip(geometry, from),
      { x: to, y: plot.top + 60 },
      { steps: 8 },
    );

    await expect(groupHeadings(page)).toHaveCount(2);
    await expect.poll(() => groupsOf(page, names)).toEqual(halves);
    // the release is in the plot, so the click which ends the drag adds nothing
    expect(await verticalXs(page)).toEqual([to]);
    expect(await horizontalYs(page)).toEqual([]);
    expect(await crossesOf(page)).toHaveLength(1);
  });

  test("adds a split only through the click for a drag shorter than twenty pixels", async ({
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
    const from = middle(geometry.circles[1].x, geometry.circles[2].x);

    await drag(page, xStrip(geometry, from), xStrip(geometry, from + 10), {
      steps: 4,
    });

    // one line, at the place of release: the drag path adds none
    await expect.poll(async () => (await splitsOf(page)).length).toBe(1);
    expect(await verticalXs(page)).toEqual([from + 10]);
    expect(await crossesOf(page)).toHaveLength(1);
    await expect(groupHeadings(page)).toHaveCount(2);
  });

  test("adds a split for a drag of five pixels along the strip and thirty up into the plot, because the longer side counts", async ({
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
    const from = middle(geometry.circles[1].x, geometry.circles[2].x);

    // 5 px along the strip but 30 px up into the plot: the longer side counts
    await drag(
      page,
      xStrip(geometry, from),
      { x: from + 5, y: plot.bottom - 30 },
      { steps: 6 },
    );

    // the drag path made a split at the release place, the click path none (release in the plot)
    await expect.poll(async () => (await splitsOf(page)).length).toBe(1);
    expect(await verticalXs(page)).toEqual([from + 5]);
  });

  test("adds the split of a long drag twice (known defect: the click which ends the drag adds a second one)", async ({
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
    const from = geometry.circles[0].x + 40;
    const to = middle(geometry.circles[1].x, geometry.circles[2].x);

    await drag(page, xStrip(geometry, from), xStrip(geometry, to));

    await expect(groupHeadings(page)).toHaveCount(2);
    await expect
      .poll(async () => (await verticalXs(page)).length)
      .toBeGreaterThan(0);
    // one gesture, one line
    await expectKnownDefect(
      expect
        .poll(async () => (await verticalXs(page)).length, { timeout: 500 })
        .toBe(1),
    );
    expect(await verticalXs(page)).toEqual([to, to]);
    expect(await crossesOf(page)).toHaveLength(2);
  });

  test("keeps the cut after one of the two labels of a dragged split is clicked (known defect: the second line of the drag stays)", async ({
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
    const to = middle(geometry.circles[1].x, geometry.circles[2].x);
    await drag(
      page,
      xStrip(geometry, geometry.circles[0].x + 40),
      xStrip(geometry, to),
    );
    await expect.poll(async () => (await crossesOf(page)).length).toBe(2);
    const [cross] = await crossesOf(page);
    const box = await chartBox(page);

    await page.mouse.click(box.x + cross.x, box.y + cross.y);

    await expect.poll(async () => (await crossesOf(page)).length).toBe(1);
    await expectKnownDefect(
      expect(groupHeadings(page)).toHaveCount(1, { timeout: 500 }),
    );
    await expect(groupHeadings(page)).toHaveCount(2);
    expect(await verticalXs(page)).toEqual([to]);
  });

  test("puts the split at the right edge of the plot when the mouse is released outside the chart, and adds no second line", async ({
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
    const box = await chartBox(page);
    const from = middle(geometry.circles[1].x, geometry.circles[2].x);

    await press(page, xStrip(geometry, from));
    await moveTo(page, xStrip(geometry, from + 40));
    await moveTo(page, xStrip(geometry, box.width + 10), 4);
    await release(page);

    await expect.poll(async () => (await splitsOf(page)).length).toBe(1);
    const [line] = await splitsOf(page);
    expect(Math.abs(line.x1 - geometry.plot.right)).toBeLessThanOrEqual(1);
    // the last student lies exactly on the line, which is the group right of it
    await expect(groupHeadings(page)).toHaveCount(2);
    await expect
      .poll(() => groupsOf(page, names))
      .toEqual({
        A: [names[0], names[1], names[2]],
        B: [names[3]],
      });
    expect(await crossesOf(page)).toHaveLength(1);
  });

  test("draws a vertical stripe of two pixels over the height of the plot at the pointer while the mouse is dragged along the strip below the plot, and clears it on release", async ({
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
    expect(await overlayInk(page)).toBeNull();
    const at = Math.round(plot.left + 200);

    await press(page, xStrip(geometry, at));
    await moveTo(page, xStrip(geometry, at + 60));

    await expect.poll(() => overlayInk(page)).not.toBeNull();
    const ink = (await overlayInk(page))!;
    // the stripe ends at the pointer, two pixels wide
    expect(Math.abs(ink.left - (at + 60 - 2))).toBeLessThanOrEqual(1);
    expect(ink.right - ink.left + 1).toBeLessThanOrEqual(3);
    expect(ink.right - ink.left + 1).toBeGreaterThanOrEqual(2);
    expect(Math.abs(ink.top - plot.top)).toBeLessThanOrEqual(1);
    expect(Math.abs(ink.bottom - plot.bottom)).toBeLessThanOrEqual(1);

    await release(page);

    await expect.poll(() => overlayInk(page)).toBeNull();
  });

  test("draws a horizontal stripe of two pixels over the width of the plot at the pointer while the mouse is dragged along the strip left of the plot", async ({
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
    const at = Math.round(plot.top + 100);

    await press(page, yStrip(at));
    await moveTo(page, yStrip(at + 60));

    await expect.poll(() => overlayInk(page)).not.toBeNull();
    const ink = (await overlayInk(page))!;
    expect(Math.abs(ink.top - (at + 60 - 2))).toBeLessThanOrEqual(1);
    expect(ink.bottom - ink.top + 1).toBeLessThanOrEqual(3);
    expect(ink.bottom - ink.top + 1).toBeGreaterThanOrEqual(2);
    expect(Math.abs(ink.left - plot.left)).toBeLessThanOrEqual(1);
    expect(Math.abs(ink.right - plot.right)).toBeLessThanOrEqual(1);

    await release(page);

    await expect.poll(() => overlayInk(page)).toBeNull();
  });

  test("draws no stripe and adds no split for a long drag which starts in the plot", async ({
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
    const start = { x: plot.right - 100, y: plot.top + 40 };

    await press(page, start);
    await moveTo(page, { x: start.x, y: start.y + 150 });

    expect(await overlayInk(page)).toBeNull();

    await release(page);

    expect(await overlayInk(page)).toBeNull();
    expect(await splitsOf(page)).toEqual([]);
    await expect(groupHeadings(page)).toHaveCount(1);
  });

  test("draws no stripe while the mouse moves over the chart without a button pressed", async ({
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
    const from = geometry.plot.left + 100;

    await moveTo(page, xStrip(geometry, from));
    await moveTo(page, xStrip(geometry, from + 100));
    await moveTo(page, yStrip(geometry.plot.top + 100));

    expect(await overlayInk(page)).toBeNull();
    expect(await splitsOf(page)).toEqual([]);
  });

  test("keeps the stripe while the pointer is outside the chart during a drag and clears it with the release there", async ({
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
    const box = await chartBox(page);
    const from = Math.round(geometry.plot.left + 200);

    await press(page, xStrip(geometry, from));
    await moveTo(page, xStrip(geometry, from + 60));
    await expect.poll(() => overlayInk(page)).not.toBeNull();
    const inside = await overlayInk(page);

    await moveTo(page, xStrip(geometry, box.width + 10), 3);
    const atEdge = await overlayInk(page);
    await moveTo(page, xStrip(geometry, box.width + 25), 3);

    // the stripe followed the pointer to the edge of the chart and stays there
    expect(atEdge).not.toBeNull();
    expect(atEdge!.left).toBeGreaterThan(inside!.left);
    expect(await overlayInk(page)).toEqual(atEdge);

    await release(page);

    await expect.poll(() => overlayInk(page)).toBeNull();
  });

  for (const button of ["right", "middle"] as const) {
    test(`adds a split for a drag along the strip with the ${button} mouse button too (known quirk: the button is not looked at)`, async ({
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
      const from = geometry.circles[0].x + 40;
      const to = middle(geometry.circles[1].x, geometry.circles[2].x);

      await drag(page, xStrip(geometry, from), xStrip(geometry, to), {
        button,
      });

      await expect(groupHeadings(page)).toHaveCount(2);
      await expect.poll(() => groupsOf(page, names)).toEqual(halves);
      // no click event follows a drag with another button: one line
      expect(await verticalXs(page)).toEqual([to]);
    });
  }
});
