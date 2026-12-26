import { Page } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  addFilter,
  chooseOption,
  chooseSubtask,
  criteria,
  filterHeading,
  groupHeadings,
  groupingCheckbox,
  looks,
  nameOf,
  openStudents,
  press,
  readOut,
  removeFilter,
  tagNames,
  thumbs,
  toggleGrouping,
  type Student,
} from "./analysis-filter-state-helpers";

/** Four students: 1 to 4 statements and 3 to 0 passed tests, one point each. */
const four: Student[] = [
  { statements: 1, tests: [true, true, true] },
  { statements: 2, tests: [true, true, false] },
  { statements: 3, tests: [true, false, false] },
  { statements: 4, tests: [false, false, false] },
];

const names = (...indexes: number[]): string[] =>
  indexes.map((index) => nameOf(index));

/** Which of the points, from the left to the right, are drawn solid. */
const solids = async (page: Page): Promise<boolean[]> =>
  (await looks(page)).map(({ solid }) => solid);

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the points and the groups under the chosen filters", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("fades the points which a filter does not match and draws the others solid, with all students still listed", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openStudents(page, baseURL!, request, apiURL, four);
    await expect
      .poll(() => solids(page), { message: "before the filter" })
      .toEqual([true, true, true, true]);
    const form = await addFilter(page, criteria.test);

    await press(page, thumbs(form).nth(0), "ArrowRight", 3);

    await expect(readOut(form)).toHaveText("3 - 3");
    await expect
      .poll(() => solids(page), { message: "narrowed" })
      .toEqual([true, false, false, false]);
    await expect.poll(() => tagNames(page)).toEqual(names(0, 1, 2, 3));
  });

  test("draws the points solid again after the range is widened and after the filter is removed", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openStudents(page, baseURL!, request, apiURL, four);
    const form = await addFilter(page, criteria.test);
    await press(page, thumbs(form).nth(0), "ArrowRight", 3);
    await expect
      .poll(() => solids(page), { message: "narrowed" })
      .toEqual([true, false, false, false]);

    await press(page, thumbs(form).nth(0), "ArrowLeft", 2);

    await expect(readOut(form)).toHaveText("1 - 3");
    await expect
      .poll(() => solids(page), { message: "widened" })
      .toEqual([true, true, true, false]);

    await removeFilter(page, criteria.test);

    await expect
      .poll(() => solids(page), { message: "removed" })
      .toEqual([true, true, true, true]);
  });

  test("draws a point solid only when every filter matches it", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openStudents(page, baseURL!, request, apiURL, four);
    const passed = await addFilter(page, criteria.test);
    await press(page, thumbs(passed).nth(0), "ArrowRight");
    await expect(readOut(passed)).toHaveText("1 - 3");
    await expect
      .poll(() => solids(page), { message: "passed tests alone" })
      .toEqual([true, true, true, false]);

    const statement = await addFilter(page, criteria.statement);
    await expect(readOut(statement)).toHaveText("1 - 4");
    await press(page, thumbs(statement).nth(0), "ArrowRight");

    await expect(readOut(statement)).toHaveText("2 - 4");
    await expect
      .poll(() => solids(page), { message: "both filters" })
      .toEqual([false, true, true, false]);

    await removeFilter(page, criteria.test);

    await expect
      .poll(() => solids(page), { message: "statements alone" })
      .toEqual([false, true, true, true]);
  });

  test("groups only the students which match the filters when the groups are made automatically", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openStudents(page, baseURL!, request, apiURL, four);
    const form = await addFilter(page, criteria.test);
    await press(page, thumbs(form).nth(0), "ArrowRight", 2);
    await expect(readOut(form)).toHaveText("2 - 3");
    // the groups made by hand keep every student and fade the others
    await expect.poll(() => tagNames(page)).toEqual(names(0, 1, 2, 3));

    await toggleGrouping(page);

    await expect(groupingCheckbox(page)).toBeChecked();
    await expect.poll(() => tagNames(page)).toEqual(names(0, 1));
    await expect(groupHeadings(page)).toHaveText(["Group: A"]);
  });

  test("lists every student again and keeps the filters when the automatic grouping is switched off", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openStudents(page, baseURL!, request, apiURL, four);
    const form = await addFilter(page, criteria.test);
    await press(page, thumbs(form).nth(0), "ArrowRight", 2);
    await toggleGrouping(page);
    await expect.poll(() => tagNames(page)).toEqual(names(0, 1));

    await toggleGrouping(page);

    await expect(groupingCheckbox(page)).not.toBeChecked();
    await expect.poll(() => tagNames(page)).toEqual(names(0, 1, 2, 3));
    await expect(filterHeading(page, criteria.test)).toHaveCount(1);
    await expect(readOut(page.getByTestId("test-filter-form"))).toHaveText(
      "2 - 3",
    );
    await expect
      .poll(() => solids(page), { message: "faded again" })
      .toEqual([true, true, false, false]);
  });

  test("shows no group and no student, without an error, when no analysis matches the filters of the automatic groups", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openStudents(page, baseURL!, request, apiURL, four);
    const passed = await addFilter(page, criteria.test);
    await press(page, thumbs(passed).nth(0), "ArrowRight", 3);
    const statement = await addFilter(page, criteria.statement);
    await press(page, thumbs(statement).nth(0), "ArrowRight", 3);
    await expect(readOut(passed)).toHaveText("3 - 3");
    await expect(readOut(statement)).toHaveText("4 - 4");
    await expect
      .poll(() => solids(page), { message: "nothing matches" })
      .toEqual([false, false, false, false]);

    await toggleGrouping(page);

    await expect(groupingCheckbox(page)).toBeChecked();
    await expect(groupHeadings(page)).toHaveCount(0);
    await expect.poll(() => tagNames(page)).toEqual([]);
    await expect(page.getByTestId("analysis-chart")).toBeVisible();
    await expect(page.getByText("Application error")).toHaveCount(0);

    await toggleGrouping(page);

    await expect.poll(() => tagNames(page)).toEqual(names(0, 1, 2, 3));
  });

  test("keeps the filters, and their ranges, when the axis is changed or a sub-task is chosen", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openStudents(page, baseURL!, request, apiURL, [
      {
        statements: 0,
        parts: [
          { component: "Sprite1", statements: 2 },
          { component: "Sprite2", statements: 5 },
        ],
        tests: [true, true],
      },
      {
        statements: 0,
        parts: [
          { component: "Sprite1", statements: 4 },
          { component: "Sprite2", statements: 1 },
        ],
        tests: [false, false],
      },
    ]);
    const form = await addFilter(page, criteria.test);
    await press(page, thumbs(form).nth(0), "ArrowRight");
    await expect(readOut(form)).toHaveText("1 - 2");

    await chooseOption(page, "analysis-x-axis", "loop");

    await expect(filterHeading(page, criteria.test)).toHaveCount(1);
    await expect(readOut(page.getByTestId("test-filter-form"))).toHaveText(
      "1 - 2",
    );

    await chooseSubtask(page, "Sprite1");

    await expect(filterHeading(page, criteria.test)).toHaveCount(1);
    await expect(readOut(page.getByTestId("test-filter-form"))).toHaveText(
      "1 - 2",
    );
  });

  test("works out the range of a filter again from the analyses of the chosen sub-task", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openStudents(page, baseURL!, request, apiURL, [
      {
        statements: 0,
        parts: [
          { component: "Sprite1", statements: 2 },
          { component: "Sprite2", statements: 5 },
        ],
      },
      {
        statements: 0,
        parts: [
          { component: "Sprite1", statements: 4 },
          { component: "Sprite2", statements: 1 },
        ],
      },
    ]);
    const form = await addFilter(page, criteria.statement);
    await expect(readOut(form)).toHaveText("5 - 7");

    await chooseSubtask(page, "Sprite1");

    await expect(readOut(form)).toHaveText("2 - 4");

    await chooseSubtask(page, "Sprite2");

    await expect(readOut(form)).toHaveText("1 - 5");
  });
});
