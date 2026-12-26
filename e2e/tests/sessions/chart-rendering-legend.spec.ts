import { Page } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { comparisonTag } from "./analysis-page-helpers";
import { nameOf } from "./analysis-filter-state-helpers";
import {
  clickLegend,
  drawnPicture,
  legendOf,
  looksOf,
  moveOnChart,
  openChart,
  readPicture,
  type LegendEntry,
  type Student,
} from "./chart-points-helpers";

/** One student of each of the three categories, and a second one who passes all tests. */
const four: Student[] = [
  { statements: 1, tests: [true] },
  { statements: 3, tests: [true, false] },
  { statements: 5, tests: [false] },
  { statements: 5, tests: [true] },
];

const legendEntry = async (page: Page, text: string): Promise<LegendEntry> => {
  const entry = (await readPicture(page)).legend.find(
    (candidate) => candidate.text === text,
  );
  expect(entry, `legend entry ${text}`).toBeDefined();

  return entry!;
};

const struck = async (page: Page): Promise<string[]> =>
  (await readPicture(page)).legend
    .filter((entry) => entry.struck)
    .map((entry) => entry.text);

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the legend and the categories of the chart", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("lists one legend entry for each category present, on the right of the plot", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, four);
    await expect
      .poll(async () => legendOf(await drawnPicture(page)))
      .toEqual(["All tests pass", "Some tests pass", "No test passes"]);

    const picture = await readPicture(page);
    const rightmost = Math.max(...picture.circles.map((circle) => circle.x));
    for (const entry of picture.legend) {
      expect(entry.x).toBeGreaterThan(rightmost);
    }
    // one below the other, in one column
    expect(new Set(picture.legend.map((entry) => entry.x)).size).toBe(1);
    expect(picture.legend.map((entry) => entry.y)).toEqual(
      [...picture.legend.map((entry) => entry.y)].sort((a, b) => a - b),
    );
  });

  test("lists no entry for the datasets of the single points, whose names start with an underscore", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    // three points of one category: the chart holds one dataset for each point
    await openChart(page, baseURL!, request, apiURL, [
      { statements: 1, tests: [true] },
      { statements: 3, tests: [true] },
      { statements: 5, tests: [true] },
    ]);
    await expect
      .poll(async () => (await readPicture(page)).circles.length)
      .toBe(3);

    const picture = await drawnPicture(page);
    expect(legendOf(picture)).toEqual(["All tests pass"]);
    expect(picture.texts.filter((text) => text.startsWith("_"))).toEqual([]);
    expect(picture.texts.filter((text) => /pass/.test(text))).toEqual([
      "All tests pass",
    ]);
  });

  test("hides the points of the category and strikes its entry with a click on the entry", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, four);
    await expect
      .poll(async () => looksOf(await readPicture(page)))
      .toEqual(["green", "orange pattern", "red pattern", "green"]);

    await clickLegend(page, await legendEntry(page, "All tests pass"));

    await expect
      .poll(async () => looksOf(await readPicture(page)))
      .toEqual(["orange pattern", "red pattern"]);
    expect(await struck(page)).toEqual(["All tests pass"]);
    // both points of the category are gone, not only the first
    expect(legendOf(await readPicture(page))).toEqual([
      "All tests pass",
      "Some tests pass",
      "No test passes",
    ]);
  });

  test("shows the points of the category again with a second click on its entry", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, four);
    await expect
      .poll(async () => (await readPicture(page)).circles.length)
      .toBe(4);
    await clickLegend(page, await legendEntry(page, "All tests pass"));
    await expect
      .poll(async () => (await readPicture(page)).circles.length)
      .toBe(2);

    await clickLegend(page, await legendEntry(page, "All tests pass"));

    await expect
      .poll(async () => looksOf(await readPicture(page)))
      .toEqual(["green", "orange pattern", "red pattern", "green"]);
    expect(await struck(page)).toEqual([]);
  });

  test("leaves the points and the entries of the other categories as they are when one category is hidden", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, four);
    await expect
      .poll(async () => (await readPicture(page)).circles.length)
      .toBe(4);
    const before = (await readPicture(page)).circles.filter(
      (circle) => circle.fill.kind === "pattern",
    );

    await clickLegend(page, await legendEntry(page, "Some tests pass"));

    await expect
      .poll(async () => (await readPicture(page)).circles.length)
      .toBe(3);
    const after = (await readPicture(page)).circles;
    expect(after.map((circle) => [circle.x, circle.y, circle.r])).toEqual(
      [
        ...before.filter((circle) => circle.fill.rgba.startsWith("231")),
        ...(await readPicture(page)).circles.filter(
          (circle) => circle.fill.kind === "solid",
        ),
      ]
        .sort((a, b) => a.x - b.x || b.y - a.y)
        .map((circle) => [circle.x, circle.y, circle.r]),
    );
    expect(await struck(page)).toEqual(["Some tests pass"]);
    // a point of another category still shows its tooltip
    await moveOnChart(page, after[after.length - 1]);
    await expect(page.getByTestId("analysis-chart")).toContainText(
      /Number of Students\s*\d/,
    );
  });

  test("hides the black mixed point with a click on the entry Mixed", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    // one coordinate (2 statements, 1 test passed), two categories
    await openChart(page, baseURL!, request, apiURL, [
      { statements: 2, tests: [true] },
      { statements: 2, tests: [true, false] },
      { statements: 5, tests: [true] },
    ]);
    await expect
      .poll(async () => legendOf(await readPicture(page)))
      .toContain("Mixed");
    await expect
      .poll(async () => looksOf(await readPicture(page)))
      .toEqual(["black pattern", "green"]);

    await clickLegend(page, await legendEntry(page, "Mixed"));

    await expect
      .poll(async () => looksOf(await readPicture(page)))
      .toEqual(["green"]);
    expect(await struck(page)).toEqual(["Mixed"]);

    await clickLegend(page, await legendEntry(page, "Mixed"));

    await expect
      .poll(async () => looksOf(await readPicture(page)))
      .toEqual(["black pattern", "green"]);
  });

  test("shows a hidden category again when a point is selected for the comparison (known quirk: the hidden state does not survive a change of the data)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, four);
    await expect
      .poll(async () => (await readPicture(page)).circles.length)
      .toBe(4);
    await clickLegend(page, await legendEntry(page, "All tests pass"));
    await expect
      .poll(async () => looksOf(await readPicture(page)))
      .toEqual(["orange pattern", "red pattern"]);
    expect(await struck(page)).toEqual(["All tests pass"]);

    await comparisonTag(page, nameOf(1)).click();

    await expect
      .poll(async () => looksOf(await readPicture(page)))
      .toEqual(["green", "orange pattern", "red pattern", "green"]);
    expect(await struck(page)).toEqual([]);
    // the selected point is drawn with the border of the comparison
    expect((await readPicture(page)).circles[1].borderWidth).toBe(5);
  });

  test("draws the chart with an empty legend and no point when no student has been analysed", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, []);

    const picture = await drawnPicture(page);

    expect(picture.circles).toEqual([]);
    expect(picture.symbols).toEqual([]);
    expect(picture.legend).toEqual([]);
    await expect(page.getByTestId("analysis-chart")).toBeVisible();
    await expect(page.getByTestId("analysis-chart")).not.toContainText(
      /error/i,
    );
    await expect(
      page.getByTestId("analysis-chart").getByRole("img"),
    ).toBeVisible();
  });
});
