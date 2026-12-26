import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  addFilter,
  bounds,
  builtInCriterion,
  callStatement,
  calls,
  chooseFrench,
  chooseFunction,
  chooseSubtask,
  declaration,
  expectKnownDefect,
  filterHeading,
  flags,
  functionOptions,
  functionValue,
  limits,
  offeredFilters,
  openEntries,
  passedCriterion,
  press,
  program,
  readOut,
  removeFilter,
  simple,
  thumbs,
  times,
} from "./criteria-builtin-and-tests-helpers";

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the form of the built-in function call filter", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("adds the filter with its name, its function select, its label and the range of the data", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openEntries(page, baseURL!, request, apiURL, [
      { program: calls(...times("a", 1)) },
      { program: calls(...times("a", 2)) },
      { program: calls(...times("a", 4)) },
    ]);
    expect(await offeredFilters(page)).toContain("builtInFunctionCall");

    const form = await addFilter(page, builtInCriterion);

    await expect(filterHeading(page, builtInCriterion)).toHaveText(
      "Built-in Function Calls",
    );
    await expect(
      form.getByText("Function Name", { exact: true }),
    ).toBeVisible();
    await expect(functionValue(page)).toHaveText("Any function");
    await expect(
      form.getByText("Number of function calls", { exact: true }),
    ).toBeVisible();
    await expect(readOut(form)).toHaveText("1 - 4");
    await expect(thumbs(form)).toHaveCount(2);
    expect(await bounds(form)).toEqual([1, 4]);
    expect(await limits(form)).toEqual([1, 4]);
    expect(await offeredFilters(page)).not.toContain("builtInFunctionCall");
  });

  test("takes the lowest and the highest of the totals as the range of any function when all calls are of one function", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    // the sums of the lowest and of the highest call count of every name
    // equal the lowest and the highest total here: 1 + 2 = 3, 2 + 2 = 4
    await openEntries(page, baseURL!, request, apiURL, [
      { program: calls("a", "b", "b") },
      { program: calls("a", "a", "b", "b") },
    ]);

    const form = await addFilter(page, builtInCriterion);

    await expect(readOut(form)).toHaveText("3 - 4");
    expect(await limits(form)).toEqual([3, 4]);
  });

  test("offers a range for any function which the totals of the solutions do not reach (known defect)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    // the totals are 3 (a, a, a) and 2 (b, b)
    await openEntries(page, baseURL!, request, apiURL, [
      { program: calls("a", "a", "a") },
      { program: calls("b", "b"), tests: flags(2) },
    ]);
    const form = await addFilter(page, builtInCriterion);
    // the control: a single name has the exact range
    await chooseFunction(page, "a");
    await expect(readOut(form)).toHaveText("0 - 3");
    await chooseFunction(page, "");

    // correct: the lowest and the highest total, 2 - 3
    await expectKnownDefect(
      expect(readOut(form)).toHaveText("2 - 3", { timeout: 3000 }),
    );
    // seen: the sums over the names of the lowest (0 + 0) and highest (3 + 2) counts
    await expect(readOut(form)).toHaveText("0 - 5");
    expect(await limits(form)).toEqual([0, 5]);
  });

  test("lists any function first and then every built-in function once, without the declared ones", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openEntries(
      page,
      baseURL!,
      request,
      apiURL,
      [
        {
          program: program(
            [
              callStatement("b"),
              callStatement("a"),
              callStatement("b"),
              callStatement("g"),
            ],
            [declaration("g")],
          ),
        },
      ],
      [{ program: calls("c", "a") }],
    );
    await addFilter(page, builtInCriterion);

    expect(await functionOptions(page)).toEqual([
      "Any function",
      "b",
      "a",
      "c",
    ]);
  });

  test("follows the chosen function in the range and counts a solution which never calls it as 0", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openEntries(page, baseURL!, request, apiURL, [
      { program: calls("c") },
      { program: calls("a", "a"), tests: flags(2) },
      { program: calls("a", "a", "a", "a", "a", "b"), tests: flags(3) },
    ]);
    const form = await addFilter(page, builtInCriterion);

    await chooseFunction(page, "a");
    await expect(readOut(form)).toHaveText("0 - 5");
    expect(await limits(form)).toEqual([0, 5]);

    await chooseFunction(page, "b");
    await expect(readOut(form)).toHaveText("0 - 1");

    await chooseFunction(page, "c");
    await expect(readOut(form)).toHaveText("0 - 1");
  });

  test("keeps the range which was set when another function is chosen and clamps only what the form shows", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openEntries(page, baseURL!, request, apiURL, [
      { program: calls("a", "a", "a", "a", "a", "b") },
      { program: calls("a"), tests: flags(2) },
    ]);
    const form = await addFilter(page, builtInCriterion);
    await expect(readOut(form)).toHaveText("1 - 6");
    await press(page, thumbs(form).nth(0), "ArrowRight", 2);
    await press(page, thumbs(form).nth(1), "ArrowLeft", 2);
    await expect(readOut(form)).toHaveText("3 - 4");

    await chooseFunction(page, "b");

    await expect(readOut(form)).toHaveText("1 - 1");

    await chooseFunction(page, "");

    await expect(readOut(form)).toHaveText("3 - 4");
  });

  test("leaves no range to move when every solution has the same number of calls", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openEntries(page, baseURL!, request, apiURL, [
      { program: calls("a", "a") },
      { program: calls("a", "a"), tests: flags(2) },
      { program: calls("a", "a"), tests: flags(3) },
    ]);

    const form = await addFilter(page, builtInCriterion);

    await expect(readOut(form)).toHaveText("2 - 2");
    await chooseFunction(page, "a");
    await expect(readOut(form)).toHaveText("2 - 2");
    expect(await bounds(form)).toEqual([2, 2]);
  });

  test("starts again from any function and the whole range when the filter is removed and added again", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openEntries(page, baseURL!, request, apiURL, [
      { program: calls("a", "a", "a", "b") },
      { program: calls("a"), tests: flags(2) },
    ]);
    const form = await addFilter(page, builtInCriterion);
    await chooseFunction(page, "a");
    await expect(readOut(form)).toHaveText("1 - 3");
    await press(page, thumbs(form).nth(0), "ArrowRight");
    await expect(readOut(form)).toHaveText("2 - 3");

    await removeFilter(page, builtInCriterion);
    expect(await offeredFilters(page)).toContain("builtInFunctionCall");
    const again = await addFilter(page, builtInCriterion);

    await expect(functionValue(page)).toHaveText("Any function");
    await expect(readOut(again)).toHaveText("1 - 4");
    expect(await bounds(again)).toEqual([1, 4]);
  });

  test("changes only its own range and leaves the passed tests filter as it was", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openEntries(page, baseURL!, request, apiURL, [
      { program: calls("a"), tests: flags(1) },
      { program: calls("a", "a"), tests: flags(2) },
      { program: calls("a", "a", "a"), tests: flags(3) },
    ]);
    const passed = await addFilter(page, passedCriterion);
    const builtIn = await addFilter(page, builtInCriterion);
    await expect(readOut(passed)).toHaveText("1 - 3");
    await expect(readOut(builtIn)).toHaveText("1 - 3");

    await press(page, thumbs(builtIn).nth(0), "ArrowRight");

    await expect(readOut(builtIn)).toHaveText("2 - 3");
    await expect(readOut(passed)).toHaveText("1 - 3");
    await press(page, thumbs(passed).nth(1), "ArrowLeft");
    await expect(readOut(passed)).toHaveText("1 - 2");
    await expect(readOut(builtIn)).toHaveText("2 - 3");
  });

  test("takes the range and the functions of the chosen sub-task", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openEntries(page, baseURL!, request, apiURL, [
      {
        program: [
          simple([callStatement("x"), callStatement("x")], "first"),
          simple([callStatement("y")], "second"),
        ],
      },
    ]);
    const form = await addFilter(page, builtInCriterion);
    await expect(readOut(form)).toHaveText("3 - 3");
    expect(await functionOptions(page)).toEqual(["Any function", "x", "y"]);

    await chooseSubtask(page, "first");

    await expect(readOut(form)).toHaveText("2 - 2");
    expect(await functionOptions(page)).toEqual(["Any function", "x"]);
  });

  test("keeps a chosen function which the sub-task no longer calls, showing no name and the range 0 - 0 (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openEntries(page, baseURL!, request, apiURL, [
      {
        program: [
          simple([callStatement("x"), callStatement("x")], "first"),
          simple([callStatement("y")], "second"),
        ],
      },
    ]);
    const form = await addFilter(page, builtInCriterion);
    await chooseFunction(page, "y");
    await expect(readOut(form)).toHaveText("1 - 1");

    await chooseSubtask(page, "first");

    await expect(readOut(form)).toHaveText("0 - 0");
    await expect(functionValue(page)).toHaveText("");
    expect(await functionOptions(page)).toEqual(["Any function", "x"]);
  });

  test("writes the name and the labels of the filter in French", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openEntries(page, baseURL!, request, apiURL, [
      { program: calls("a") },
    ]);
    await chooseFrench(page);

    const form = await addFilter(page, builtInCriterion);

    await expect(page.locator("h4")).toHaveText([
      "Appels de fonctions intégrées",
    ]);
    await expect(form.getByText("Nom de la fonction")).toBeVisible();
    await expect(functionValue(page)).toHaveText("N’importe quelle fonction");
    await expect(form.getByText("Nombre d’appels de fonction")).toBeVisible();
    await expect(form.getByText("Function Name")).toHaveCount(0);
  });

  test("writes the names of both criteria in French in the filter list and in the axis lists", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openEntries(page, baseURL!, request, apiURL, [
      { program: calls("a") },
    ]);
    await chooseFrench(page);
    const names = {
      builtInFunctionCall: "Appels de fonctions intégrées",
      test: "Tests réussis",
    };

    for (const select of ["add-filter", "analysis-x-axis", "analysis-y-axis"]) {
      const trigger = page.getByTestId(select).locator("[data-part='trigger']");
      await trigger.click();
      const list = page.locator("[data-part='content'][data-state='open']");
      for (const [option, name] of Object.entries(names)) {
        await expect(list.getByTestId(`select-option-${option}`)).toHaveText(
          name,
        );
      }
      await trigger.click();
      await expect(list).toHaveCount(0);
    }
  });
});
