import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { expectKnownDefect } from "../task/task-form-fields-helpers";
import { clickAxisStrip } from "./analysis-filter-state-helpers";
import {
  chartBox,
  clickCross,
  crossesOf,
  expectLines,
  four,
  groupHeadings,
  groupsOf,
  horizontalYs,
  middle,
  moveTo,
  namesOf,
  openSplitChart,
  pointAt,
  press,
  release,
  splitsOf,
  verticalXs,
  xStrip,
} from "./chart-split-lines-helpers";
import { clickYStrip } from "./chart-rendering-helpers";

const names = namesOf(four);
const baseColour = "rgba(255, 99, 132, 0.5)";

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the delete labels of the split lines", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("removes a vertical split line, its label and its group with a click on the label", async ({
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
    await expect(groupHeadings(page)).toHaveCount(2);
    const [cross] = await crossesOf(page);

    await clickCross(page, cross);

    await expect(groupHeadings(page)).toHaveCount(1);
    await expectLines(page, 0);
    await expect.poll(() => groupsOf(page, names)).toEqual({ A: names });
  });

  test("removes a horizontal split line, its label and its group with a click on the label", async ({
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
    await clickYStrip(page, middle(circles[1].y, circles[2].y));
    await expect(groupHeadings(page)).toHaveCount(2);
    const [cross] = await crossesOf(page);
    // the label of a horizontal line sits at its left end
    expect(cross.x).toBeLessThan(circles[0].x);

    await clickCross(page, cross);

    await expect(groupHeadings(page)).toHaveCount(1);
    await expectLines(page, 0);
    await expect.poll(() => groupsOf(page, names)).toEqual({ A: names });
  });

  test("adds no split under a click on the label of a horizontal line, which lies where a click adds one", async ({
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
    await clickYStrip(page, middle(circles[0].y, circles[1].y));
    await clickYStrip(page, middle(circles[2].y, circles[3].y));
    await expectLines(page, 2);
    const [upper] = await crossesOf(page);

    await clickCross(page, upper);

    await expectLines(page, 1);
    expect(await horizontalYs(page)).toEqual([
      middle(circles[2].y, circles[3].y),
    ]);
    await expect(groupHeadings(page)).toHaveCount(2);
  });

  test("turns the label from half transparent to opaque while the mouse is on it and back when it leaves", async ({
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
    expect((await crossesOf(page))[0].colour).toBe(baseColour);
    const [cross] = await crossesOf(page);

    await pointAt(page, cross);

    await expect
      .poll(async () => (await crossesOf(page))[0].colour)
      .toBe("#ff6384");

    await pointAt(page, { x: circles[3].x - 60, y: circles[0].y + 80 });

    await expect
      .poll(async () => (await crossesOf(page))[0].colour)
      .toBe(baseColour);
  });

  test("removes a split which was made with a click with the first click on its label", async ({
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
    await clickAxisStrip(
      page,
      middle(geometry.circles[1].x, geometry.circles[2].x),
    );
    await expectLines(page, 1);
    const [cross] = await crossesOf(page);

    await clickCross(page, cross);

    await expectLines(page, 0);
  });

  test("adds a second split instead of removing the split with the first click on its label after the mouse was released outside the chart at the end of a drag (known defect: the label is blocked and the click falls through)", async ({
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
    await expectLines(page, 1);
    const [cross] = await crossesOf(page);

    await clickCross(page, cross);

    await expectKnownDefect(
      expect
        .poll(async () => (await splitsOf(page)).length, { timeout: 1000 })
        .toBe(0),
    );
    // the blocked click was not lost: it added a split on the very place of the label
    await expectLines(page, 2);
    const [at] = await verticalXs(page);
    expect(await verticalXs(page)).toEqual([at, at]);

    // the click which added it lifted the block: the next one deletes
    await clickCross(page, (await crossesOf(page))[0]);

    await expectLines(page, 1);
  });

  test("adds a second split instead of removing the split with the first click on its label after a drag inside the plot (known defect: the label is blocked and the click falls through)", async ({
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
    await clickAxisStrip(page, middle(circles[1].x, circles[2].x));
    await expectLines(page, 1);
    const start = { x: plot.right - 100, y: plot.top + 40 };
    await press(page, start);
    await moveTo(page, { x: start.x - 60, y: start.y + 100 });
    await release(page);
    const [cross] = await crossesOf(page);

    await clickCross(page, cross);

    await expectKnownDefect(
      expect
        .poll(async () => (await splitsOf(page)).length, { timeout: 1000 })
        .toBe(0),
    );
    await expectLines(page, 2);
    const [at] = await verticalXs(page);
    expect(await verticalXs(page)).toEqual([at, at]);
    await expect(groupHeadings(page)).toHaveCount(2);

    await clickCross(page, (await crossesOf(page))[0]);

    await expectLines(page, 1);
    await expect(groupHeadings(page)).toHaveCount(2);
  });

  test("lets the labels work again once a split is added with a click after the labels were blocked", async ({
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
    await clickAxisStrip(page, middle(circles[1].x, circles[2].x));
    await expectLines(page, 1);
    const start = { x: plot.right - 100, y: plot.top + 40 };
    await press(page, start);
    await moveTo(page, { x: start.x - 60, y: start.y + 100 });
    await release(page);

    await clickAxisStrip(page, middle(circles[2].x, circles[3].x));
    await expectLines(page, 2);
    const [first] = await crossesOf(page);

    await clickCross(page, first);

    await expectLines(page, 1);
    expect(await verticalXs(page)).toEqual([
      middle(circles[2].x, circles[3].x),
    ]);
  });
});
