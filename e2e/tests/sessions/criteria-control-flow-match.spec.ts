import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  addFilter,
  analysesBody,
  conditionCriterion,
  filterHeading,
  focusUntil,
  limits,
  loopCriterion,
  mixed,
  offeredFilters,
  openCounts,
  press,
  putOnX,
  putOnY,
  readOut,
  referenceSolid,
  removeFilter,
  solids,
  studentOf,
  thumbs,
} from "./criteria-control-flow-helpers";

// the chart shows one point for every solution when the solutions differ in
// the number on the x axis: the points are read from the left to the right

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the solutions which match the filters of conditions and loops", () => {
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
      [mixed(0, 0), mixed(1, 0), mixed(3, 0)],
      [mixed(2, 0)],
    );
    await putOnX(page, "condition");
    await expect.poll(() => solids(page)).toHaveLength(3);
    const form = await addFilter(page, conditionCriterion);

    await expect.poll(() => solids(page)).toEqual([true, true, true]);
    expect(await referenceSolid(page, [0, 1], 2)).toBe(true);

    // a control: the reference solution is faded when it is outside the range
    await press(page, thumbs(form).nth(0), "ArrowRight", 3);

    await expect(readOut(form)).toHaveText("3 - 3");
    await expect.poll(() => referenceSolid(page, [0, 1], 2)).toBe(false);
  });

  test("fades the solutions with fewer conditions when the lower end is moved up, and keeps the ones with exactly that many", async ({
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
    await putOnX(page, "condition");
    const form = await addFilter(page, conditionCriterion);
    await expect.poll(() => solids(page)).toEqual([true, true, true]);

    await press(page, thumbs(form).nth(0), "ArrowRight");

    await expect(readOut(form)).toHaveText("1 - 3");
    await expect.poll(() => solids(page)).toEqual([false, true, true]);

    await press(page, thumbs(form).nth(0), "ArrowRight");

    await expect(readOut(form)).toHaveText("2 - 3");
    await expect.poll(() => solids(page)).toEqual([false, false, true]);
  });

  test("fades the solutions with more conditions when the upper end is moved down, and keeps the ones with exactly that many", async ({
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
    await putOnX(page, "condition");
    const form = await addFilter(page, conditionCriterion);
    await expect.poll(() => solids(page)).toEqual([true, true, true]);

    await press(page, thumbs(form).nth(1), "ArrowLeft");

    await expect(readOut(form)).toHaveText("0 - 2");
    await expect.poll(() => solids(page)).toEqual([true, true, false]);

    await press(page, thumbs(form).nth(1), "ArrowLeft");

    await expect(readOut(form)).toHaveText("0 - 1");
    await expect.poll(() => solids(page)).toEqual([true, true, false]);

    await press(page, thumbs(form).nth(1), "ArrowLeft");

    await expect(readOut(form)).toHaveText("0 - 0");
    await expect.poll(() => solids(page)).toEqual([true, false, false]);
  });

  test("fades the solutions with fewer loops when the lower end is moved up, and keeps the ones with exactly that many", async ({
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
    await putOnX(page, "loop");
    const form = await addFilter(page, loopCriterion);
    await expect.poll(() => solids(page)).toEqual([true, true, true]);

    await press(page, thumbs(form).nth(0), "ArrowRight");

    await expect(readOut(form)).toHaveText("1 - 3");
    await expect.poll(() => solids(page)).toEqual([false, true, true]);

    await press(page, thumbs(form).nth(0), "ArrowRight");

    await expect(readOut(form)).toHaveText("2 - 3");
    await expect.poll(() => solids(page)).toEqual([false, false, true]);
  });

  test("fades the solutions with more loops when the upper end is moved down, and keeps the ones with exactly that many", async ({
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
    await putOnX(page, "loop");
    const form = await addFilter(page, loopCriterion);
    await expect.poll(() => solids(page)).toEqual([true, true, true]);

    await press(page, thumbs(form).nth(1), "ArrowLeft");

    await expect(readOut(form)).toHaveText("0 - 2");
    await expect.poll(() => solids(page)).toEqual([true, true, false]);

    await press(page, thumbs(form).nth(1), "ArrowLeft");

    await expect(readOut(form)).toHaveText("0 - 1");
    await expect.poll(() => solids(page)).toEqual([true, true, false]);
  });

  test("keeps only the solutions which match both filters", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    // the points, left to right and bottom to top: (0,0) (0,3) (3,0) (3,3)
    await openCounts(page, baseURL!, request, apiURL, [
      mixed(0, 0),
      mixed(3, 0),
      mixed(0, 3),
      mixed(3, 3),
    ]);
    await putOnX(page, "condition");
    await putOnY(page, "loop");
    const conditions = await addFilter(page, conditionCriterion);
    await expect.poll(() => solids(page)).toEqual([true, true, true, true]);

    await press(page, thumbs(conditions).nth(0), "ArrowRight", 3);

    await expect(readOut(conditions)).toHaveText("3 - 3");
    await expect.poll(() => solids(page)).toEqual([false, false, true, true]);

    const loops = await addFilter(page, loopCriterion);
    await press(page, thumbs(loops).nth(0), "ArrowRight", 3);

    await expect(readOut(loops)).toHaveText("3 - 3");
    await expect.poll(() => solids(page)).toEqual([false, false, false, true]);

    await removeFilter(page, loopCriterion);

    await expect.poll(() => solids(page)).toEqual([false, false, true, true]);
  });

  test("draws every solution solid again when the filter is removed, and offers the criterion again", async ({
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
    await putOnX(page, "condition");
    const form = await addFilter(page, conditionCriterion);
    await press(page, thumbs(form).nth(0), "ArrowRight", 2);
    await expect.poll(() => solids(page)).toEqual([false, false, true]);
    expect(await offeredFilters(page)).not.toContain("condition");

    await removeFilter(page, conditionCriterion);

    await expect(filterHeading(page, conditionCriterion)).toHaveCount(0);
    await expect.poll(() => solids(page)).toEqual([true, true, true]);
    expect(await offeredFilters(page)).toContain("condition");
  });

  test("keeps the upper end as it was shown after the lower end was moved, so that a later solution with more conditions is left out (known quirk)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { lesson, answered } = await openCounts(
      page,
      baseURL!,
      request,
      apiURL,
      [mixed(0, 0), mixed(1, 0), mixed(3, 0)],
    );
    await putOnX(page, "condition");
    const form = await addFilter(page, conditionCriterion);
    await press(page, thumbs(form).nth(0), "ArrowRight");
    await expect(readOut(form)).toHaveText("1 - 3");
    const before = answered.urls.length;
    answered.use(
      analysesBody(
        [mixed(0, 0), mixed(1, 0), mixed(3, 0), mixed(5, 0)].map((ast, index) =>
          studentOf(lesson, 1001 + index, ast),
        ),
      ),
    );

    await focusUntil(page, () => answered.urls.length > before);

    await expect.poll(() => limits(form)).toEqual([0, 5]);
    await expect(readOut(form)).toHaveText("1 - 3");
    await expect.poll(() => solids(page)).toEqual([false, true, true, false]);

    // control: a filter which is added now reads the whole range of the data
    await removeFilter(page, conditionCriterion);
    const fresh = await addFilter(page, conditionCriterion);

    await expect(readOut(fresh)).toHaveText("0 - 5");
    await expect.poll(() => solids(page)).toEqual([true, true, true, true]);
  });
});
