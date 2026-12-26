import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { expectKnownDefect } from "../task/task-form-fields-helpers";
import { clickAxisStrip } from "./analysis-filter-state-helpers";
import { clickCross } from "./chart-rendering-helpers";
import {
  clickAt,
  crossesOf,
  dragAt,
  dragBetween,
  emptyNow,
  expectBlack,
  expectLines,
  middle,
  moveTo,
  openSelectable,
  placeOf,
  press,
  release,
  row,
  splitsOf,
  verticalXs,
  xStrip,
} from "./chart-selection-helpers";

const reach = 25;

/** Opens the chart of `row` with one split between the second and the third point. */
const openSplit = async (
  page: Parameters<typeof clickAxisStrip>[0],
  baseURL: string,
  request: Parameters<typeof openSelectable>[2],
  apiURL: string,
): Promise<Awaited<ReturnType<typeof openSelectable>> & { x: number }> => {
  const opened = await openSelectable(page, baseURL, request, apiURL, row);
  const x = middle(opened.geometry.circles[1].x, opened.geometry.circles[2].x);
  await clickAxisStrip(page, x);
  await expectLines(page, 1);

  return { ...opened, x };
};

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the selection of points together with the split lines", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("keeps a split line standing at the click on its label after a box was dragged in the plot (known defect: the long drag blocks the labels and the click adds a split)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openSplit(page, baseURL!, request, apiURL);
    await dragBetween(
      page,
      { index: 3, dx: -reach, dy: -reach },
      { index: 3, dx: reach, dy: reach },
    );
    await expectBlack(page, [3], 5);
    const [cross] = await crossesOf(page);

    await clickCross(page, cross);

    // the click on the label of a split should remove it
    await expectKnownDefect(
      expect
        .poll(async () => (await splitsOf(page)).length, { timeout: 1000 })
        .toBe(0),
    );
    // the blocked click was not lost: it added a split under the label
    await expectLines(page, 2);
    // a click on the label is outside the plot, so it does not touch the selection
    await expectBlack(page, [3], 5);
  });

  test("removes a split line with a click on its label and leaves the selection standing", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openSplit(page, baseURL!, request, apiURL);
    await clickAt(page, await placeOf(page, 3));
    await expectBlack(page, [3], 5);
    const [cross] = await crossesOf(page);

    await clickCross(page, cross);

    await expectLines(page, 0);
    // the labels lie in the strip below the plot, where a press starts no selection
    await expectBlack(page, [3], 5);
  });

  test("adds no split line for a box dragged in the plot, and adds the split of a drag along the strip without changing the selection", async ({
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

    await dragBetween(
      page,
      { index: 1, dx: -reach, dy: -reach },
      { index: 2, dx: reach, dy: reach },
    );
    await expectBlack(page, [1, 2], 5);
    expect(await splitsOf(page)).toHaveLength(0);

    const from = middle(geometry.circles[2].x, geometry.circles[3].x);
    await press(page, xStrip(geometry, from));
    await moveTo(page, xStrip(geometry, from + 40));
    await release(page);

    // the line is there (a drag along the strip makes two lines on one place, see the split line tests)
    await expect
      .poll(async () => (await splitsOf(page)).length)
      .toBeGreaterThan(0);
    expect(new Set(await verticalXs(page)).size).toBe(1);
    // the selection is as it was
    await expectBlack(page, [1, 2], 5);
  });

  test("selects the point of a click and adds no split line", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openSplit(page, baseURL!, request, apiURL);

    await clickAt(page, await placeOf(page, 3));

    await expectBlack(page, [3], 5);
    await expectLines(page, 1);
  });

  test("selects the points of a box dragged across a split line and leaves the line standing", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openSplit(page, baseURL!, request, apiURL);

    await dragBetween(
      page,
      { index: 1, dx: -reach, dy: -reach },
      { index: 3, dx: reach, dy: reach },
    );

    // the points 1 and 3 lie at one height, the point 2 below the box
    await expectBlack(page, [1, 3], 5);
    await expectLines(page, 1);
    expect(await splitsOf(page)).toHaveLength(1);
  });

  test("clears the selection with a click on an empty place of the plot without adding a split", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openSplit(page, baseURL!, request, apiURL);
    await clickAt(page, await placeOf(page, 3));
    await expectBlack(page, [3], 5);

    const spot = await emptyNow(page);
    await dragAt(page, spot, { x: spot.x + 3, y: spot.y + 3 });

    await expectBlack(page, [], 5);
    await expectLines(page, 1);
  });
});
