import { Locator, Page } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  legendOf,
  named,
  looksOf,
  moveOnChart,
  openChart,
  readPicture,
  type Student,
} from "./chart-points-helpers";
import {
  chooseOption,
  groupingCheckbox,
  toggleGrouping,
} from "./analysis-page-helpers";
import { clickAxisStrip } from "./analysis-filter-state-helpers";

/** `count` students with the same program and the same tests: one coordinate. */
const same = (count: number, tests = [true]): Student[] =>
  Array.from({ length: count }, () => ({ statements: 2, tests }));

const chart = (page: Page): Locator => page.getByTestId("analysis-chart");

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the size and the merging of the points", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("draws students with the same coordinate and category as one point whose radius grows by 8 for each", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, same(2));

    await expect
      .poll(async () => (await readPicture(page)).circles.map((c) => c.r))
      .toEqual([16]);
    const [point] = (await readPicture(page)).circles;
    expect(named(point.fill)).toBe("green");

    await moveOnChart(page, point);

    await expect(chart(page)).toContainText(/Number of Students\s*2/);
  });

  test("grows the radius with every student of the point, 8 for each", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, same(4));

    await expect
      .poll(async () => (await readPicture(page)).circles.map((c) => c.r))
      .toEqual([32]);
  });

  test("stops growing the radius at 40 for five students at one point", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, same(5));

    await expect
      .poll(async () => (await readPicture(page)).circles.map((c) => c.r))
      .toEqual([40]);
  });

  test("draws six students at one point with the same radius as five, and the tooltip tells them apart", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, same(6));

    await expect
      .poll(async () => (await readPicture(page)).circles.map((c) => c.r))
      .toEqual([40]);
    const [point] = (await readPicture(page)).circles;

    await moveOnChart(page, point);

    await expect(chart(page)).toContainText(/Number of Students\s*6/);
  });

  test("draws separate points for different coordinates, each with its own radius", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, [
      { statements: 2, tests: [true] },
      { statements: 2, tests: [true] },
      { statements: 2, tests: [true, true] },
      { statements: 3, tests: [true] },
    ]);

    await expect
      .poll(async () => (await readPicture(page)).circles.length)
      .toBe(3);
    const picture = await readPicture(page);
    expect(
      picture.circles.map((circle) => circle.r).sort((p, q) => p - q),
    ).toEqual([8, 8, 16]);
    expect(
      new Set(picture.circles.map((circle) => `${circle.x}/${circle.y}`)).size,
    ).toBe(3);
  });

  test("draws students of one coordinate and different categories as one black mixed point", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, [
      { statements: 2, tests: [true] },
      { statements: 2, tests: [true, false] },
    ]);

    await expect
      .poll(async () => looksOf(await readPicture(page)))
      .toEqual(["black pattern"]);

    const picture = await readPicture(page);
    expect(picture.circles[0].r).toBe(16);
    expect(picture.circles[0].fill.rgba).toBe("0,0,0,1.00");
    expect(legendOf(picture)).toEqual([
      "All tests pass",
      "Some tests pass",
      "Mixed",
    ]);
    expect(picture.legend.map((entry) => entry.box!.rgba)).toEqual([
      "39,174,96,1.00",
      "243,156,18,1.00",
      "0,0,0,1.00",
    ]);
  });

  test("lists the categories of the merged students in the legend although no point has their colour (known quirk: the legend lists categories that no point shows)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, [
      { statements: 2, tests: [false] },
      { statements: 2, tests: [] },
    ]);
    await chooseOption(page, "analysis-y-axis", "expression");

    await expect
      .poll(async () => looksOf(await readPicture(page)))
      .toEqual(["black pattern"]);

    const picture = await readPicture(page);
    expect(legendOf(picture)).toEqual([
      "No test passes",
      "Without tests",
      "Mixed",
    ]);
  });

  test("draws a student without tests and a student whose tests all pass at one coordinate as a mixed point", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, [
      { statements: 2, tests: [true] },
      { statements: 2, tests: [] },
    ]);
    await chooseOption(page, "analysis-y-axis", "expression");

    await expect
      .poll(async () => looksOf(await readPicture(page)))
      .toEqual(["black pattern"]);

    const picture = await readPicture(page);
    expect(picture.circles[0].r).toBe(16);
    expect(legendOf(picture)).toEqual([
      "All tests pass",
      "Without tests",
      "Mixed",
    ]);
  });

  test("shows the group of the point and its students in the tooltip", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, [
      { statements: 2, tests: [true] },
    ]);
    await expect
      .poll(async () => (await readPicture(page)).circles.length)
      .toBe(1);
    const [point] = (await readPicture(page)).circles;

    await moveOnChart(page, point);

    await expect(chart(page)).toContainText(/Group\s*A/);
    await expect(chart(page)).toContainText(/Number of Students\s*1/);
  });

  test("shows the letter of the group of each point in the tooltip when a split line makes two groups", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, [
      { statements: 1, tests: [true] },
      { statements: 3, tests: [true] },
    ]);
    await expect
      .poll(async () => (await readPicture(page)).circles.length)
      .toBe(2);
    const [left, right] = (await readPicture(page)).circles;

    await clickAxisStrip(page, (left.x + right.x) / 2);

    await expect
      .poll(async () => (await readPicture(page)).texts)
      .toEqual(expect.arrayContaining(["A", "B"]));
    await moveOnChart(page, right);
    await expect(chart(page)).toContainText(/Group\s*B/);
    await expect(chart(page)).not.toContainText(/Group\s*A/);
    await moveOnChart(page, left);
    await expect(chart(page)).toContainText(/Group\s*A/);
    await expect(chart(page)).not.toContainText(/Group\s*B/);
  });

  test("draws the students of a group made automatically as one purple point sized by its members", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, [
      { statements: 2, tests: [true] },
      { statements: 3, tests: [false] },
      { statements: 4, tests: [] },
    ]);
    await expect
      .poll(async () => looksOf(await readPicture(page)))
      .toHaveLength(3);

    await toggleGrouping(page);

    await expect(groupingCheckbox(page)).toBeChecked();
    await expect
      .poll(async () => looksOf(await readPicture(page)))
      .toEqual(["purple pattern"]);
    const picture = await readPicture(page);
    expect(picture.circles[0].r).toBe(24);
    expect(legendOf(picture)).toEqual(["Automatic Group"]);
  });
});
