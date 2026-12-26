import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { put } from "./chart-axes-helpers";
import { addFilter, criteria } from "./analysis-filter-state-helpers";
import {
  chartBox,
  emptyNow,
  expectBlack,
  geometryNow,
  leaveChart,
  moveTo,
  nearBox,
  openSelectable,
  overlays,
  placeOf,
  press,
  release,
  row,
  selectionInk,
} from "./chart-selection-helpers";

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the rectangle which shows the box of a selection", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("draws a translucent rectangle from the press to the pointer, in each of the four directions", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openSelectable(page, baseURL!, request, apiURL, row);
    expect(await selectionInk(page)).toBeNull();
    // away from the points: the tooltip of a point under the pointer would take the events
    const start = await emptyNow(page, 70);
    await leaveChart(page);

    await press(page, start);
    const places = [
      { x: start.x + 45, y: start.y + 40 },
      { x: start.x - 45, y: start.y + 35 },
      { x: start.x - 40, y: start.y - 45 },
      { x: start.x + 50, y: start.y - 30 },
    ];

    for (const place of places) {
      await moveTo(page, place);
      await expect
        .poll(async () =>
          nearBox(await selectionInk(page), {
            left: Math.min(start.x, place.x),
            right: Math.max(start.x, place.x),
            top: Math.min(start.y, place.y),
            bottom: Math.max(start.y, place.y),
          }),
        )
        .toBe(true);
    }
    // a tenth of full black: about 26 of 255
    const ink = (await selectionInk(page))!;
    expect(ink.alpha).toBeGreaterThanOrEqual(20);
    expect(ink.alpha).toBeLessThanOrEqual(30);
    await release(page);
  });

  test("keeps the rectangle inside the plot area while the pointer is over the margins or the legend", async ({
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
    const { plot } = geometry;
    const start = await placeOf(page, 2);
    await leaveChart(page);
    await press(page, start);

    // over the legend, right of the plot, and below it
    await moveTo(page, { x: plot.right + 90, y: plot.bottom + 12 });
    await expect
      .poll(async () =>
        nearBox(await selectionInk(page), {
          left: start.x,
          right: plot.right,
          top: start.y,
          bottom: plot.bottom,
        }),
      )
      .toBe(true);

    // over the strips left of and above the plot
    await moveTo(page, { x: 4, y: 3 });
    await expect
      .poll(async () =>
        nearBox(await selectionInk(page), {
          left: plot.left,
          right: start.x,
          top: plot.top,
          bottom: start.y,
        }),
      )
      .toBe(true);
    await release(page);
  });

  test("keeps the rectangle while the pointer leaves the chart during the drag", async ({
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
    const start = await placeOf(page, 2);
    await leaveChart(page);
    await press(page, start);
    await moveTo(page, { x: start.x + 40, y: start.y + 30 });
    await expect.poll(() => selectionInk(page)).not.toBeNull();

    await moveTo(page, {
      x: geometry.plot.right + 120,
      y: geometry.height + 40,
    });

    // no pointer event of the chart came after the pointer had left it, and the leave does not clear
    expect(await selectionInk(page)).not.toBeNull();
    await release(page);
  });

  test("draws no rectangle while the mouse moves over the chart without a button pressed", async ({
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
    const box = await chartBox(page);
    await leaveChart(page);

    await page.mouse.move(box.x + 100, box.y + 100);
    await page.mouse.move(box.x + 300, box.y + 250, { steps: 8 });
    await expect(overlays(page)).toHaveCount(1);
    expect(await selectionInk(page)).toBeNull();

    await page.mouse.move(box.x + geometry.plot.right + 100, box.y + 20, {
      steps: 4,
    });
    await leaveChart(page);
    expect(await selectionInk(page)).toBeNull();
  });

  test("takes the rectangle away at the release and selects the points of the box", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openSelectable(page, baseURL!, request, apiURL, row);
    const start = await placeOf(page, 2, -25, -25);
    const end = await placeOf(page, 2, 25, 25);
    await leaveChart(page);
    await press(page, start);
    await moveTo(page, end);
    await expect.poll(() => selectionInk(page)).not.toBeNull();

    await release(page);

    await expect.poll(() => selectionInk(page)).toBeNull();
    await expectBlack(page, [2], 5);
  });

  test("keeps one overlay which lets the pointer through after the axes and the filters were changed", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openSelectable(page, baseURL!, request, apiURL, row);
    await expect(overlays(page)).toHaveCount(1);
    await expect(overlays(page)).toHaveCSS("pointer-events", "none");

    await put(page, "x", "condition");
    await expect(overlays(page)).toHaveCount(1);
    await put(page, "y", "expression");
    await expect(overlays(page)).toHaveCount(1);
    const form = await addFilter(page, criteria.test);
    await expect(form).toBeVisible();

    await expect(overlays(page)).toHaveCount(1);
    await expect(overlays(page)).toHaveCSS("pointer-events", "none");
    // the pointer reaches the chart through the overlay: the tooltip opens
    const [first] = (await geometryNow(page)).circles;
    const box = await chartBox(page);
    await leaveChart(page);
    await page.mouse.move(box.x + first.x, box.y + first.y);
    await expect(
      page.getByTestId("analysis-chart").getByText("Number of Students"),
    ).toBeVisible();
  });
});
