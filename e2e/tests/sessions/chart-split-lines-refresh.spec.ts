/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { Page } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { focusUntil } from "../robustness/data-loading-helpers";
import {
  analysesBody,
  comparisonTag,
  nicknameFor,
} from "./analysis-page-helpers";
import { clickAxisStrip } from "./analysis-filter-state-helpers";
import { openChart, studentsOf } from "./chart-points-helpers";
import {
  crossesOf,
  expectLines,
  four,
  groupHeadings,
  middle,
  moveTo,
  overlayInk,
  press,
  release,
  splitsOf,
  verticalXs,
  xStrip,
  type Geometry,
} from "./chart-split-lines-helpers";
import {
  chartBox,
  plotOf,
  readLines,
  readPicture,
  recordLines,
} from "./chart-rendering-helpers";

/** The students of `four` and one more at the place of the third one. */
const grown = [...four, { statements: 3, tests: [true, false, false] }];

/** Opens the chart and keeps the way to give it other data later. */
const openRefreshable = async (
  page: Page,
  baseURL: string,
  request: Parameters<typeof openChart>[2],
  apiURL: string,
) => {
  await recordLines(page);
  const { lesson, answered } = await openChart(
    page,
    baseURL,
    request,
    apiURL,
    four,
  );
  await expect
    .poll(async () => (await readPicture(page)).circles.length)
    .toBe(four.length);
  const box = await chartBox(page);
  const geometry: Geometry = {
    plot: plotOf((await readLines(page)).lines),
    circles: [...(await readPicture(page)).circles].sort((a, b) => a.x - b.x),
    height: box.height,
  };

  /** Gives the page the five students and waits until it shows the fifth. */
  const refresh = async (): Promise<void> => {
    answered.use(analysesBody(studentsOf(lesson, grown)));
    const asked = answered.urls.length;
    await focusUntil(page, () => answered.urls.length > asked);
    await expect(comparisonTag(page, nicknameFor(1005))).toBeVisible();
  };

  return { geometry, refresh };
};

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the split lines when the data of the chart are refreshed", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("adds exactly one split line for a click after the chart was refreshed with new data", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { geometry, refresh } = await openRefreshable(
      page,
      baseURL!,
      request,
      apiURL,
    );
    await refresh();
    const x = middle(geometry.circles[1].x, geometry.circles[2].x);

    await clickAxisStrip(page, x);

    await expectLines(page, 1);
    expect(await verticalXs(page)).toEqual([x]);
    await expect(groupHeadings(page)).toHaveCount(2);
  });

  test("keeps the split lines which were made before the chart was refreshed", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { geometry, refresh } = await openRefreshable(
      page,
      baseURL!,
      request,
      apiURL,
    );
    const x = middle(geometry.circles[1].x, geometry.circles[2].x);
    await clickAxisStrip(page, x);
    await expectLines(page, 1);

    await refresh();

    await expectLines(page, 1);
    expect(await verticalXs(page)).toEqual([x]);
    expect(await crossesOf(page)).toHaveLength(1);
  });

  test("loses the stripe of a drag when the chart is refreshed during the drag, and adds the split of the release only once (known quirk: the drag in progress is dropped by the refresh)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { geometry, refresh } = await openRefreshable(
      page,
      baseURL!,
      request,
      apiURL,
    );
    const from = geometry.circles[0].x + 40;
    const to = middle(geometry.circles[1].x, geometry.circles[2].x);
    await press(page, xStrip(geometry, from));
    await moveTo(page, xStrip(geometry, from + 30));
    await expect.poll(() => overlayInk(page)).not.toBeNull();

    await refresh();
    await moveTo(page, xStrip(geometry, to));

    // the stripe does not follow the pointer any more
    await expect.poll(() => overlayInk(page)).toBeNull();
    await release(page);

    // the drag adds nothing: the line of the click which ends it is the only one
    await expect.poll(async () => (await splitsOf(page)).length).toBe(1);
    expect(await verticalXs(page)).toEqual([to]);
    await expect(groupHeadings(page)).toHaveCount(2);
  });
});
