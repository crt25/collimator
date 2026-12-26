import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  addFilter,
  criteria,
  press as pressKey,
  readOut,
  thumbs,
} from "../form/form-checkbox-and-ranges-helpers";
import {
  chooseOption,
  chooseSubtask,
  subtaskClear,
} from "./analysis-page-helpers";
import { clickAxisStrip } from "./analysis-filter-state-helpers";
import {
  chartBox,
  crossesOf,
  drag,
  expectLines,
  four,
  groupHeadings,
  groupingCheckbox,
  groupsOf,
  horizontalYs,
  middle,
  namesOf,
  openSplitChart,
  overlayInk,
  plotOf,
  press,
  moveTo,
  readLines,
  release,
  splitsOf,
  toggleGrouping,
  verticalXs,
  xStrip,
  type Student,
} from "./chart-split-lines-helpers";

const names = namesOf(four);
const halves = {
  A: [names[0], names[1]],
  B: [names[2], names[3]],
};

/** Four students whose statements are 1 to 4 in the first sprite and 5 in the second one. */
const sprites: Student[] = four.map((student, index) => ({
  ...student,
  statements: undefined,
  parts: [
    { component: "Sprite1", statements: index + 1 },
    { component: "Sprite2", statements: 5 },
  ],
}));

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the split lines when the page around the chart changes", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("hides the split lines and the labels, adds none and draws no stripe while automatic grouping is on", async ({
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
    const x = middle(geometry.circles[1].x, geometry.circles[2].x);
    await clickAxisStrip(page, x);
    await expectLines(page, 1);

    await toggleGrouping(page);

    await expect(groupingCheckbox(page)).toBeChecked();
    await expectLines(page, 0);
    await clickAxisStrip(page, x + 100);
    await press(page, xStrip(geometry, x - 100));
    await moveTo(page, xStrip(geometry, x - 40));
    expect(await overlayInk(page)).toBeNull();
    await release(page);
    expect(await overlayInk(page)).toBeNull();
    await expectLines(page, 0);
  });

  test("brings the split lines of before back and lets new ones be added when automatic grouping is switched off", async ({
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
    const x = middle(geometry.circles[1].x, geometry.circles[2].x);
    await clickAxisStrip(page, x);
    await expectLines(page, 1);
    await expect.poll(() => groupsOf(page, names)).toEqual(halves);
    await toggleGrouping(page);
    await expectLines(page, 0);
    // the click and the drag of the time of automatic grouping leave nothing behind
    await clickAxisStrip(page, x + 100);

    await toggleGrouping(page);

    await expect(groupingCheckbox(page)).not.toBeChecked();
    await expectLines(page, 1);
    expect(await verticalXs(page)).toEqual([x]);
    await expect.poll(() => groupsOf(page, names)).toEqual(halves);

    await clickAxisStrip(
      page,
      middle(geometry.circles[2].x, geometry.circles[3].x),
    );

    await expectLines(page, 2);
    await expect(groupHeadings(page)).toHaveCount(3);
  });

  test("drops every split line when a criterion is chosen which the other axis does not show", async ({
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
    await clickAxisStrip(page, middle(circles[1].x, circles[2].x));
    await expectLines(page, 1);

    await chooseOption(page, "analysis-x-axis", "loop");

    await expect(groupHeadings(page)).toHaveCount(1);
    await expectLines(page, 0);
    await expect.poll(() => groupsOf(page, names)).toEqual({ A: names });
  });

  test("turns a vertical split line into a horizontal one at the same value when the axes swap", async ({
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
    await expectLines(page, 1);
    const fraction = (x - plot.left) / (plot.right - plot.left);

    // the y axis shows the criterion of the x axis from now on
    await chooseOption(page, "analysis-y-axis", "statement");

    await expect.poll(async () => (await horizontalYs(page)).length).toBe(1);
    expect(await verticalXs(page)).toEqual([]);
    const now = plotOf((await readLines(page)).lines);
    const [y] = await horizontalYs(page);
    // the statements run the same way on the other axis: the same fraction from the bottom
    expect(
      Math.abs(y - (now.bottom - fraction * (now.bottom - now.top))),
    ).toBeLessThanOrEqual(2);
    await expect(groupHeadings(page)).toHaveCount(2);
    await expect.poll(() => groupsOf(page, names)).toEqual(halves);
  });

  test("keeps the split lines and the groups when a filter is applied", async ({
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
    const x = middle(circles[1].x, circles[2].x);
    await clickAxisStrip(page, x);
    await expectLines(page, 1);
    await expect.poll(() => groupsOf(page, names)).toEqual(halves);
    const form = await addFilter(page, criteria.test);

    await pressKey(page, thumbs(form).nth(0), "ArrowRight", 3);

    await expect(readOut(form)).toHaveText("3 - 3");
    expect(await verticalXs(page)).toEqual([x]);
    await expectLines(page, 1);
    await expect.poll(() => groupsOf(page, names)).toEqual(halves);
  });

  test("keeps the split lines when a sub-task is chosen and cuts the points of the sub-task at them", async ({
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
      sprites,
    );
    const x = middle(circles[1].x, circles[2].x);
    await clickAxisStrip(page, x);
    await expectLines(page, 1);
    await expect.poll(() => groupsOf(page, names)).toEqual(halves);

    // the sprite has fewer statements: every student lies left of the line
    await chooseSubtask(page, "Sprite1");

    await expect.poll(() => groupsOf(page, names)).toEqual({ A: names });

    await subtaskClear(page).click();

    await expect.poll(() => groupsOf(page, names)).toEqual(halves);
    await expectLines(page, 1);
    expect(await verticalXs(page)).toEqual([x]);
  });

  test("keeps a split line at the same value and resizes the overlay when the window changes its size", async ({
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
    await expectLines(page, 1);
    const fraction = (x - plot.left) / (plot.right - plot.left);
    const before = await chartBox(page);
    const viewport = page.viewportSize()!;

    await page.setViewportSize({
      width: 520,
      height: viewport.height,
    });

    await expect
      .poll(async () => (await chartBox(page)).width)
      .toBeLessThan(before.width);
    await expect
      .poll(async () => {
        const [line] = await splitsOf(page);
        const now = plotOf((await readLines(page)).lines);

        return line
          ? Math.abs((line.x1 - now.left) / (now.right - now.left) - fraction)
          : 1;
      })
      .toBeLessThan(0.01);
    await expect
      .poll(() =>
        page
          .locator("canvas.canvas-split-overlay")
          .evaluate((overlay: HTMLCanvasElement) => {
            const chart = overlay.parentElement!.querySelector(
              "canvas[role='img']",
            ) as HTMLCanvasElement;

            return (
              [overlay.width, overlay.height].join("x") ===
              [chart.clientWidth, chart.clientHeight].join("x")
            );
          }),
      )
      .toBe(true);
    // a drag after the resize still adds a split (a dragged split is drawn twice, see the drag spec)
    const after = await chartBox(page);
    const geometry = {
      plot: plotOf((await readLines(page)).lines),
      circles,
      height: after.height,
    };
    await drag(
      page,
      xStrip(geometry, Math.round(geometry.plot.left + 100)),
      xStrip(geometry, Math.round(geometry.plot.left + 160)),
    );
    await expect
      .poll(async () => (await splitsOf(page)).length)
      .toBeGreaterThan(1);
    expect(await crossesOf(page)).not.toHaveLength(0);
  });
});
