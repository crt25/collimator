import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  actor,
  addFilter,
  bounds,
  callStatement,
  conditionCriterion,
  declaration,
  formOf,
  ifOf,
  limits,
  listener,
  loopCriterion,
  loopOf,
  manyLoops,
  mixed,
  openCounts,
  press,
  programOf,
  readOut,
  sequence,
  thumbs,
} from "./criteria-control-flow-helpers";

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the numbers of conditions and loops", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("counts a solution without any condition or loop as 0", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openCounts(page, baseURL!, request, apiURL, [programOf([])]);

    await expect(readOut(await formOf(page, conditionCriterion))).toHaveText(
      "0 - 0",
    );
    await expect(readOut(await formOf(page, loopCriterion))).toHaveText(
      "0 - 0",
    );
  });

  test("counts the conditions inside the branches of another condition", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openCounts(page, baseURL!, request, apiURL, [
      programOf([ifOf([ifOf()], [ifOf()])]),
    ]);

    await expect(readOut(await formOf(page, conditionCriterion))).toHaveText(
      "3 - 3",
    );
  });

  test("adds up the conditions of every listener of every actor", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const twoListeners = (): ReturnType<typeof actor> =>
      actor([listener([ifOf()]), listener([ifOf()])]);
    await openCounts(page, baseURL!, request, apiURL, [
      [twoListeners(), twoListeners()],
    ]);

    await expect(readOut(await formOf(page, conditionCriterion))).toHaveText(
      "4 - 4",
    );
  });

  test("counts a condition inside a custom block once, however often the block is called", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openCounts(page, baseURL!, request, apiURL, [
      [
        actor(
          [listener([callStatement("f"), callStatement("f")])],
          [declaration("f", sequence([ifOf()]))],
        ),
      ],
    ]);

    await expect(readOut(await formOf(page, conditionCriterion))).toHaveText(
      "1 - 1",
    );
  });

  test("counts a condition inside the body of a loop for the condition filter and the loop for the loop filter", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openCounts(page, baseURL!, request, apiURL, [
      programOf([loopOf([ifOf()])]),
    ]);

    await expect(readOut(await formOf(page, conditionCriterion))).toHaveText(
      "1 - 1",
    );
    await expect(readOut(await formOf(page, loopCriterion))).toHaveText(
      "1 - 1",
    );
  });

  test("adds up the loops of every listener of every actor", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const twoListeners = (): ReturnType<typeof actor> =>
      actor([listener([loopOf()]), listener([loopOf()])]);
    await openCounts(page, baseURL!, request, apiURL, [
      [twoListeners(), twoListeners()],
    ]);

    await expect(readOut(await formOf(page, loopCriterion))).toHaveText(
      "4 - 4",
    );
  });

  test("counts a loop inside a custom block once, however often the block is called", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openCounts(page, baseURL!, request, apiURL, [
      [
        actor(
          [listener([callStatement("f"), callStatement("f")])],
          [declaration("f", sequence([loopOf()]))],
        ),
      ],
    ]);

    await expect(readOut(await formOf(page, loopCriterion))).toHaveText(
      "1 - 1",
    );
  });

  test("counts a loop inside a condition for both filters, one each", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openCounts(page, baseURL!, request, apiURL, [
      programOf([ifOf([loopOf()])]),
    ]);

    await expect(readOut(await formOf(page, conditionCriterion))).toHaveText(
      "1 - 1",
    );
    await expect(readOut(await formOf(page, loopCriterion))).toHaveText(
      "1 - 1",
    );
  });

  test("counts a loop followed by a condition as one loop and one condition", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openCounts(page, baseURL!, request, apiURL, [
      programOf([loopOf(), ifOf()]),
    ]);

    await expect(readOut(await formOf(page, conditionCriterion))).toHaveText(
      "1 - 1",
    );
    await expect(readOut(await formOf(page, loopCriterion))).toHaveText(
      "1 - 1",
    );
  });

  test("takes the smallest and the largest count of the condition filter from all solutions", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openCounts(page, baseURL!, request, apiURL, [
      mixed(0, 0),
      mixed(3, 0),
      mixed(1, 0),
    ]);

    const form = await addFilter(page, conditionCriterion);

    await expect(readOut(form)).toHaveText("0 - 3");
    expect(await limits(form)).toEqual([0, 3]);
    expect(await bounds(form)).toEqual([0, 3]);
  });

  test("counts the reference solutions like the students in the limits", async ({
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
      [programOf(manyLoops(1))],
      [programOf(manyLoops(4))],
    );

    const form = await addFilter(page, loopCriterion);

    await expect(readOut(form)).toHaveText("1 - 4");
    expect(await limits(form)).toEqual([1, 4]);
  });

  test("keeps the limits of a filter when another filter leaves some solutions out", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openCounts(page, baseURL!, request, apiURL, [
      mixed(0, 0),
      mixed(3, 2),
      mixed(1, 5),
    ]);
    const conditions = await addFilter(page, conditionCriterion);
    await expect(readOut(conditions)).toHaveText("0 - 3");
    const loops = await addFilter(page, loopCriterion);
    await expect(readOut(loops)).toHaveText("0 - 5");

    await press(page, thumbs(loops).nth(0), "ArrowRight", 3);

    await expect(readOut(loops)).toHaveText("3 - 5");
    await expect(readOut(conditions)).toHaveText("0 - 3");
    expect(await limits(conditions)).toEqual([0, 3]);
  });
});
