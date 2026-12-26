import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  createEmptyLesson,
  openAnalysis,
  stubApps,
} from "../form/form-checkbox-and-ranges-helpers";
import {
  addFilter,
  builtInCriterion,
  calls,
  chooseFunction,
  expectKnownDefect,
  flags,
  functionOptions,
  functionValue,
  openEntries,
  press,
  putOnX,
  readOut,
  solids,
  thumbs,
} from "./criteria-builtin-and-tests-helpers";

const appError = /Application error: a client-side exception/;

test.describe("/class/{id}/session/{id}/task/{id}/analysis: function names and data the filter has to handle", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("shows only the function select and the range 0 - 0 when the task has no solution", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await stubApps(page);
    const empty = await createEmptyLesson(request, apiURL);
    await openAnalysis(
      page,
      baseURL!,
      `/class/${empty.classId}/session/${empty.sessionId}/task/${empty.taskId}/analysis`,
    );

    const form = await addFilter(page, builtInCriterion);

    await expect(readOut(form)).toHaveText("0 - 0");
    await expect(functionValue(page)).toHaveText("Any function");
    expect(await functionOptions(page)).toEqual(["Any function"]);
  });

  test("counts the calls of a function whose name has spaces by the name without them, which matches no solution (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    // the form lists the name as written (" a "), the filter counts "a"
    await openEntries(page, baseURL!, request, apiURL, [
      { program: calls("b") },
      { program: calls(" a ", " a ", "b"), tests: flags(2) },
    ]);
    await putOnX(page, "builtInFunctionCall");
    const form = await addFilter(page, builtInCriterion);
    expect(await functionOptions(page)).toEqual(["Any function", "b", " a "]);
    // the control: a name without spaces counts what the solutions call
    await chooseFunction(page, "b");
    await press(page, thumbs(form).nth(0), "ArrowRight");
    await expect(readOut(form)).toHaveText("1 - 1");
    await expect.poll(() => solids(page)).toEqual([true, true]);

    await chooseFunction(page, " a ");
    await expect(readOut(form)).toHaveText("0 - 2");
    await press(page, thumbs(form).nth(0), "ArrowRight", 2);

    await expect(readOut(form)).toHaveText("2 - 2");
    // the solution with two calls of " a " is not kept (the range holds 2)
    await expect.poll(() => solids(page)).toEqual([false, false]);
  });

  test("breaks the page when the axis of built-in calls meets a call of a function named toString (known defect)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openEntries(page, baseURL!, request, apiURL, [
      { program: calls("toString") },
    ]);
    // the control: the page is whole until the number of calls is asked for
    await expect(page.getByTestId("analysis-chart")).toBeVisible();
    await expect(page.getByText(appError)).toHaveCount(0);

    await putOnX(page, "builtInFunctionCall");

    // correct: the axis shows the call as one, as for any other name
    await expectKnownDefect(
      expect(page.getByTestId("analysis-chart")).toBeVisible({ timeout: 3000 }),
    );
    // seen: the count is NaN and the whole page is replaced by the error text
    await expect(page.getByText(appError)).toBeVisible();
  });

  test("breaks the page when the built-in filter is added for a solution which calls a function named toString (known defect)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openEntries(page, baseURL!, request, apiURL, [
      { program: calls("toString") },
    ]);
    await expect(page.getByTestId("analysis-chart")).toBeVisible();
    await expect(page.getByText(appError)).toHaveCount(0);

    await page
      .getByTestId("add-filter")
      .locator('[data-part="trigger"]')
      .click();
    await page
      .locator('[data-scope="select"][data-part="content"][data-state="open"]')
      .getByTestId(`select-option-${builtInCriterion.option}`)
      .click();

    // correct: the form shows the range of the data, 1 - 1
    await expectKnownDefect(
      expect(page.getByTestId(builtInCriterion.form)).toBeVisible({
        timeout: 3000,
      }),
    );
    // seen: the whole page is replaced by the error text
    await expect(page.getByText(appError)).toBeVisible();
  });
});
