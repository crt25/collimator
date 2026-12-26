import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  addFilter,
  bounds,
  callCriterion,
  calling,
  declarationCriterion,
  declaring,
  openCounts,
  press,
  putOnX,
  putOnY,
  readOut,
  removeFilter,
  solids,
  thumbs,
} from "./criteria-declarations-helpers";

const names = (count: number): string[] =>
  Array.from({ length: count }, (_, index) => `d${index}`);

// the chart shows one point for every solution when the solutions differ in
// the number on the x axis: the points are read from the left to the right

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the solutions which match the filters of declarations and calls", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("draws every solution solid while the declaration filter is untouched", async ({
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
      [0, 1, 2, 3].map((count) => declaring(names(count))),
    );
    await putOnX(page, "functionDeclaration");
    await expect.poll(() => solids(page)).toHaveLength(4);

    await addFilter(page, declarationCriterion);

    await expect.poll(() => solids(page)).toEqual([true, true, true, true]);
  });

  test("keeps the solutions whose number of declarations is exactly the lower or the upper end of the range", async ({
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
      [0, 1, 2, 3].map((count) => declaring(names(count))),
    );
    await putOnX(page, "functionDeclaration");
    const form = await addFilter(page, declarationCriterion);
    await expect.poll(() => solids(page)).toEqual([true, true, true, true]);

    await press(page, thumbs(form).nth(0), "ArrowRight");
    await press(page, thumbs(form).nth(1), "ArrowLeft");

    await expect(readOut(form)).toHaveText("1 - 2");
    await expect.poll(() => solids(page)).toEqual([false, true, true, false]);
  });

  test("keeps the solutions whose number of calls is exactly the lower or the upper end of the range", async ({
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
      [0, 1, 2, 3].map((count) => calling(1, count)),
    );
    await putOnX(page, "customFunctionCall");
    const form = await addFilter(page, callCriterion);
    await expect.poll(() => solids(page)).toEqual([true, true, true, true]);

    await press(page, thumbs(form).nth(0), "ArrowRight");
    await press(page, thumbs(form).nth(1), "ArrowLeft");

    await expect(readOut(form)).toHaveText("1 - 2");
    await expect.poll(() => solids(page)).toEqual([false, true, true, false]);
  });

  test("keeps only the solutions which match both filters, and each filter keeps its own range", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    // (declarations, calls) of the students: (1,0) (3,0) (1,2) (3,2); the
    // points, left to right and bottom to top: (1,0) (1,2) (3,0) (3,2)
    await openCounts(page, baseURL!, request, apiURL, [
      calling(1, 0),
      calling(3, 0),
      calling(1, 2),
      calling(3, 2),
    ]);
    await putOnX(page, "functionDeclaration");
    await putOnY(page, "customFunctionCall");
    const declarations = await addFilter(page, declarationCriterion);
    await expect.poll(() => solids(page)).toEqual([true, true, true, true]);

    await press(page, thumbs(declarations).nth(0), "ArrowRight", 2);

    await expect(readOut(declarations)).toHaveText("3 - 3");
    await expect.poll(() => solids(page)).toEqual([false, false, true, true]);

    const calls = await addFilter(page, callCriterion);
    await press(page, thumbs(calls).nth(0), "ArrowRight", 2);

    await expect(readOut(calls)).toHaveText("2 - 2");
    await expect(readOut(declarations)).toHaveText("3 - 3");
    await expect.poll(() => solids(page)).toEqual([false, false, false, true]);

    await removeFilter(page, callCriterion);

    await expect(readOut(declarations)).toHaveText("3 - 3");
    await expect.poll(() => solids(page)).toEqual([false, false, true, true]);
  });

  test("keeps the range of the filters when the axes are changed", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openCounts(page, baseURL!, request, apiURL, [
      calling(1, 0),
      calling(2, 1),
      calling(3, 2),
    ]);
    await putOnX(page, "functionDeclaration");
    const declarations = await addFilter(page, declarationCriterion);
    const calls = await addFilter(page, callCriterion);
    await press(page, thumbs(declarations).nth(0), "ArrowRight");
    await press(page, thumbs(calls).nth(1), "ArrowLeft");
    await expect(readOut(declarations)).toHaveText("2 - 3");
    await expect(readOut(calls)).toHaveText("0 - 1");
    await expect.poll(() => solids(page)).toEqual([false, true, false]);

    await putOnX(page, "customFunctionCall");

    await expect(readOut(declarations)).toHaveText("2 - 3");
    await expect(readOut(calls)).toHaveText("0 - 1");
    expect(await bounds(declarations)).toEqual([2, 3]);
    expect(await bounds(calls)).toEqual([0, 1]);
    await expect.poll(() => solids(page)).toEqual([false, true, false]);
  });
});
