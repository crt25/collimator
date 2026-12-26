import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  addFilter,
  bounds,
  calls,
  filterHeading,
  flags,
  limits,
  nicknameFor,
  offeredFilters,
  openEntries,
  passedCriterion,
  placesOf,
  press,
  putOnX,
  putOnY,
  readOut,
  selectValue,
  solids,
  sweepChart,
  thumbs,
} from "./criteria-builtin-and-tests-helpers";

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the passed tests axis and filter", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("puts a solution at the number of passed tests, 0 for failed tests and for no tests", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openEntries(page, baseURL!, request, apiURL, [
      { program: calls("a"), tests: [true, true, false] },
      { program: calls("a", "a"), tests: [] },
      { program: calls("a", "a", "a"), tests: flags(0, 2) },
      {
        program: calls("a", "a", "a", "a"),
        tests: [false, true, false, true, true],
      },
    ]);

    await putOnX(page, "builtInFunctionCall");
    await putOnY(page, "test");

    await expect(selectValue(page, "analysis-y-axis")).toHaveText(
      "Passed Tests",
    );
    await expect
      .poll(async () => (await placesOf(page, sweepChart))[nicknameFor(1004)], {
        timeout: 30000,
      })
      .toEqual([4, 3]);
    const places = await placesOf(page, sweepChart);
    expect(places[nicknameFor(1001)]).toEqual([1, 2]);
    expect(places[nicknameFor(1002)]).toEqual([2, 0]);
    expect(places[nicknameFor(1003)]).toEqual([3, 0]);
  });

  test("adds the filter with its name, its label, the range of the passed tests of all solutions and two thumbs", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openEntries(page, baseURL!, request, apiURL, [
      { program: calls("a"), tests: flags(0, 1) },
      { program: calls("a"), tests: flags(2) },
      { program: calls("a"), tests: flags(3, 1) },
    ]);
    expect(await offeredFilters(page)).toContain("test");

    const form = await addFilter(page, passedCriterion);

    await expect(filterHeading(page, passedCriterion)).toHaveText(
      "Passed Tests",
    );
    await expect(
      form.getByText("Number of passed tests", { exact: true }),
    ).toBeVisible();
    await expect(readOut(form)).toHaveText("0 - 3");
    await expect(thumbs(form)).toHaveCount(2);
    expect(await bounds(form)).toEqual([0, 3]);
    expect(await limits(form)).toEqual([0, 3]);
    expect(await offeredFilters(page)).not.toContain("test");
  });

  test("includes the reference solutions in the range of the passed tests", async ({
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
        { program: calls("a"), tests: flags(1) },
        { program: calls("a"), tests: flags(3) },
      ],
      [{ program: calls("a"), tests: flags(5) }],
    );

    const form = await addFilter(page, passedCriterion);

    await expect(readOut(form)).toHaveText("1 - 5");
    expect(await limits(form)).toEqual([1, 5]);
  });

  test("leaves no range to move when every solution passes the same number of tests", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openEntries(page, baseURL!, request, apiURL, [
      { program: calls("a"), tests: flags(2, 1) },
      { program: calls("a"), tests: flags(2) },
      { program: calls("a"), tests: flags(2, 3) },
    ]);

    const form = await addFilter(page, passedCriterion);

    await expect(readOut(form)).toHaveText("2 - 2");
    expect(await bounds(form)).toEqual([2, 2]);
  });

  test("agrees between the axis and the filter: a solution at 2 on the axis is kept by the range 2 - 2", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openEntries(page, baseURL!, request, apiURL, [
      { program: calls("a"), tests: flags(1, 1) },
      { program: calls("a", "a"), tests: flags(2, 1) },
      { program: calls("a", "a", "a"), tests: flags(3) },
    ]);
    await putOnX(page, "builtInFunctionCall");
    await putOnY(page, "test");
    await expect
      .poll(async () => (await placesOf(page, sweepChart))[nicknameFor(1002)], {
        timeout: 30000,
      })
      .toEqual([2, 2]);
    const form = await addFilter(page, passedCriterion);

    await press(page, thumbs(form).nth(0), "ArrowRight");
    await press(page, thumbs(form).nth(1), "ArrowLeft");

    await expect(readOut(form)).toHaveText("2 - 2");
    await expect.poll(() => solids(page)).toEqual([false, true, false]);
  });
});
