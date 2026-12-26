import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  actor,
  assign,
  base,
  call,
  flag,
  listener,
  lit,
  program,
  seq,
  stranger,
  stranger2,
  type Node,
} from "./code-distance-ast";
import {
  bodyOf,
  chooseSubtask,
  downloadedIds,
  expectKnownDefect,
  numberField,
  openDistance,
  setNumber,
  shownIds,
  subtaskSelect,
  tooManyText,
} from "./code-distance-helpers";

const ids = Array.from({ length: 22 }, (_, index) => 1001 + index);

const withLiteral = (value: string): Node[] =>
  program(call("move", lit(value)), assign("x", lit("1")), call("say"));

const ofBase = (): Node[] => program(...base());

/** `count` programs which differ from each other in the name of a call. */
const distinct = (count: number): Node[][] =>
  Array.from({ length: count }, (_, index) =>
    program(call(`call${index}`, lit(String(index)))),
  );

const component = (id: string, statement: string): Node =>
  actor([listener(flag, seq(call(statement)))], [], id);

test.describe("/class/{id}/session/{id}/task/{id}/dissimilar-solutions: the solutions", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("shows all solutions in the order of the response when the number is their count", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const opened = await openDistance(
      page,
      baseURL!,
      request,
      apiURL,
      "solutions",
      (lesson) => bodyOf(lesson, [stranger(), ofBase(), stranger2()]),
    );
    await setNumber(page, "solutions", 3);

    await expect.poll(() => shownIds(page, ids)).toEqual([1001, 1002, 1003]);
    await expect.poll(() => downloadedIds(opened)).toEqual([1001, 1002, 1003]);
  });

  test("shows nothing, and no message, when the number is above the count", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openDistance(page, baseURL!, request, apiURL, "solutions", (lesson) =>
      bodyOf(lesson, [ofBase(), stranger()]),
    );
    await expect.poll(() => shownIds(page, ids)).toEqual([1001, 1002]);

    await setNumber(page, "solutions", 3);

    await expect.poll(() => shownIds(page, ids)).toEqual([]);
    await expect(tooManyText(page)).toBeHidden();
    await expect(numberField(page, "solutions")).toHaveValue("3");
  });

  test("picks the two most distant solutions of three and shows them in the order of the response", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openDistance(page, baseURL!, request, apiURL, "solutions", (lesson) =>
      bodyOf(lesson, [ofBase(), withLiteral("20"), stranger()]),
    );

    await expect.poll(() => shownIds(page, ids)).toEqual([1001, 1003]);
  });

  test("picks the set whose smallest distance is the largest and does not take two identical solutions together", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openDistance(page, baseURL!, request, apiURL, "solutions", (lesson) =>
      bodyOf(lesson, [ofBase(), ofBase(), withLiteral("20"), stranger()]),
    );
    await setNumber(page, "solutions", 3);

    await expect.poll(() => shownIds(page, ids)).toEqual([1001, 1003, 1004]);
  });

  test("shows the first solutions of the response when all of them are identical", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openDistance(page, baseURL!, request, apiURL, "solutions", (lesson) =>
      bodyOf(lesson, [ofBase(), ofBase(), ofBase(), ofBase()]),
    );
    await expect.poll(() => shownIds(page, ids)).toEqual([1001, 1002]);

    await setNumber(page, "solutions", 3);

    await expect.poll(() => shownIds(page, ids)).toEqual([1001, 1002, 1003]);
  });

  test("takes the first combination of the response when several have the best distance", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openDistance(page, baseURL!, request, apiURL, "solutions", (lesson) =>
      bodyOf(lesson, [
        withLiteral("10"),
        withLiteral("20"),
        withLiteral("30"),
        withLiteral("40"),
      ]),
    );

    await expect.poll(() => shownIds(page, ids)).toEqual([1001, 1002]);
  });

  test("leaves the reference solutions out of the choice and the count", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const opened = await openDistance(
      page,
      baseURL!,
      request,
      apiURL,
      "solutions",
      (lesson) => bodyOf(lesson, [ofBase(), stranger()], [stranger2()]),
    );
    await expect.poll(() => shownIds(page, ids)).toEqual([1001, 1002]);

    await setNumber(page, "solutions", 3);

    await expect.poll(() => shownIds(page, ids)).toEqual([]);
    expect(opened.files.downloads).not.toContain(opened.referenceHashes[0]);
  });

  test("replaces the page by a message when the number of combinations is above 100 000", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openDistance(page, baseURL!, request, apiURL, "solutions", (lesson) =>
      bodyOf(lesson, distinct(20)),
    );
    await expect.poll(() => shownIds(page, ids)).toHaveLength(2);

    // 20 over 10 are 184 756 combinations
    await setNumber(page, "solutions", 10);

    await expect(tooManyText(page)).toBeVisible();
    await expect.poll(() => shownIds(page, ids)).toEqual([]);
    await expect(page.locator("iframe")).toHaveCount(0);
  });

  test("keeps the form on the page when the number of combinations is above 100 000 (known defect)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openDistance(page, baseURL!, request, apiURL, "solutions", (lesson) =>
      bodyOf(lesson, distinct(20)),
    );
    await setNumber(page, "solutions", 10);
    await expect(tooManyText(page)).toBeVisible();

    // the control: the message replaced the form, the page has no way back
    await expect(numberField(page, "solutions")).toHaveCount(0);
    await expect(subtaskSelect(page)).toHaveCount(0);
    await expectKnownDefect(
      expect(numberField(page, "solutions")).toBeVisible({ timeout: 1000 }),
    );

    await page.reload();

    await expect(numberField(page, "solutions")).toHaveValue("2");
    await expect.poll(() => shownIds(page, ids)).toHaveLength(2);
  });

  test("computes 9 of 19 solutions, 92 378 combinations, but not 9 of 20, which are 167 960", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const opened = await openDistance(
      page,
      baseURL!,
      request,
      apiURL,
      "solutions",
      (lesson) => bodyOf(lesson, distinct(19)),
    );
    await setNumber(page, "solutions", 9);
    await expect.poll(() => shownIds(page, ids)).toHaveLength(9);
    await expect(tooManyText(page)).toBeHidden();

    opened.answered.use(bodyOf(opened.lesson, distinct(20)));
    await page.reload();
    await setNumber(page, "solutions", 9);

    await expect(tooManyText(page)).toBeVisible();
    await expect.poll(() => shownIds(page, ids)).toEqual([]);
  });

  test("raises the number to 2 when it is set below 2", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openDistance(page, baseURL!, request, apiURL, "solutions", (lesson) =>
      bodyOf(lesson, distinct(4)),
    );
    await expect.poll(() => shownIds(page, ids)).toHaveLength(2);
    await setNumber(page, "solutions", 3);
    await expect.poll(() => shownIds(page, ids)).toHaveLength(3);

    for (const typed of ["1", "0"]) {
      await setNumber(page, "solutions", typed);
      await expect(numberField(page, "solutions")).toHaveValue("2");
      await expect.poll(() => shownIds(page, ids)).toHaveLength(2);
    }
  });

  test("keeps the solutions as they were when the number field is cleared and raises an error (known defect)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await openDistance(page, baseURL!, request, apiURL, "solutions", (lesson) =>
      bodyOf(lesson, distinct(3)),
    );
    await expect.poll(() => shownIds(page, ids)).toHaveLength(2);
    expect(errors).toEqual([]);

    // the error comes from a promise chain that runs after the input event:
    // wait for it (up to 5 s) before judging, a poll for "no errors" would
    // pass at once while the effect has not run yet
    const raised = page
      .waitForEvent("pageerror", { timeout: 5000 })
      .then(() => true)
      .catch(() => false);
    await numberField(page, "solutions").fill("");

    await expect.poll(() => shownIds(page, ids)).toHaveLength(2);
    await raised;
    await expectKnownDefect(
      expect.poll(() => errors, { timeout: 2000 }).toEqual([]),
    );
    expect(errors.length).toBe(1);
  });

  test("narrows the choice to the nodes of the chosen sub-task", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openDistance(page, baseURL!, request, apiURL, "solutions", (lesson) =>
      bodyOf(lesson, [
        [component("c1", "move"), component("c2", "say")],
        [component("c1", "move"), component("c2", "think")],
        [component("c1", "stamp"), component("c2", "say")],
      ]),
    );

    await chooseSubtask(page, "c1");
    // in c1 the programs 1 and 2 are the same, so program 3 is in the choice
    await expect.poll(() => shownIds(page, ids)).toEqual([1001, 1003]);

    await chooseSubtask(page, "c2");
    // in c2 the programs 1 and 3 are the same, so program 2 is in the choice
    await expect.poll(() => shownIds(page, ids)).toEqual([1001, 1002]);
  });

  test("shows two solutions when the number has not been changed", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openDistance(page, baseURL!, request, apiURL, "solutions", (lesson) =>
      bodyOf(lesson, distinct(4)),
    );

    await expect(numberField(page, "solutions")).toHaveValue("2");
    await expect.poll(() => shownIds(page, ids)).toHaveLength(2);
  });

  test("limits the number field by the count of all analyses, the reference ones included (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openDistance(page, baseURL!, request, apiURL, "solutions", (lesson) =>
      bodyOf(lesson, [ofBase(), stranger()], [stranger2(), withLiteral("5")]),
    );

    await expect(numberField(page, "solutions")).toHaveAttribute("max", "4");
    await expect(numberField(page, "solutions")).toHaveAttribute("min", "2");
  });
});
