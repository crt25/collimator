/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  addFilter,
  addFilterTrigger,
  addFilterValue,
  appliedNames,
  criteria,
  filterHeading,
  groupingCheckbox,
  offeredFilters,
  openStudents,
  openedOptions,
  press,
  readOut,
  removeFilter,
  selectValue,
  thumbs,
  type Student,
} from "./analysis-filter-state-helpers";

/** Four students: 1 to 4 statements and 3 to 0 passed tests, one point each. */
const four: Student[] = [
  { statements: 1, tests: [true, true, true] },
  { statements: 2, tests: [true, true, false] },
  { statements: 3, tests: [true, false, false] },
  { statements: 4, tests: [false, false, false] },
];

const canonical = [
  "none",
  "condition",
  "expression",
  "customFunctionCall",
  "builtInFunctionCall",
  "functionDeclaration",
  "loop",
  "statement",
  "test",
];

const everyForm = (page: Parameters<typeof appliedNames>[0]) =>
  page.locator("[data-testid$='-filter-form']");

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the list of the chosen filters", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("starts without a filter and with the select showing the entry to add one", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openStudents(page, baseURL!, request, apiURL, four);

    await expect(addFilterValue(page)).toHaveText("Add a new filter");
    await expect(page.locator("h4")).toHaveCount(0);
    await expect(everyForm(page)).toHaveCount(0);
    await expect(groupingCheckbox(page)).not.toBeChecked();
    await expect(selectValue(page, "select-subtask")).toHaveText(
      "All sub-tasks",
    );
  });

  test("offers every criterion once, in a fixed order, with the entry to add a filter first", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openStudents(page, baseURL!, request, apiURL, four);

    await addFilterTrigger(page).click();

    await expect.poll(() => openedOptions(page)).toEqual(canonical);
    await expect(
      page.locator(
        "[data-part='content'][data-state='open'] [data-testid^='select-option-']",
      ),
    ).toHaveText([
      "Add a new filter",
      "If",
      "Expression",
      "Custom Function Calls",
      "Built-in Function Calls",
      "Function Declaration",
      "Loop",
      "Statement",
      "Passed Tests",
    ]);
  });

  test("shows the name and the form of a filter which was added, and no longer offers it", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openStudents(page, baseURL!, request, apiURL, four);

    const form = await addFilter(page, criteria.test);

    await expect(page.locator("h4")).toHaveText(["Passed Tests"]);
    await expect(form).toContainText("Number of passed tests");
    await expect(readOut(form)).toHaveText("0 - 3");
    await expect(addFilterValue(page)).toHaveText("Add a new filter");
    expect(await offeredFilters(page)).toEqual(
      canonical.filter((option) => option !== "test"),
    );
  });

  test("lists the filters in the order in which they were added", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openStudents(page, baseURL!, request, apiURL, four);

    await addFilter(page, criteria.test);
    await addFilter(page, criteria.loop);

    await expect(page.locator("h4")).toHaveText(["Passed Tests", "Loop"]);
    await expect(page.getByTestId("test-filter-form")).toBeVisible();
    await expect(page.getByTestId("loop-filter-form")).toBeVisible();

    await removeFilter(page, criteria.test);
    await removeFilter(page, criteria.loop);
    await addFilter(page, criteria.loop);
    await addFilter(page, criteria.test);

    await expect(page.locator("h4")).toHaveText(["Loop", "Passed Tests"]);
  });

  test("leaves a filter which is in use out of the offer and offers it again at its place when it is removed", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openStudents(page, baseURL!, request, apiURL, four);
    await addFilter(page, criteria.loop);

    expect(await offeredFilters(page)).toEqual(
      canonical.filter((option) => option !== "loop"),
    );

    await removeFilter(page, criteria.loop);

    expect(await offeredFilters(page)).toEqual(canonical);
  });

  test("removes the filter of the icon only and keeps the range which the other filter was given", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openStudents(page, baseURL!, request, apiURL, four);
    const passed = await addFilter(page, criteria.test);
    await addFilter(page, criteria.loop);
    await press(page, thumbs(passed).nth(0), "ArrowRight");
    await expect(readOut(passed)).toHaveText("1 - 3");

    await removeFilter(page, criteria.loop);

    await expect(page.locator("h4")).toHaveText(["Passed Tests"]);
    await expect(everyForm(page)).toHaveCount(1);
    await expect(readOut(page.getByTestId("test-filter-form"))).toHaveText(
      "1 - 3",
    );
  });

  test("removes the first filter of the list and keeps the later one with its range", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openStudents(page, baseURL!, request, apiURL, four);
    await addFilter(page, criteria.loop);
    const passed = await addFilter(page, criteria.test);
    await press(page, thumbs(passed).nth(1), "ArrowLeft");
    await expect(readOut(passed)).toHaveText("0 - 2");

    await removeFilter(page, criteria.loop);

    await expect(page.locator("h4")).toHaveText(["Passed Tests"]);
    await expect(readOut(page.getByTestId("test-filter-form"))).toHaveText(
      "0 - 2",
    );
  });

  test("starts a removed filter which is added again from the whole range of the data", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openStudents(page, baseURL!, request, apiURL, four);
    const first = await addFilter(page, criteria.test);
    await press(page, thumbs(first).nth(0), "ArrowRight", 2);
    await expect(readOut(first)).toHaveText("2 - 3");

    await removeFilter(page, criteria.test);
    const again = await addFilter(page, criteria.test);

    await expect(readOut(again)).toHaveText("0 - 3");
  });

  test("shows the range of the data for every filter and does not change it when another filter is added", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openStudents(page, baseURL!, request, apiURL, four);

    const statement = await addFilter(page, criteria.statement);
    await expect(readOut(statement)).toHaveText("1 - 4");
    const passed = await addFilter(page, criteria.test);
    await expect(readOut(passed)).toHaveText("0 - 3");
    await press(page, thumbs(passed).nth(0), "ArrowRight", 3);
    await expect(readOut(passed)).toHaveText("3 - 3");

    // the data which the other filters keep out does not narrow the range
    await expect(readOut(statement)).toHaveText("1 - 4");
    await addFilter(page, criteria.loop);
    await expect(readOut(statement)).toHaveText("1 - 4");
    await expect(readOut(passed)).toHaveText("3 - 3");
  });

  test("keeps a filter at its place and leaves the other filters alone when its range is changed", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openStudents(page, baseURL!, request, apiURL, four);
    const passed = await addFilter(page, criteria.test);
    const statement = await addFilter(page, criteria.statement);
    const loop = await addFilter(page, criteria.loop);

    await press(page, thumbs(passed).nth(0), "ArrowRight");

    await expect(readOut(passed)).toHaveText("1 - 3");
    await expect(page.locator("h4")).toHaveText([
      "Passed Tests",
      "Statement",
      "Loop",
    ]);
    await expect(readOut(statement)).toHaveText("1 - 4");
    await expect(readOut(loop)).toHaveText("0 - 0");

    await press(page, thumbs(statement).nth(1), "ArrowLeft");

    await expect(readOut(statement)).toHaveText("1 - 3");
    await expect(readOut(passed)).toHaveText("1 - 3");
    await expect(page.locator("h4")).toHaveText([
      "Passed Tests",
      "Statement",
      "Loop",
    ]);
  });

  test("keeps the select to add a filter, offering only its own entry, when every criterion is in use", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openStudents(page, baseURL!, request, apiURL, four);

    for (const option of canonical.slice(1)) {
      await addFilter(page, criteria[option]);
    }

    await expect(page.locator("h4")).toHaveText([
      "If",
      "Expression",
      "Custom Function Calls",
      "Built-in Function Calls",
      "Function Declaration",
      "Loop",
      "Statement",
      "Passed Tests",
    ]);
    await expect(everyForm(page)).toHaveCount(8);
    await expect(addFilterTrigger(page)).toBeVisible();
    expect(await offeredFilters(page)).toEqual(["none"]);
  });

  test("adds no filter when the entry to add a filter is chosen (known quirk: the entry is offered but does nothing)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openStudents(page, baseURL!, request, apiURL, four);
    await addFilter(page, criteria.test);

    await addFilterTrigger(page).click();
    await page.getByTestId("select-option-none").click();

    await expect(addFilterValue(page)).toHaveText("Add a new filter");
    await expect(page.locator("h4")).toHaveText(["Passed Tests"]);
    expect(await offeredFilters(page)).toEqual(
      canonical.filter((option) => option !== "test"),
    );
    await expect(filterHeading(page, criteria.test)).toHaveCount(1);
  });
  test("ignores a change of the range which arrives after its filter was removed", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await openStudents(page, baseURL!, request, apiURL, four);
    const form = await addFilter(page, criteria.test);
    await thumbs(form).nth(0).focus();

    // the key reaches the slider in the same task in which the cross was clicked,
    // before the page has taken the form out
    const sameTask = await page.evaluate(() => {
      const thumb = document.activeElement as HTMLElement;
      document
        .querySelector("h4 svg")!
        .dispatchEvent(new MouseEvent("click", { bubbles: true }));
      const attached = thumb.isConnected;
      thumb.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }),
      );

      return attached;
    });

    expect(sameTask).toBe(true);
    await expect(page.locator("h4")).toHaveCount(0);
    await expect(everyForm(page)).toHaveCount(0);
    await expect(addFilterValue(page)).toHaveText("Add a new filter");
    expect(await offeredFilters(page)).toEqual(canonical);
    expect(errors).toEqual([]);
  });
});
