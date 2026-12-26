import { Page } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  clickLegend,
  drawnPicture,
  legendOf,
  looksOf,
  named,
  openChart,
  readPicture,
  type Student,
} from "./chart-points-helpers";
import {
  addFilter,
  chooseOption,
  criteria,
  press,
  readOut,
  removeFilter,
  thumbs,
} from "./analysis-filter-state-helpers";

/** The four kinds of student, one point each, from the left to the right. */
const kinds: Student[] = [
  { statements: 1, tests: [true] },
  { statements: 2, tests: [true, false] },
  { statements: 3, tests: [false] },
  { statements: 4, tests: [] },
];

/** Two students of one category, with 1 and 3 statements. */
const pair: Student[] = [
  { statements: 1, tests: [true] },
  { statements: 3, tests: [true] },
];

/** Narrows the filter of the statements to the students with 3 statements. */
const narrowToThree = async (page: Page): Promise<void> => {
  const form = await addFilter(page, criteria.statement);
  await press(page, thumbs(form).nth(0), "ArrowRight", 2);
  await expect(readOut(form)).toHaveText("3 - 3");
};

const struck = async (page: Page): Promise<string[]> =>
  (await readPicture(page)).legend
    .filter((entry) => entry.struck)
    .map((entry) => entry.text);

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the points and the legend under filters and clicks", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("draws the points which a filter does not match with a quarter of the opacity", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, pair);
    await expect
      .poll(async () => looksOf(await readPicture(page)))
      .toEqual(["green", "green"]);

    await narrowToThree(page);

    await expect
      .poll(async () => looksOf(await readPicture(page)))
      .toEqual(["green faded", "green"]);
    const [faded] = (await readPicture(page)).circles;
    expect(faded.fill.rgba).toBe("39,174,96,0.25");
  });

  test("fades the patterned points of every category and keeps the colours", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, kinds);
    const form = await addFilter(page, criteria.statement);
    await press(page, thumbs(form).nth(0), "ArrowRight", 2);
    await expect(readOut(form)).toHaveText("3 - 4");

    await expect
      .poll(async () => looksOf(await readPicture(page)))
      .toEqual([
        "green faded",
        "orange pattern faded",
        "red pattern",
        "purple pattern",
      ]);
  });

  test("draws the points solid again when the filter is removed", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, pair);
    await narrowToThree(page);
    await expect
      .poll(async () => looksOf(await readPicture(page)))
      .toEqual(["green faded", "green"]);

    await removeFilter(page, criteria.statement);

    await expect
      .poll(async () => looksOf(await readPicture(page)))
      .toEqual(["green", "green"]);
    expect(legendOf(await readPicture(page))).toEqual(["All tests pass"]);
  });

  test("lists a faded and a full entry of one name in the legend when a filter splits one category (known quirk: two entries with one name)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, pair);
    await expect
      .poll(async () => legendOf(await readPicture(page)))
      .toEqual(["All tests pass"]);

    await narrowToThree(page);

    await expect
      .poll(async () => legendOf(await readPicture(page)))
      .toEqual(["All tests pass", "All tests pass"]);
    const { legend } = await readPicture(page);
    expect(legend.map((entry) => named(entry.box!))).toEqual([
      "green faded",
      "green",
    ]);
  });

  test("draws students of one coordinate as a mixed point when a filter matches only one of them (known quirk: a point that is partly faded is drawn as mixed)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, pair);
    // without the statements on the axis both students are at one coordinate
    await chooseOption(page, "analysis-x-axis", "loop");
    await expect
      .poll(async () => looksOf(await readPicture(page)))
      .toEqual(["green"]);

    await narrowToThree(page);

    await expect
      .poll(async () => looksOf(await readPicture(page)))
      .toEqual(["black pattern"]);
    const picture = await readPicture(page);
    expect(picture.circles[0].r).toBe(16);
    expect(legendOf(picture)).toEqual([
      "All tests pass",
      "All tests pass",
      "Mixed",
    ]);
  });

  test("hides the points of a category with a click on its legend entry and shows them with a second click", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, kinds);
    await expect
      .poll(async () => looksOf(await readPicture(page)))
      .toHaveLength(4);
    const entry = (await readPicture(page)).legend[1];
    expect(entry.text).toBe("Some tests pass");

    await clickLegend(page, entry);

    await expect
      .poll(async () => looksOf(await readPicture(page)))
      .toEqual(["green", "red pattern", "purple pattern"]);
    expect(await struck(page)).toEqual(["Some tests pass"]);
    expect(legendOf(await readPicture(page))).toHaveLength(4);

    await clickLegend(page, (await readPicture(page)).legend[1]);

    await expect
      .poll(async () => looksOf(await readPicture(page)))
      .toEqual(["green", "orange pattern", "red pattern", "purple pattern"]);
    expect(await struck(page)).toEqual([]);
  });

  test("hides the points of every legend entry which is clicked", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, kinds);
    await drawnPicture(page);
    await expect
      .poll(async () => looksOf(await readPicture(page)))
      .toHaveLength(4);

    await clickLegend(page, (await readPicture(page)).legend[0]);
    await expect
      .poll(async () => looksOf(await readPicture(page)))
      .toHaveLength(3);
    await clickLegend(page, (await readPicture(page)).legend[3]);

    await expect
      .poll(async () => looksOf(await readPicture(page)))
      .toEqual(["orange pattern", "red pattern"]);
    expect(await struck(page)).toEqual(["All tests pass", "Without tests"]);
  });

  test("hides the faded and the full points of one name with a click on one of the two entries (known quirk: only one entry is struck through)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, pair);
    await narrowToThree(page);
    await expect
      .poll(async () => legendOf(await readPicture(page)))
      .toEqual(["All tests pass", "All tests pass"]);

    await clickLegend(page, (await readPicture(page)).legend[0]);

    await expect.poll(async () => looksOf(await readPicture(page))).toEqual([]);
    // only the entry which was clicked is struck through
    await expect.poll(async () => (await struck(page)).length).toBe(1);
  });
});
