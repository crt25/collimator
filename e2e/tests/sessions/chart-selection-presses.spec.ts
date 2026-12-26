/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { Page } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { focusUntil } from "../robustness/data-loading-helpers";
import { expectKnownDefect } from "../task/task-form-fields-helpers";
import {
  analysesBody,
  comparisonTag,
  nicknameFor,
} from "./analysis-page-helpers";
import { axisText, axisTrigger, openList } from "./chart-axes-helpers";
import { studentsOf } from "./chart-points-helpers";
import {
  bordersOf,
  chartBox,
  clickAt,
  clickElsewhere,
  emptyNow,
  expectBlack,
  geometryNow,
  leaveChart,
  moveTo,
  openSelectable,
  placeOf,
  press,
  release,
  row,
  selectionInk,
  type Student,
} from "./chart-selection-helpers";

const none = ["none", "none", "none", "none", "none"];

/** The students of `row` and one more at the place of the third point. */
const grown: Student[] = [
  ...row,
  { statements: 5, tests: [true, false, false] },
];

/** Opens the chart of `row` and keeps the way to give it another student later. */
const openRefreshable = async (
  page: Page,
  baseURL: string,
  request: Parameters<typeof openSelectable>[2],
  apiURL: string,
) => {
  const { lesson, answered } = await openSelectable(
    page,
    baseURL,
    request,
    apiURL,
    row,
  );

  /** Gives the page the six students and waits until it shows the sixth. */
  const refresh = async (): Promise<void> => {
    answered.use(analysesBody(studentsOf(lesson, grown)));
    const asked = answered.urls.length;
    await focusUntil(page, () => answered.urls.length > asked);
    await expect(comparisonTag(page, nicknameFor(1006))).toBeVisible();
  };

  return { refresh };
};

test.describe("/class/{id}/session/{id}/task/{id}/analysis: presses and releases of the selection which do not end as a plain drag", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("starts nothing visible for a click with the right or the middle mouse button on a point", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openSelectable(page, baseURL!, request, apiURL, row);
    const place = await placeOf(page, 2);

    await clickAt(page, place, { button: "right" });
    await clickAt(page, place, { button: "middle" });

    expect(await selectionInk(page)).toBeNull();
    await expect.poll(() => bordersOf(page)).toEqual(none);
  });

  test("draws the rectangle for a drag with the right mouse button too, and goes on drawing it after the release (known quirk: the button is not looked at)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openSelectable(page, baseURL!, request, apiURL, row);
    const start = await emptyNow(page, 70);
    await leaveChart(page);

    await press(page, start, "right");
    await moveTo(page, { x: start.x + 40, y: start.y + 30 });
    await expect.poll(() => selectionInk(page)).not.toBeNull();
    await release(page, "right");

    // no click follows a right button: the drag is never ended, and the next moves draw again
    await moveTo(page, { x: start.x + 60, y: start.y + 50 });
    await expect.poll(() => selectionInk(page)).not.toBeNull();
    await expect
      .poll(async () => (await selectionInk(page))?.right)
      .toBeGreaterThan(start.x + 50);
  });

  test("leaves the selection as it is for a click elsewhere on the page when no right button was pressed before", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openSelectable(page, baseURL!, request, apiURL, row);
    await clickAt(page, await placeOf(page, 2));
    await expectBlack(page, [2], 5);

    await clickElsewhere(page);

    await expectBlack(page, [2], 5);
  });

  test("changes the selection with the next click elsewhere on the page after a right click on a point (known defect: the right press leaves a click handler behind)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openSelectable(page, baseURL!, request, apiURL, row);
    await clickElsewhere(page);
    await expect.poll(() => bordersOf(page)).toEqual(none);
    const place = await placeOf(page, 2, 5, -5);

    await clickAt(page, place, { button: "right" });
    await clickElsewhere(page);

    // the right click alone changes nothing; the click on the page should not select either
    await expectKnownDefect(
      expect.poll(() => bordersOf(page), { timeout: 1000 }).toEqual(none),
    );
    // today the box from the place of the right click to the clicked place is selected
    await expect.poll(async () => (await bordersOf(page))[2]).toBe("black");
  });

  test("applies the selection when the mouse is released over a select outside the chart and does not use the select", async ({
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
    const before = await axisText(page, "x").innerText();
    const start = await placeOf(page, 1, -25, -25);
    await leaveChart(page);
    await press(page, start);
    await moveTo(page, { x: start.x + 40, y: start.y + 40 });
    await expect.poll(() => selectionInk(page)).not.toBeNull();

    // the select of the x axis lies below the chart; its middle is far right of the points 1 and 2
    const canvas = await chartBox(page);
    const trigger = (await axisTrigger(page, "x").boundingBox())!;
    await page.mouse.move(
      trigger.x + trigger.width / 2,
      trigger.y + trigger.height / 2,
      { steps: 6 },
    );
    await release(page);

    await expect.poll(() => selectionInk(page)).toBeNull();
    // the box runs from the press to the bottom of the plot, under the middle of the select
    const end = {
      x: Math.min(
        Math.max(trigger.x + trigger.width / 2 - canvas.x, geometry.plot.left),
        geometry.plot.right,
      ),
    };
    const inside = geometry.circles
      .map((circle, index) => ({ circle, index }))
      .filter(
        ({ circle, index }) =>
          index > 0 &&
          index < 4 &&
          circle.x >= start.x &&
          circle.x <= end.x &&
          circle.y >= start.y,
      )
      .map(({ index }) => index);
    expect(inside).toContain(1);
    await expect
      .poll(async () => (await bordersOf(page)).slice(1, 4))
      .toEqual(
        [1, 2, 3].map((index) => (inside.includes(index) ? "black" : "none")),
      );
    await expect(axisText(page, "x")).toHaveText(before);
    await expect(openList(page)).toHaveCount(0);
  });

  test("selects the box of a drag which the refresh of the data interrupted, and goes on drawing the rectangle after the release (known defect: the new handlers keep the drag)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { refresh } = await openRefreshable(page, baseURL!, request, apiURL);
    const start = await placeOf(page, 2, -25, -25);
    const end = await placeOf(page, 2, 25, 25);
    await leaveChart(page);
    await press(page, start);
    await moveTo(page, { x: start.x + 20, y: start.y + 20 });
    await expect.poll(() => selectionInk(page)).not.toBeNull();

    await refresh();
    await moveTo(page, end);
    await release(page);

    // the drag is ended by the release: the points of the box are selected
    await expect.poll(async () => (await bordersOf(page))[2]).toBe("black");
    // a pointer which moves over the chart afterwards must draw nothing
    await leaveChart(page);
    await moveTo(page, { x: end.x + 10, y: end.y + 10 });
    await moveTo(page, { x: end.x + 40, y: end.y + 30 });
    await expectKnownDefect(
      expect.poll(() => selectionInk(page), { timeout: 1000 }).toBeNull(),
    );
    expect(await selectionInk(page)).not.toBeNull();
    expect((await geometryNow(page)).circles).toHaveLength(5);
  });
});
