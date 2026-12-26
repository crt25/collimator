import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  addFilter,
  chooseOption,
  counting,
  expressionCriterion,
  filterHeading,
  limits,
  offeredFilters,
  openCounts,
  press,
  putOnX,
  putOnY,
  readOut,
  referenceSolid,
  removeFilter,
  solids,
  statementCriterion,
  thumbs,
} from "./criteria-statements-helpers";

// the chart shows one point for every solution when the solutions differ in
// the number on the x axis: the points are read from the left to the right

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the solutions which match the statement and expression filters", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("draws every solution solid while the filter is untouched, the reference solutions too", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openCounts(
      page,
      baseURL!,
      request,
      apiURL,
      [counting(3), counting(7), counting(10)],
      [counting(5)],
    );
    const form = await addFilter(page, statementCriterion);

    await expect.poll(() => solids(page)).toEqual([true, true, true]);
    expect(await referenceSolid(page, [3, 7], 5)).toBe(true);

    // a control: the reference solution is faded when it is outside the range
    await press(page, thumbs(form).nth(0), "ArrowRight", 6);

    await expect(readOut(form)).toHaveText("9 - 10");
    await expect.poll(() => referenceSolid(page, [3, 7], 5)).toBe(false);
  });

  test("fades the solutions with fewer statements when the lower end is moved up, and shows the range", async ({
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
    await expect.poll(() => solids(page)).toEqual([true, true, true]);

    await press(page, thumbs(form).nth(0), "ArrowRight");

    await expect(readOut(form)).toHaveText("4 - 9");
    await expect.poll(() => solids(page)).toEqual([false, true, true]);

    await press(page, thumbs(form).nth(0), "ArrowRight", 4);

    await expect(readOut(form)).toHaveText("8 - 9");
    await expect.poll(() => solids(page)).toEqual([false, false, true]);
  });

  test("fades the solutions with more statements when the upper end is moved down, and shows the range", async ({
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
    await expect.poll(() => solids(page)).toEqual([true, true, true]);

    await press(page, thumbs(form).nth(1), "ArrowLeft");

    await expect(readOut(form)).toHaveText("3 - 8");
    await expect.poll(() => solids(page)).toEqual([true, true, false]);

    await press(page, thumbs(form).nth(1), "ArrowLeft", 4);

    await expect(readOut(form)).toHaveText("3 - 4");
    await expect.poll(() => solids(page)).toEqual([true, false, false]);
  });

  test("keeps a solution whose count is exactly the lower or the upper end of the range", async ({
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

    // the lower end on the middle count: the middle and the highest stay
    await press(page, thumbs(form).nth(0), "ArrowRight", 4);

    await expect(readOut(form)).toHaveText("7 - 9");
    await expect.poll(() => solids(page)).toEqual([false, true, true]);

    // the upper end on the middle count: only the middle stays
    await press(page, thumbs(form).nth(1), "ArrowLeft", 2);

    await expect(readOut(form)).toHaveText("7 - 7");
    await expect.poll(() => solids(page)).toEqual([false, true, false]);
  });

  test("fades every solution when no count lies inside the range", async ({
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

    await press(page, thumbs(form).nth(0), "ArrowRight", 1);
    await press(page, thumbs(form).nth(1), "ArrowLeft", 3);

    await expect(readOut(form)).toHaveText("4 - 6");
    await expect.poll(() => solids(page)).toEqual([false, false, false]);
  });

  test("keeps the limits of the slider while the filter fades solutions", async ({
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

    await press(page, thumbs(form).nth(0), "ArrowRight", 4);
    await press(page, thumbs(form).nth(1), "ArrowLeft", 2);

    await expect(readOut(form)).toHaveText("7 - 7");
    await expect.poll(() => solids(page)).toEqual([false, true, false]);
    expect(await limits(form)).toEqual([3, 9]);
  });

  test("fades the solutions with fewer expressions when the lower end is moved up, and shows the range", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openCounts(page, baseURL!, request, apiURL, [
      counting(9, 2),
      counting(9, 5),
      counting(9, 8),
    ]);
    await putOnX(page, "expression");
    const form = await addFilter(page, expressionCriterion);
    await expect.poll(() => solids(page)).toEqual([true, true, true]);

    await press(page, thumbs(form).nth(0), "ArrowRight");

    await expect(readOut(form)).toHaveText("3 - 8");
    await expect.poll(() => solids(page)).toEqual([false, true, true]);
  });

  test("fades the solutions with more expressions when the upper end is moved down, and shows the range", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openCounts(page, baseURL!, request, apiURL, [
      counting(9, 2),
      counting(9, 5),
      counting(9, 8),
    ]);
    await putOnX(page, "expression");
    const form = await addFilter(page, expressionCriterion);
    await expect.poll(() => solids(page)).toEqual([true, true, true]);

    await press(page, thumbs(form).nth(1), "ArrowLeft");

    await expect(readOut(form)).toHaveText("2 - 7");
    await expect.poll(() => solids(page)).toEqual([true, true, false]);
  });

  test("keeps the expression counts which are exactly the ends of the range, fades the others and keeps the limits", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openCounts(page, baseURL!, request, apiURL, [
      counting(9, 2),
      counting(9, 5),
      counting(9, 8),
    ]);
    await putOnX(page, "expression");
    const form = await addFilter(page, expressionCriterion);

    await press(page, thumbs(form).nth(0), "ArrowRight", 3);

    await expect(readOut(form)).toHaveText("5 - 8");
    await expect.poll(() => solids(page)).toEqual([false, true, true]);

    await press(page, thumbs(form).nth(1), "ArrowLeft", 3);

    await expect(readOut(form)).toHaveText("5 - 5");
    await expect.poll(() => solids(page)).toEqual([false, true, false]);
    expect(await limits(form)).toEqual([2, 8]);
  });

  test("fades every solution when no expression count lies inside the range", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openCounts(page, baseURL!, request, apiURL, [
      counting(9, 2),
      counting(9, 5),
      counting(9, 8),
    ]);
    await putOnX(page, "expression");
    const form = await addFilter(page, expressionCriterion);

    await press(page, thumbs(form).nth(0), "ArrowRight", 1);
    await press(page, thumbs(form).nth(1), "ArrowLeft", 4);

    await expect(readOut(form)).toHaveText("3 - 4");
    await expect.poll(() => solids(page)).toEqual([false, false, false]);
  });

  test("draws every solution solid again when the statement filter is removed, and offers the criterion again", async ({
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
    await press(page, thumbs(form).nth(0), "ArrowRight", 5);
    await expect.poll(() => solids(page)).toEqual([false, false, true]);
    expect(await offeredFilters(page)).not.toContain("statement");

    await removeFilter(page, statementCriterion);

    await expect(filterHeading(page, statementCriterion)).toHaveCount(0);
    await expect.poll(() => solids(page)).toEqual([true, true, true]);
    expect(await offeredFilters(page)).toContain("statement");
  });

  test("draws every solution solid again when the expression filter is removed, and offers the criterion again", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openCounts(page, baseURL!, request, apiURL, [
      counting(9, 2),
      counting(9, 5),
      counting(9, 8),
    ]);
    await putOnX(page, "expression");
    const form = await addFilter(page, expressionCriterion);
    await press(page, thumbs(form).nth(0), "ArrowRight", 4);
    await expect.poll(() => solids(page)).toEqual([false, false, true]);
    expect(await offeredFilters(page)).not.toContain("expression");

    await removeFilter(page, expressionCriterion);

    await expect(filterHeading(page, expressionCriterion)).toHaveCount(0);
    await expect.poll(() => solids(page)).toEqual([true, true, true]);
    expect(await offeredFilters(page)).toContain("expression");
  });

  test("keeps the filter and the faded solutions when the axes are changed", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openCounts(page, baseURL!, request, apiURL, [
      counting(3, 0),
      counting(7, 3),
      counting(9, 6),
    ]);
    const form = await addFilter(page, statementCriterion);
    await press(page, thumbs(form).nth(0), "ArrowRight", 4);
    await expect(readOut(form)).toHaveText("7 - 9");
    await expect.poll(() => solids(page)).toEqual([false, true, true]);

    await putOnX(page, "expression");
    await putOnY(page, "statement");

    await expect(readOut(form)).toHaveText("7 - 9");
    await expect.poll(() => solids(page)).toEqual([false, true, true]);
    await chooseOption(page, "analysis-y-axis", "test");
    await expect(readOut(form)).toHaveText("7 - 9");
    await expect.poll(() => solids(page)).toEqual([false, true, true]);
  });

  test("loses the filter when the page is loaded again", async ({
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
    await press(page, thumbs(form).nth(0), "ArrowRight", 4);
    await expect.poll(() => solids(page)).toEqual([false, true, true]);

    await page.reload();

    await expect(page.getByTestId("analysis-chart")).toBeVisible();
    await expect(page.getByTestId(statementCriterion.form)).toHaveCount(0);
    await expect.poll(() => solids(page)).toEqual([true, true, true]);
  });

  test("counts the reference solutions and the students alike", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openCounts(
      page,
      baseURL!,
      request,
      apiURL,
      [counting(3), counting(9)],
      [counting(6)],
    );
    const form = await addFilter(page, statementCriterion);
    await expect(readOut(form)).toHaveText("3 - 9");
    await expect.poll(() => solids(page)).toEqual([true, true]);
    expect(await referenceSolid(page, [3, 9], 6)).toBe(true);

    await press(page, thumbs(form).nth(0), "ArrowRight", 5);

    await expect(readOut(form)).toHaveText("8 - 9");
    await expect.poll(() => solids(page)).toEqual([false, true]);
    await expect.poll(() => referenceSolid(page, [3, 9], 6)).toBe(false);

    await press(page, thumbs(form).nth(0), "ArrowLeft", 2);
    await press(page, thumbs(form).nth(1), "ArrowLeft", 3);

    await expect(readOut(form)).toHaveText("6 - 6");
    await expect.poll(() => solids(page)).toEqual([false, false]);
    await expect.poll(() => referenceSolid(page, [3, 9], 6)).toBe(true);
  });

  test("keeps only the solutions which match both the statement and the expression filter", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    // (statements, expressions), left to right: (2, 2) (6, 6) (8, 2) (8, 6)
    await openCounts(page, baseURL!, request, apiURL, [
      counting(2, 2),
      counting(8, 2),
      counting(6, 6),
      counting(8, 6),
    ]);
    await putOnX(page, "statement");
    await putOnY(page, "expression");
    const statements = await addFilter(page, statementCriterion);
    await expect.poll(() => solids(page)).toEqual([true, true, true, true]);

    await press(page, thumbs(statements).nth(1), "ArrowLeft", 2);

    await expect(readOut(statements)).toHaveText("2 - 6");
    await expect.poll(() => solids(page)).toEqual([true, true, false, false]);

    const expressions = await addFilter(page, expressionCriterion);
    await press(page, thumbs(expressions).nth(0), "ArrowRight", 3);

    await expect(readOut(expressions)).toHaveText("5 - 6");
    await expect(readOut(statements)).toHaveText("2 - 6");
    await expect.poll(() => solids(page)).toEqual([false, true, false, false]);
  });

  test("leaves the other filter in force when one of the two is removed", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openCounts(page, baseURL!, request, apiURL, [
      counting(2, 2),
      counting(8, 2),
      counting(6, 6),
      counting(8, 6),
    ]);
    await putOnX(page, "statement");
    await putOnY(page, "expression");
    const statements = await addFilter(page, statementCriterion);
    await press(page, thumbs(statements).nth(1), "ArrowLeft", 2);
    const expressions = await addFilter(page, expressionCriterion);
    await press(page, thumbs(expressions).nth(0), "ArrowRight", 3);
    await expect.poll(() => solids(page)).toEqual([false, true, false, false]);

    await removeFilter(page, statementCriterion);

    await expect(readOut(expressions)).toHaveText("5 - 6");
    await expect.poll(() => solids(page)).toEqual([false, true, false, true]);
  });
});
