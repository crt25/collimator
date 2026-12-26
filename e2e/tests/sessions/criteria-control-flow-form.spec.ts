import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  addFilter,
  addFilterValue,
  bounds,
  chooseFrench,
  conditionCriterion,
  expectKnownDefect,
  filterHeading,
  limits,
  loopCriterion,
  mixed,
  openCounts,
  openList,
  press,
  putOnX,
  readOut,
  solids,
  thumbs,
} from "./criteria-control-flow-helpers";

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the forms of the condition and loop filters", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("adds the condition filter with its name, its label, the range of the data and two thumbs", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openCounts(page, baseURL!, request, apiURL, [
      mixed(2, 0),
      mixed(5, 0),
    ]);

    const form = await addFilter(page, conditionCriterion);

    await expect(filterHeading(page, conditionCriterion)).toHaveText("If");
    await expect(form.getByText("Number of conditions")).toBeVisible();
    await expect(readOut(form)).toHaveText("2 - 5");
    await expect(thumbs(form)).toHaveCount(2);
    expect(await bounds(form)).toEqual([2, 5]);
    expect(await limits(form)).toEqual([2, 5]);
    await expect(page.getByTestId(loopCriterion.form)).toHaveCount(0);
  });

  test("adds the loop filter with its name, its label, the range of the data and two thumbs", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openCounts(page, baseURL!, request, apiURL, [
      mixed(0, 1),
      mixed(0, 4),
    ]);

    const form = await addFilter(page, loopCriterion);

    await expect(filterHeading(page, loopCriterion)).toHaveText("Loop");
    await expect(form.getByText("Number of loops")).toBeVisible();
    await expect(readOut(form)).toHaveText("1 - 4");
    await expect(thumbs(form)).toHaveCount(2);
    expect(await bounds(form)).toEqual([1, 4]);
    expect(await limits(form)).toEqual([1, 4]);
    await expect(page.getByTestId(conditionCriterion.form)).toHaveCount(0);
  });

  test("writes the condition filter in French", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openCounts(page, baseURL!, request, apiURL, [mixed(1, 0)]);
    await chooseFrench(page);

    const form = await addFilter(page, conditionCriterion);

    await expect(page.locator("h4")).toHaveText(["Si"]);
    await expect(form.getByText("Nombre de conditions")).toBeVisible();
    await expect(form.getByText("Number of conditions")).toHaveCount(0);
  });

  test("writes the loop filter in French", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openCounts(page, baseURL!, request, apiURL, [mixed(0, 1)]);
    await chooseFrench(page);

    const form = await addFilter(page, loopCriterion);

    await expect(page.locator("h4")).toHaveText(["Boucle"]);
    await expect(form.getByText("Nombre de boucles")).toBeVisible();
    await expect(form.getByText("Number of loops")).toHaveCount(0);
  });

  test("stops the untouched condition filter at 100, so that a solution with more conditions is faded (known quirk)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openCounts(page, baseURL!, request, apiURL, [
      mixed(0, 0),
      mixed(101, 0),
    ]);
    await putOnX(page, "condition");

    const form = await addFilter(page, conditionCriterion);

    await expect(readOut(form)).toHaveText("0 - 100");
    expect(await limits(form)).toEqual([0, 101]);
    await expect.poll(() => solids(page)).toEqual([true, false]);
  });

  test("stops the untouched loop filter at 100, so that a solution with more loops is faded (known quirk)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openCounts(page, baseURL!, request, apiURL, [
      mixed(0, 0),
      mixed(0, 101),
    ]);
    await putOnX(page, "loop");

    const form = await addFilter(page, loopCriterion);

    await expect(readOut(form)).toHaveText("0 - 100");
    expect(await limits(form)).toEqual([0, 101]);
    await expect.poll(() => solids(page)).toEqual([true, false]);
  });

  test("leaves no range to move when all solutions have the same number of conditions", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openCounts(page, baseURL!, request, apiURL, [
      mixed(2, 0),
      mixed(2, 0),
    ]);

    const form = await addFilter(page, conditionCriterion);
    await expect(readOut(form)).toHaveText("2 - 2");
    await press(page, thumbs(form).nth(0), "ArrowRight", 2);
    await press(page, thumbs(form).nth(1), "ArrowLeft", 2);

    await expect(readOut(form)).toHaveText("2 - 2");
    expect(await bounds(form)).toEqual([2, 2]);
  });

  test("keeps the lower thumb of the loop filter from passing the upper one", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openCounts(page, baseURL!, request, apiURL, [
      mixed(0, 0),
      mixed(0, 1),
      mixed(0, 3),
    ]);
    const form = await addFilter(page, loopCriterion);

    await press(page, thumbs(form).nth(0), "ArrowRight", 5);

    await expect(readOut(form)).toHaveText("3 - 3");
    expect(await bounds(form)).toEqual([3, 3]);
  });

  test("keeps the lower thumb of the condition filter from passing the upper one after the upper one was moved down", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openCounts(page, baseURL!, request, apiURL, [
      mixed(0, 0),
      mixed(1, 0),
      mixed(3, 0),
    ]);
    const form = await addFilter(page, conditionCriterion);
    await press(page, thumbs(form).nth(1), "ArrowLeft");
    await expect(readOut(form)).toHaveText("0 - 2");

    await press(page, thumbs(form).nth(0), "ArrowRight", 4);

    await expect(readOut(form)).toHaveText("2 - 2");
    expect(await bounds(form)).toEqual([2, 2]);
  });

  test("breaks the page when the condition filter is added to a task which has no solution (known defect B24)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openCounts(page, baseURL!, request, apiURL, []);
    await expect(addFilterValue(page)).toHaveText("Add a new filter");

    await openList(page);
    await page
      .locator("[data-part='content'][data-state='open']")
      .getByTestId("select-option-condition")
      .click();

    // correct: the form is shown as for any other task
    await expectKnownDefect(
      expect(page.getByTestId(conditionCriterion.form)).toBeVisible({
        timeout: 3000,
      }),
    );
    // seen: the whole page is replaced by the error text of the app
    await expect(
      page.getByText(/Application error: a client-side exception/),
    ).toBeVisible();
  });
});
