import { APIRequestContext, Browser, Page } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { task } from "../task/solve-submit-helpers";
import {
  addFilter,
  builtInCriterion,
  chooseFunction,
  closeStudents,
  functionOptions,
  openSubmissions,
  passedCriterion,
  placesOf,
  press,
  putOnX,
  putOnY,
  readOut,
  solids,
  sweepChart,
  thumbs,
  type Submission,
} from "./criteria-builtin-and-tests-helpers";

type Fixtures = {
  page: Page;
  browser: Browser;
  baseURL: string | undefined;
  request: APIRequestContext;
  apiURL: string;
};

const open = (
  { page, browser, baseURL, request, apiURL }: Fixtures,
  submissions: Submission[],
): Promise<unknown> =>
  openSubmissions(page, browser, baseURL!, request, apiURL, submissions);

/**
 * The solutions of the task: the first one calls `motion_movesteps` once, the
 * second one calls it once and `loop_count_smaller_than` once.
 */
const solutions = async (
  first: Omit<Submission, "content">,
  second: Omit<Submission, "content">,
): Promise<Submission[]> => [
  {
    ...first,
    content: (await task.solutions.incorrect[0]()).toString("utf-8"),
  },
  {
    ...second,
    content: (await task.solutions.incorrect[1]()).toString("utf-8"),
  },
];

test.describe("/class/{id}/session/{id}/task/{id}/analysis: built-in calls and passed tests of submitted Scratch solutions", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test.afterEach(async () => {
    await closeStudents();
  });

  test("separates the solutions by their passed tests with the passed tests filter", async ({
    page,
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    // the first student passes 3 tests, the second one 1 of 3
    await open(
      { page, browser, baseURL, request, apiURL },
      await solutions({ passed: 3, failed: 0 }, { passed: 1, failed: 2 }),
    );
    await putOnX(page, "test");
    const form = await addFilter(page, passedCriterion);
    await expect(readOut(form)).toHaveText("1 - 3");
    await expect.poll(() => solids(page)).toEqual([true, true]);

    await press(page, thumbs(form).nth(0), "ArrowRight", 2);

    await expect(readOut(form)).toHaveText("3 - 3");
    // from the left: the solution with 1 passed test, the one with 3
    await expect.poll(() => solids(page)).toEqual([false, true]);
  });

  test("offers the functions of the real solutions and counts their calls on the axis and in the filter", async ({
    page,
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    await open(
      { page, browser, baseURL, request, apiURL },
      await solutions({ passed: 1, failed: 0 }, { passed: 2, failed: 0 }),
    );
    await putOnX(page, "builtInFunctionCall");
    await putOnY(page, "test");
    await expect
      .poll(async () => Object.keys(await placesOf(page, sweepChart)).length, {
        timeout: 30000,
      })
      .toBe(2);
    const places = Object.values(await placesOf(page, sweepChart));
    // one call in the first solution, two (of two functions) in the second
    expect(places.sort((a, b) => a[0] - b[0])).toEqual([
      [1, 1],
      [2, 2],
    ]);

    const form = await addFilter(page, builtInCriterion);

    expect(await functionOptions(page)).toEqual([
      "Any function",
      "motion_movesteps",
      "loop_count_smaller_than",
    ]);
    await chooseFunction(page, "loop_count_smaller_than");
    await expect(readOut(form)).toHaveText("0 - 1");
    await press(page, thumbs(form).nth(0), "ArrowRight");
    await expect(readOut(form)).toHaveText("1 - 1");
    // only the second solution (the right point) calls it
    await expect.poll(() => solids(page)).toEqual([false, true]);

    await chooseFunction(page, "motion_movesteps");

    await expect(readOut(form)).toHaveText("1 - 1");
    await expect.poll(() => solids(page)).toEqual([true, true]);
  });
});
