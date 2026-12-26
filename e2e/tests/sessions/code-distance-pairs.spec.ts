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
  type Node,
} from "./code-distance-ast";
import {
  analysesBody,
  bodyOf,
  chooseSubtask,
  downloadedIds,
  numberField,
  openDistance,
  pair,
  setNumber,
  shownPairs,
  studentOf,
  subtaskSelect,
  tooManyText,
  unordered,
} from "./code-distance-helpers";

const ids = [1001, 1002, 1003, 1004, 1005];

/** The base program with the literal of the first call changed. */
const withLiteral = (value: string): Node[] =>
  program(call("move", lit(value)), assign("x", lit("1")), call("say"));

const ofBase = (): Node[] => program(...base());

test.describe("/class/{id}/session/{id}/task/{id}/dissimilar-pairs: the pairs", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("shows two different programs as one pair and opens both", async ({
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
      "pairs",
      (lesson) => bodyOf(lesson, [ofBase(), withLiteral("20")]),
    );

    await expect.poll(() => shownPairs(page, ids)).toEqual([pair(1001, 1002)]);
    await expect.poll(() => downloadedIds(opened)).toEqual([1001, 1002]);
  });

  test("does not show two identical programs as a pair", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openDistance(page, baseURL!, request, apiURL, "pairs", (lesson) =>
      bodyOf(lesson, [ofBase(), ofBase(), stranger()]),
    );
    await setNumber(page, "pairs", 9);

    await expect
      .poll(async () => unordered(await shownPairs(page, ids)))
      .toEqual(["1001-1003", "1002-1003"]);
  });

  test("lists the pairs by decreasing distance and cuts the list after the sorting", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openDistance(page, baseURL!, request, apiURL, "pairs", (lesson) =>
      bodyOf(lesson, [ofBase(), withLiteral("20"), stranger()]),
    );

    await expect
      .poll(async () => unordered(await shownPairs(page, ids)))
      .toEqual(["1001-1003", "1002-1003"]);
    await setNumber(page, "pairs", 3);
    await expect
      .poll(async () => (await shownPairs(page, ids)).at(-1))
      .toBe(pair(1001, 1002));
    expect(unordered((await shownPairs(page, ids)).slice(0, 2))).toEqual([
      "1001-1003",
      "1002-1003",
    ]);
  });

  test("shows as many pairs as the number says and never more than the pairs with a distance", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    // programs 1 and 2 are the same, so five of the six pairs have a distance
    await openDistance(page, baseURL!, request, apiURL, "pairs", (lesson) =>
      bodyOf(lesson, [ofBase(), ofBase(), withLiteral("20"), stranger()]),
    );
    const counts: [number, number][] = [
      [1, 1],
      [2, 2],
      [5, 5],
      [9, 5],
    ];
    for (const [number, rows] of counts) {
      await setNumber(page, "pairs", number);
      await expect
        .poll(async () => (await shownPairs(page, ids)).length)
        .toBe(rows);
    }
    expect(unordered(await shownPairs(page, ids))).not.toContain("1001-1002");
  });

  test("shows two pairs when the number has not been changed", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openDistance(page, baseURL!, request, apiURL, "pairs", (lesson) =>
      bodyOf(lesson, [ofBase(), withLiteral("20"), stranger()]),
    );

    await expect(numberField(page, "pairs")).toHaveValue("2");
    await expect.poll(async () => (await shownPairs(page, ids)).length).toBe(2);
  });

  test("shows the program which comes first in the response on the left of its pair", async ({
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
      "pairs",
      (lesson) => bodyOf(lesson, [ofBase(), withLiteral("20")]),
    );
    await expect.poll(() => shownPairs(page, ids)).toEqual([pair(1001, 1002)]);

    opened.answered.use(
      analysesBody([
        studentOf(opened.lesson, { id: 1002, ast: withLiteral("20") }),
        studentOf(opened.lesson, { id: 1001, ast: ofBase() }),
      ]),
    );
    await page.reload();

    await expect.poll(() => shownPairs(page, ids)).toEqual([pair(1002, 1001)]);
  });

  test("keeps the order of the response for pairs with the same distance", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openDistance(page, baseURL!, request, apiURL, "pairs", (lesson) =>
      bodyOf(lesson, [withLiteral("10"), withLiteral("20"), withLiteral("30")]),
    );
    await setNumber(page, "pairs", 3);

    await expect
      .poll(() => shownPairs(page, ids))
      .toEqual([pair(1001, 1002), pair(1001, 1003), pair(1002, 1003)]);
  });

  test("shows no pair and no error for no analysis and for one analysis", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const opened = await openDistance(
      page,
      baseURL!,
      request,
      apiURL,
      "pairs",
      (lesson) => bodyOf(lesson, []),
    );
    await expect(numberField(page, "pairs")).toBeVisible();
    await expect.poll(() => shownPairs(page, ids)).toEqual([]);

    opened.answered.use(bodyOf(opened.lesson, [ofBase()]));
    await page.reload();
    await expect(numberField(page, "pairs")).toBeVisible();
    await expect.poll(() => shownPairs(page, ids)).toEqual([]);
    expect(opened.answered.urls).toHaveLength(2);
    expect(errors).toEqual([]);
  });

  test("leaves the reference solutions out of the pairs and does not open them", async ({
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
      "pairs",
      (lesson) =>
        bodyOf(lesson, [ofBase(), withLiteral("20")], [stranger(), stranger()]),
    );
    await setNumber(page, "pairs", 9);

    await expect.poll(() => shownPairs(page, ids)).toEqual([pair(1001, 1002)]);
    await expect.poll(() => downloadedIds(opened)).toEqual([1001, 1002]);
    expect(opened.files.downloads).toHaveLength(2);
    for (const hash of opened.referenceHashes) {
      expect(opened.files.downloads).not.toContain(hash);
    }
  });

  test("lets a starred solution take part in the pairs as a student solution", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openDistance(page, baseURL!, request, apiURL, "pairs", (lesson) =>
      analysesBody([
        studentOf(lesson, { id: 1001, ast: ofBase() }),
        studentOf(lesson, { id: 1002, ast: withLiteral("20") }),
        studentOf(lesson, { id: 1003, ast: stranger(), starred: true }),
      ]),
    );
    await setNumber(page, "pairs", 9);

    await expect
      .poll(async () => unordered(await shownPairs(page, ids)))
      .toEqual(["1001-1002", "1001-1003", "1002-1003"]);
  });

  test("pairs a student with the own older solution (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openDistance(page, baseURL!, request, apiURL, "pairs", (lesson) =>
      analysesBody([
        studentOf(lesson, {
          id: 1001,
          ast: ofBase(),
          solutionId: 1,
          latest: false,
        }),
        studentOf(lesson, { id: 1001, ast: withLiteral("20"), solutionId: 2 }),
        studentOf(lesson, { id: 1002, ast: withLiteral("20") }),
      ]),
    );
    await setNumber(page, "pairs", 9);

    await expect
      .poll(async () => unordered(await shownPairs(page, ids)))
      .toEqual(["1001-1001", "1001-1002"]);
  });

  test("compares only the nodes of the chosen sub-task", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const component = (id: string, statement: string): Node =>
      actor([listener(flag, seq(call(statement)))], [], id);
    const programOf = (second: string, first = "move"): Node[] => [
      component("c1", first),
      component("c2", second),
    ];
    await openDistance(page, baseURL!, request, apiURL, "pairs", (lesson) =>
      bodyOf(lesson, [
        programOf("say"),
        programOf("think"),
        programOf("hide", "stamp"),
      ]),
    );
    await setNumber(page, "pairs", 9);

    // all sub-tasks: every pair differs
    await expect
      .poll(async () => unordered(await shownPairs(page, ids)))
      .toEqual(["1001-1002", "1001-1003", "1002-1003"]);

    await subtaskSelect(page).locator("[data-part='trigger']").click();
    await expect(
      page.locator(
        "[data-part='content'][data-state='open'] [data-testid^='select-option-']",
      ),
    ).toHaveText(["c1", "c2"]);
    await page.keyboard.press("Escape");

    // the first sub-task is the same in programs 1 and 2
    await chooseSubtask(page, "c1");
    await expect
      .poll(async () => unordered(await shownPairs(page, ids)))
      .toEqual(["1001-1003", "1002-1003"]);

    // the second sub-task is different in all three
    await chooseSubtask(page, "c2");
    await expect
      .poll(async () => unordered(await shownPairs(page, ids)))
      .toEqual(["1001-1002", "1001-1003", "1002-1003"]);
  });

  test("raises the number to 1 when it is set to 0 or below", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openDistance(page, baseURL!, request, apiURL, "pairs", (lesson) =>
      bodyOf(lesson, [ofBase(), withLiteral("20"), stranger()]),
    );
    await expect.poll(async () => (await shownPairs(page, ids)).length).toBe(2);

    for (const typed of ["0", "-3"]) {
      await setNumber(page, "pairs", typed);
      await expect(numberField(page, "pairs")).toHaveValue("1");
      await expect
        .poll(async () => (await shownPairs(page, ids)).length)
        .toBe(1);
    }
  });

  test("shows no pair when the number field is cleared and shows them again with a number (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openDistance(page, baseURL!, request, apiURL, "pairs", (lesson) =>
      bodyOf(lesson, [ofBase(), withLiteral("20"), stranger()]),
    );
    await expect.poll(async () => (await shownPairs(page, ids)).length).toBe(2);

    await numberField(page, "pairs").fill("");
    await expect.poll(() => shownPairs(page, ids)).toEqual([]);
    await expect(tooManyText(page)).toBeHidden();

    await setNumber(page, "pairs", 3);
    await expect.poll(async () => (await shownPairs(page, ids)).length).toBe(3);
  });

  test("recomputes the pairs with a new number without asking for the analyses again", async ({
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
      "pairs",
      (lesson) => bodyOf(lesson, [ofBase(), withLiteral("20"), stranger()]),
    );
    await setNumber(page, "pairs", 1);
    await expect.poll(async () => (await shownPairs(page, ids)).length).toBe(1);
    await setNumber(page, "pairs", 3);
    await expect.poll(async () => (await shownPairs(page, ids)).length).toBe(3);

    expect(opened.answered.urls).toHaveLength(1);
  });
});
