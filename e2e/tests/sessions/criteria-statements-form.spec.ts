import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  addFilter,
  bounds,
  chooseFrench,
  counting,
  expressionCriterion,
  filterHeading,
  limits,
  openCounts,
  press,
  putOnX,
  readOut,
  solids,
  statementCriterion,
  thumbs,
} from "./criteria-statements-helpers";

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the forms of the statement and expression filters", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("adds the statement filter with its name, its label, the range of the data and two thumbs", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openCounts(page, baseURL!, request, apiURL, [
      counting(3),
      counting(7),
      counting(9),
    ]);

    const form = await addFilter(page, statementCriterion);

    await expect(filterHeading(page, statementCriterion)).toHaveText(
      "Statement",
    );
    await expect(form.getByText("Number of statements")).toBeVisible();
    // the default range 0 to 100 is shown inside the data
    await expect(readOut(form)).toHaveText("3 - 9");
    await expect(thumbs(form)).toHaveCount(2);
    expect(await bounds(form)).toEqual([3, 9]);
    expect(await limits(form)).toEqual([3, 9]);
    await expect(page.getByTestId(expressionCriterion.form)).toHaveCount(0);
  });

  test("adds the expression filter with its name, its label, the range of the data and two thumbs", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openCounts(page, baseURL!, request, apiURL, [
      counting(4, 1),
      counting(8, 4),
      counting(9, 6),
    ]);

    const form = await addFilter(page, expressionCriterion);

    await expect(filterHeading(page, expressionCriterion)).toHaveText(
      "Expression",
    );
    await expect(form.getByText("Number of expressions")).toBeVisible();
    await expect(readOut(form)).toHaveText("1 - 6");
    await expect(thumbs(form)).toHaveCount(2);
    expect(await bounds(form)).toEqual([1, 6]);
    expect(await limits(form)).toEqual([1, 6]);
    await expect(page.getByTestId(statementCriterion.form)).toHaveCount(0);
  });

  test("writes the statement filter in French", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openCounts(page, baseURL!, request, apiURL, [counting(2)]);
    await chooseFrench(page);

    const form = await addFilter(page, statementCriterion);

    await expect(page.locator("h4")).toHaveText(["Déclaration"]);
    await expect(form.getByText("Nombre de déclarations")).toBeVisible();
    await expect(form.getByText("Number of statements")).toHaveCount(0);
  });

  test("writes the expression filter in French", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openCounts(page, baseURL!, request, apiURL, [counting(2, 1)]);
    await chooseFrench(page);

    const form = await addFilter(page, expressionCriterion);

    await expect(page.locator("h4")).toHaveText(["Expression"]);
    await expect(form.getByText("Nombre d'expressions")).toBeVisible();
    await expect(form.getByText("Number of expressions")).toHaveCount(0);
  });

  test("stops the untouched statement filter at 100, so that a solution with more statements is faded (known quirk)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openCounts(page, baseURL!, request, apiURL, [
      counting(2),
      counting(101),
    ]);
    await putOnX(page, "statement");

    const form = await addFilter(page, statementCriterion);

    // correct: the form shows 2 - 101 and both solutions match; seen: the
    // form is clamped into the data for display only
    await expect(readOut(form)).toHaveText("2 - 100");
    expect(await limits(form)).toEqual([2, 101]);
    await expect.poll(() => solids(page)).toEqual([true, false]);

    // a control: one move of the upper thumb to the end of the slider
    await press(page, thumbs(form).nth(1), "ArrowRight");

    await expect(readOut(form)).toHaveText("2 - 101");
    await expect.poll(() => solids(page)).toEqual([true, true]);
  });

  test("stops the untouched expression filter at 100, so that a solution with more expressions is faded (known quirk)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openCounts(page, baseURL!, request, apiURL, [
      counting(2, 1),
      counting(101, 101),
    ]);
    await putOnX(page, "expression");

    const form = await addFilter(page, expressionCriterion);

    await expect(readOut(form)).toHaveText("1 - 100");
    expect(await limits(form)).toEqual([1, 101]);
    await expect.poll(() => solids(page)).toEqual([true, false]);

    await press(page, thumbs(form).nth(1), "ArrowRight");

    await expect(readOut(form)).toHaveText("1 - 101");
    await expect.poll(() => solids(page)).toEqual([true, true]);
  });

  test("leaves no range to move when all solutions have the same number of statements", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openCounts(page, baseURL!, request, apiURL, [
      counting(4),
      counting(4),
    ]);

    const form = await addFilter(page, statementCriterion);
    await expect(readOut(form)).toHaveText("4 - 4");
    await press(page, thumbs(form).nth(0), "ArrowRight", 2);
    await press(page, thumbs(form).nth(1), "ArrowLeft", 2);

    await expect(readOut(form)).toHaveText("4 - 4");
    expect(await bounds(form)).toEqual([4, 4]);
    await expect(
      page.getByText(/Application error: a client-side exception/),
    ).toHaveCount(0);
    await expect.poll(() => solids(page)).toEqual([true]);
  });
});
