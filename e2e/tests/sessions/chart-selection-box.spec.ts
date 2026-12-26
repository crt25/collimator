import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  clickAt,
  clickElsewhere,
  dragAt,
  dragBetween,
  emptyNow,
  expectBlack,
  geometryNow,
  holding,
  openSelectable,
  placeOf,
  row,
} from "./chart-selection-helpers";
import { cornerAbove, type Place } from "./chart-split-lines-helpers";

/** The box in which the three inner points of `row` are: 25 pixels around the points 1 and 2. */
const reach = 25;

test.describe("/class/{id}/session/{id}/task/{id}/analysis: selecting points of the chart with a box", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("selects the points inside the box and leaves a point outside unselected", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openSelectable(page, baseURL!, request, apiURL, row);

    await dragBetween(
      page,
      { index: 1, dx: -reach, dy: -reach },
      { index: 2, dx: reach, dy: reach },
    );

    await expectBlack(page, [1, 2], 5);
  });

  test("selects the same points whichever corner of the box the drag starts at", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openSelectable(page, baseURL!, request, apiURL, row);
    // the points 1 and 2 are the left upper and the right lower point of the box
    const corner = async (right: boolean, lower: boolean): Promise<Place> => {
      const { circles } = await geometryNow(page);

      return {
        x: Math.round(circles[right ? 2 : 1].x + (right ? reach : -reach)),
        y: Math.round(circles[lower ? 2 : 1].y + (lower ? reach : -reach)),
      };
    };
    const corners = [
      [
        [false, false],
        [true, true],
      ],
      [
        [true, true],
        [false, false],
      ],
      [
        [true, false],
        [false, true],
      ],
      [
        [false, true],
        [true, false],
      ],
    ] as const;

    for (const [from, to] of corners) {
      await dragAt(
        page,
        await corner(from[0], from[1]),
        await corner(to[0], to[1]),
      );
      await expectBlack(page, [1, 2], 5);

      await clickAt(page, await emptyNow(page));
      await expectBlack(page, [], 5);
    }
  });

  test("widens a box narrower than twenty pixels to twenty, around its middle", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openSelectable(page, baseURL!, request, apiURL, row);
    // a box of two pixels width and sixty pixels height, whose middle is `dx` right of the point
    const thin = async (dx: number): Promise<void> =>
      dragBetween(
        page,
        { index: 2, dx: dx - 1, dy: -30 },
        { index: 2, dx: dx + 1, dy: 30 },
      );

    await thin(8);
    await expectBlack(page, [2], 5);
    await clickAt(page, await emptyNow(page));

    await thin(-8);
    await expectBlack(page, [2], 5);
    await clickAt(page, await emptyNow(page));

    await thin(12);
    await expectBlack(page, [], 5);

    await thin(-12);
    await expectBlack(page, [], 5);
  });

  test("widens a box lower than twenty pixels to twenty in the other direction too", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openSelectable(page, baseURL!, request, apiURL, row);
    const flat = async (dy: number): Promise<void> =>
      dragBetween(
        page,
        { index: 2, dx: -30, dy: dy - 1 },
        { index: 2, dx: 30, dy: dy + 1 },
      );

    await flat(8);
    await expectBlack(page, [2], 5);
    await clickAt(page, await emptyNow(page));

    await flat(-8);
    await expectBlack(page, [2], 5);
    await clickAt(page, await emptyNow(page));

    await flat(12);
    await expectBlack(page, [], 5);
  });

  test("widens only the narrow side of a box", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openSelectable(page, baseURL!, request, apiURL, row);

    // a box of two pixels width whose long side lies below the point: only the width is widened
    await dragBetween(
      page,
      { index: 2, dx: 7, dy: 15 },
      { index: 2, dx: 9, dy: 75 },
    );

    await expectBlack(page, [], 5);
  });

  test("selects the points between the start and the plot edge when the mouse is released over the legend or outside the chart", async ({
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
    const start = await placeOf(page, 1, -reach, -reach);

    // over the legend, right of the plot area
    await dragAt(page, start, {
      x: geometry.plot.right + 80,
      y: geometry.plot.bottom - 20,
    });
    await expectBlack(page, [1, 2, 3], 5);
    await clickAt(page, await emptyNow(page));
    await expectBlack(page, [], 5);

    // outside the canvas, over the page below it
    await dragAt(page, start, {
      x: geometry.plot.right + 150,
      y: geometry.height + 30,
    });
    await expectBlack(page, [1, 2, 3], 5);
    await clickAt(page, await emptyNow(page));

    // released on the edge of the plot: the same points
    await dragAt(page, start, {
      x: geometry.plot.right,
      y: geometry.plot.bottom,
    });
    await expectBlack(page, [1, 2, 3], 5);
  });

  test("starts no selection with a press outside the plot area and keeps the selection at the next click elsewhere", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openSelectable(page, baseURL!, request, apiURL, row);
    await clickAt(page, await placeOf(page, 2));
    await expectBlack(page, [2], 5);

    // above the plot, where no strip of a split line lies
    await dragAt(page, cornerAbove, {
      x: cornerAbove.x + 30,
      y: cornerAbove.y,
    });
    await clickElsewhere(page);
    await clickAt(page, cornerAbove);

    await expectBlack(page, [2], 5);
    await clickAt(page, await emptyNow(page));
    await expectBlack(page, [], 5);
  });

  test("lets a box drag with shift add the points of the box to the selection", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openSelectable(page, baseURL!, request, apiURL, row);
    await clickAt(page, await placeOf(page, 1));
    await expectBlack(page, [1], 5);

    await holding(page, "Shift", () =>
      dragBetween(
        page,
        { index: 3, dx: -reach, dy: -reach },
        { index: 3, dx: reach, dy: reach },
      ),
    );

    await expectBlack(page, [1, 3], 5);
    expect((await geometryNow(page)).circles).toHaveLength(5);
  });
});
