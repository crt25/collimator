import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  bordersOf,
  clickAt,
  emptyNow,
  errorsDuring,
  expectBlack,
  four,
  holding,
  openSelectable,
  placeOf,
  readPicture,
  row,
} from "./chart-selection-helpers";

/** Two students at the place of the second point and one at the place of each end. */
const merged = [
  four[0],
  four[1],
  { statements: 3, tests: [true, true, false] },
  four[2],
  four[3],
];

/** Five students at the place of the second point: a bubble of radius 40. */
const crowd = [
  four[0],
  ...Array.from({ length: 5 }, () => ({
    statements: 3,
    tests: [true, true, false],
  })),
  four[2],
  four[3],
];

test.describe("/class/{id}/session/{id}/task/{id}/analysis: selecting points of the chart with a click", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("selects the point under the click and no other", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openSelectable(page, baseURL!, request, apiURL, row);
    await expectBlack(page, [], 5);

    await clickAt(page, await placeOf(page, 2));

    await expectBlack(page, [2], 5);
  });

  test("clears the selection with a click on an empty place of the plot", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openSelectable(page, baseURL!, request, apiURL, row);
    await clickAt(page, await placeOf(page, 2));
    await expectBlack(page, [2], 5);

    await clickAt(page, await emptyNow(page));

    await expectBlack(page, [], 5);
  });

  test("leaves everything unselected for a click on an empty place when nothing is selected", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openSelectable(page, baseURL!, request, apiURL, row);

    const errors = await errorsDuring(page, async () =>
      clickAt(page, await emptyNow(page)),
    );

    expect(errors).toEqual([]);
    await expect
      .poll(() => bordersOf(page))
      .toEqual(["none", "none", "none", "none", "none"]);
    await expect(page.getByTestId("analysis-chart")).toBeVisible();
  });

  test("selects a point whose centre is up to ten pixels away from the click and none further away", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openSelectable(page, baseURL!, request, apiURL, row);
    await clickAt(page, await placeOf(page, 2, 9, 9));
    await expectBlack(page, [2], 5);

    await clickAt(page, await placeOf(page, 2, -9, -9));
    await expectBlack(page, [2], 5);

    await clickAt(page, await placeOf(page, 2, 12, 0));
    await expectBlack(page, [], 5);

    await clickAt(page, await placeOf(page, 2, 0, 9));
    await expectBlack(page, [2], 5);

    await clickAt(page, await placeOf(page, 2, 0, -12));
    await expectBlack(page, [], 5);
  });

  test("selects nothing for a click on the edge of a big bubble, because only the centre of a point counts (known quirk: the radius is not looked at)", async ({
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
      crowd,
      { points: 4 },
    );
    expect(geometry.circles[1].r).toBe(40);

    // a place inside the bubble, 25 pixels from its centre
    await clickAt(page, await placeOf(page, 1, 25, 0));
    await expect
      .poll(() => bordersOf(page))
      .toEqual(["none", "none", "none", "none"]);

    await clickAt(page, await placeOf(page, 1));
    await expectBlack(page, [1], 4);
  });

  test("replaces the earlier selection with the point of a new click", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openSelectable(page, baseURL!, request, apiURL, row);
    await clickAt(page, await placeOf(page, 1));
    await expectBlack(page, [1], 5);

    await clickAt(page, await placeOf(page, 2));

    await expectBlack(page, [2], 5);
  });

  test("adds the point of a click to the selection while shift is held", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openSelectable(page, baseURL!, request, apiURL, row);
    await clickAt(page, await placeOf(page, 1));
    await expectBlack(page, [1], 5);

    await holding(page, "Shift", async () =>
      clickAt(page, await placeOf(page, 2)),
    );

    await expectBlack(page, [1, 2], 5);
  });

  test("keeps the selection when a click with shift finds no point", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openSelectable(page, baseURL!, request, apiURL, row);
    await clickAt(page, await placeOf(page, 1));
    await expectBlack(page, [1], 5);

    await holding(page, "Shift", async () =>
      clickAt(page, await emptyNow(page)),
    );

    // the click was handled: a plain click at the same place clears it
    await expectBlack(page, [1], 5);
    await clickAt(page, await emptyNow(page));
    await expectBlack(page, [], 5);
  });

  test("replaces the selection when another key than shift is held", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openSelectable(page, baseURL!, request, apiURL, row);
    await clickAt(page, await placeOf(page, 1));
    await expectBlack(page, [1], 5);

    await holding(page, "Control", async () =>
      clickAt(page, await placeOf(page, 2)),
    );
    await expectBlack(page, [2], 5);

    await holding(page, "Alt", async () =>
      clickAt(page, await placeOf(page, 3)),
    );
    await expectBlack(page, [3], 5);
  });

  test("selects a point of several students as one and draws one border around it", async ({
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
      merged,
      {
        points: 4,
      },
    );
    expect(geometry.circles.map((circle) => circle.r)).toEqual([8, 16, 8, 8]);

    await clickAt(page, await placeOf(page, 1));

    await expectBlack(page, [1], 4);
    // one point with one border: no further circle is drawn for its students
    expect((await readPicture(page)).circles).toHaveLength(4);
  });
});
