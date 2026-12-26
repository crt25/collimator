import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  addFilter,
  builtInCriterion,
  calls,
  chooseFunction,
  flags,
  openEntries,
  passedCriterion,
  press,
  putOnX,
  readOut,
  removeFilter,
  solids,
  thumbs,
} from "./criteria-builtin-and-tests-helpers";

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the solutions which match the built-in call and the passed test filters", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("draws every solution solid while the built-in filter is untouched, and keeps both ends of the range", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    // three points from the left to the right: one, two and three calls
    await openEntries(page, baseURL!, request, apiURL, [
      { program: calls("a") },
      { program: calls("a", "a"), tests: flags(2) },
      { program: calls("a", "a", "a"), tests: flags(3) },
    ]);
    await putOnX(page, "builtInFunctionCall");
    await expect.poll(() => solids(page)).toHaveLength(3);
    const form = await addFilter(page, builtInCriterion);
    await expect.poll(() => solids(page)).toEqual([true, true, true]);

    await press(page, thumbs(form).nth(0), "ArrowRight");
    await expect(readOut(form)).toHaveText("2 - 3");
    await expect.poll(() => solids(page)).toEqual([false, true, true]);

    await press(page, thumbs(form).nth(1), "ArrowLeft");
    await expect(readOut(form)).toHaveText("2 - 2");
    await expect.poll(() => solids(page)).toEqual([false, true, false]);

    await press(page, thumbs(form).nth(0), "ArrowLeft");
    await expect(readOut(form)).toHaveText("1 - 2");
    await expect.poll(() => solids(page)).toEqual([true, true, false]);

    await press(page, thumbs(form).nth(1), "ArrowRight");
    await expect(readOut(form)).toHaveText("1 - 3");
    await expect.poll(() => solids(page)).toEqual([true, true, true]);
  });

  test("decides by the calls of the chosen function only, not by all calls", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    // totals: Y has 3 calls (all of a), X has 4 (a once, b three times)
    await openEntries(page, baseURL!, request, apiURL, [
      { program: calls("a", "b", "b", "b") },
      { program: calls("a", "a", "a"), tests: flags(2) },
    ]);
    await putOnX(page, "builtInFunctionCall");
    const form = await addFilter(page, builtInCriterion);
    await chooseFunction(page, "a");
    await expect(readOut(form)).toHaveText("1 - 3");
    await expect.poll(() => solids(page)).toEqual([true, true]);

    await press(page, thumbs(form).nth(0), "ArrowRight");

    await expect(readOut(form)).toHaveText("2 - 3");
    // Y calls a three times and matches; X calls a once
    await expect.poll(() => solids(page)).toEqual([true, false]);

    await chooseFunction(page, "b");

    // the range stays, the calls of b decide: X calls b three times, Y never
    await expect(readOut(form)).toHaveText("2 - 3");
    await expect.poll(() => solids(page)).toEqual([false, true]);
  });

  test("keeps only the solutions which match both the built-in and the passed tests filter", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    // P: 1 call, 3 passed; Q: 2 calls, 1 passed; R: 3 calls, 2 passed
    await openEntries(page, baseURL!, request, apiURL, [
      { program: calls("a"), tests: flags(3) },
      { program: calls("a", "a"), tests: flags(1) },
      { program: calls("a", "a", "a"), tests: flags(2) },
    ]);
    await putOnX(page, "builtInFunctionCall");
    const builtIn = await addFilter(page, builtInCriterion);
    await press(page, thumbs(builtIn).nth(0), "ArrowRight");
    await expect(readOut(builtIn)).toHaveText("2 - 3");
    await expect.poll(() => solids(page)).toEqual([false, true, true]);

    const passed = await addFilter(page, passedCriterion);
    await press(page, thumbs(passed).nth(0), "ArrowRight");
    await expect(readOut(passed)).toHaveText("2 - 3");

    await expect.poll(() => solids(page)).toEqual([false, false, true]);

    await removeFilter(page, builtInCriterion);

    await expect(readOut(passed)).toHaveText("2 - 3");
    await expect.poll(() => solids(page)).toEqual([true, false, true]);
  });

  test("keeps the solutions whose passed tests are exactly the ends of the range, and ignores failed tests", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    // passed tests, from the left: 0 (of 2), 1 (of 3), 2, 3
    await openEntries(page, baseURL!, request, apiURL, [
      { program: calls("a"), tests: flags(0, 2) },
      { program: calls("a", "a"), tests: flags(1, 2) },
      { program: calls("a", "a", "a"), tests: flags(2) },
      { program: calls("a", "a", "a", "a"), tests: flags(3) },
    ]);
    await putOnX(page, "builtInFunctionCall");
    const form = await addFilter(page, passedCriterion);
    await expect(readOut(form)).toHaveText("0 - 3");
    await expect.poll(() => solids(page)).toEqual([true, true, true, true]);

    await press(page, thumbs(form).nth(0), "ArrowRight");
    await expect(readOut(form)).toHaveText("1 - 3");
    await expect.poll(() => solids(page)).toEqual([false, true, true, true]);

    await press(page, thumbs(form).nth(1), "ArrowLeft");
    await expect(readOut(form)).toHaveText("1 - 2");
    await expect.poll(() => solids(page)).toEqual([false, true, true, false]);

    await press(page, thumbs(form).nth(0), "ArrowRight");
    await expect(readOut(form)).toHaveText("2 - 2");
    await expect.poll(() => solids(page)).toEqual([false, false, true, false]);
  });
});
