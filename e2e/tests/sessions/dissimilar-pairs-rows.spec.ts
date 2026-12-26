import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { focusUntil } from "../robustness/data-loading-helpers";
import {
  analysesBody,
  baseProgram,
  bodyOf,
  expectPairs,
  fileOf,
  hashOf,
  ids,
  nicknameFor,
  numberField,
  openPairs,
  paneFiles,
  pair,
  rowCount,
  setNumber,
  shownPairs,
  stranger,
  stranger2,
  studentOf,
  unordered,
  withLiteral,
} from "./dissimilar-pairs-helpers";
import { referenceOf } from "./code-distance-helpers";

const strangerPairs = ["1001-1003", "1002-1003"];

test.describe("/class/{id}/session/{id}/task/{id}/dissimilar-pairs: the rows", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("shows two solutions which differ as one row with the first of the answer on the left", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { app, sent } = await openPairs(
      page,
      baseURL!,
      request,
      apiURL,
      (lesson) => bodyOf(lesson, [baseProgram(), withLiteral("20")]),
    );

    await expect.poll(() => shownPairs(page, ids)).toEqual([pair(1001, 1002)]);
    await expect(page.locator("iframe")).toHaveCount(2);
    await expect
      .poll(() => paneFiles(page, app))
      .toEqual([fileOf(hashOf(sent, 1001)), fileOf(hashOf(sent, 1002))]);
  });

  test("lists three solutions with the two which differ most first and the least different pair last", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openPairs(page, baseURL!, request, apiURL, (lesson) =>
      bodyOf(lesson, [baseProgram(), withLiteral("20"), stranger()]),
    );

    // the default number is 2: the pair of the two similar programs is cut off
    await expect(numberField(page, "pairs")).toHaveValue("2");
    await expectPairs(page, strangerPairs);
    await setNumber(page, "pairs", 3);
    await expect.poll(() => rowCount(page)).toBe(3);
    const rows = await shownPairs(page, ids);
    expect(rows.at(-1)).toBe(pair(1001, 1002));
    expect(unordered(rows.slice(0, 2))).toEqual(strangerPairs);
  });

  test("shows more or fewer rows when the number changes, always from the top of the same order", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openPairs(page, baseURL!, request, apiURL, (lesson) =>
      bodyOf(lesson, [
        baseProgram(),
        withLiteral("20"),
        stranger(),
        stranger2(),
      ]),
    );
    const fromStrangers = [
      "1001-1003",
      "1001-1004",
      "1002-1003",
      "1002-1004",
      "1003-1004",
    ];

    await setNumber(page, "pairs", 3);
    await expect.poll(() => rowCount(page)).toBe(3);
    await setNumber(page, "pairs", 1);
    await expect.poll(() => rowCount(page)).toBe(1);
    expect(fromStrangers).toContain(unordered(await shownPairs(page, ids))[0]);
    await setNumber(page, "pairs", 5);
    await expectPairs(page, fromStrangers);
    await setNumber(page, "pairs", 6);
    await expect.poll(() => rowCount(page)).toBe(6);
    expect((await shownPairs(page, ids)).at(-1)).toBe(pair(1001, 1002));
  });

  test("shows all pairs there are when more are asked for", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await openPairs(page, baseURL!, request, apiURL, (lesson) =>
      bodyOf(lesson, [baseProgram(), withLiteral("20"), stranger()]),
    );

    await setNumber(page, "pairs", 50);

    await expect.poll(() => rowCount(page)).toBe(3);
    await expect(page.locator("iframe")).toHaveCount(6);
    expect(errors).toEqual([]);
  });

  test("shows no row for two solutions with the same tree, and shows rows again when another solution arrives", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { answered, lesson, files } = await openPairs(
      page,
      baseURL!,
      request,
      apiURL,
      (current) => bodyOf(current, [baseProgram(), baseProgram()]),
    );

    await expect(numberField(page, "pairs")).toHaveValue("2");
    await expect.poll(() => rowCount(page)).toBe(0);
    await expect(page.locator("iframe")).toHaveCount(0);
    expect(files.downloads).toEqual([]);

    answered.use(bodyOf(lesson, [baseProgram(), baseProgram(), stranger()]));
    await focusUntil(page, () => answered.urls.length > 1);
    await expectPairs(page, strangerPairs);
  });

  test("keeps the pairs of a solution with its twin and the others, but not the pair of the twins", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openPairs(page, baseURL!, request, apiURL, (lesson) =>
      bodyOf(lesson, [baseProgram(), baseProgram(), stranger()]),
    );
    await setNumber(page, "pairs", 9);

    await expectPairs(page, strangerPairs);
    expect(await rowCount(page)).toBe(2);
  });

  test("leaves the reference solutions out of the pairs and never opens them", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { files, sent } = await openPairs(
      page,
      baseURL!,
      request,
      apiURL,
      (lesson) => ({
        ...bodyOf(lesson, [baseProgram(), withLiteral("20")]),
        referenceAnalyses: [referenceOf(lesson, stranger())],
      }),
    );
    await setNumber(page, "pairs", 9);

    await expectPairs(page, ["1001-1002"]);
    await expect.poll(() => files.downloads.length).toBe(2);
    expect(files.downloads).not.toContain(
      sent.referenceAnalyses[0].solutionHash,
    );
  });

  test("shows one solution alone, or none, as no row and no error", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const { answered } = await openPairs(
      page,
      baseURL!,
      request,
      apiURL,
      (current) => bodyOf(current, [baseProgram()]),
    );

    await expect(numberField(page, "pairs")).toBeVisible();
    await expect.poll(() => rowCount(page)).toBe(0);
    await expect(page.locator("iframe")).toHaveCount(0);

    answered.use(analysesBody([]));
    await focusUntil(page, () => answered.urls.length > 1);
    await expect(numberField(page, "pairs")).toBeVisible();
    await expect.poll(() => rowCount(page)).toBe(0);
    expect(errors).toEqual([]);
  });

  test("raises a number of 0, a negative number and a decimal number to a whole number of at least 1", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openPairs(page, baseURL!, request, apiURL, (lesson) =>
      bodyOf(lesson, [baseProgram(), withLiteral("20"), stranger()]),
    );
    await expect.poll(() => rowCount(page)).toBe(2);

    for (const typed of ["0", "-3"]) {
      await setNumber(page, "pairs", typed);
      await expect(numberField(page, "pairs")).toHaveValue("1");
      await expect.poll(() => rowCount(page)).toBe(1);
      await setNumber(page, "pairs", 3);
      await expect.poll(() => rowCount(page)).toBe(3);
    }

    await setNumber(page, "pairs", "2.9");
    await expect.poll(() => rowCount(page)).toBe(2);
    await expect(numberField(page, "pairs")).toHaveValue("2");
  });

  test("shows no row when the number field is cleared and the rows again with a number (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openPairs(page, baseURL!, request, apiURL, (lesson) =>
      bodyOf(lesson, [baseProgram(), withLiteral("20"), stranger()]),
    );
    await expect.poll(() => rowCount(page)).toBe(2);

    await numberField(page, "pairs").fill("");

    await expect.poll(() => rowCount(page)).toBe(0);
    await expect(numberField(page, "pairs")).toHaveValue("");
    await setNumber(page, "pairs", 2);
    await expect.poll(() => rowCount(page)).toBe(2);
  });

  test("keeps only the rows of the last number when the number changes twice in a row", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const programs = Array.from({ length: 9 }, (_, index) =>
      withLiteral(String(10 + index)),
    );
    await openPairs(page, baseURL!, request, apiURL, (lesson) =>
      bodyOf(lesson, programs),
    );
    await expect.poll(() => rowCount(page)).toBe(2);

    await setNumber(page, "pairs", 30);
    await setNumber(page, "pairs", 3);

    await expect.poll(() => rowCount(page)).toBe(3);
    const settled = await shownPairs(page, ids);
    await page.reload();
    await numberField(page, "pairs").waitFor();
    await setNumber(page, "pairs", 3);
    await expect.poll(() => rowCount(page)).toBe(3);
    expect(await shownPairs(page, ids)).toEqual(settled);
  });

  test("pairs a student with the own older solution (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openPairs(page, baseURL!, request, apiURL, (lesson) =>
      analysesBody([
        studentOf(lesson, {
          id: 1001,
          ast: baseProgram(),
          solutionId: 1,
          latest: false,
        }),
        studentOf(lesson, { id: 1001, ast: withLiteral("20"), solutionId: 2 }),
      ]),
    );

    await expect.poll(() => shownPairs(page, ids)).toEqual([pair(1001, 1001)]);
    await expect(
      page.getByText(nicknameFor(1001), { exact: true }),
    ).toHaveCount(2);
  });

  test("shows both rows of two analyses which share the stored solution", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openPairs(page, baseURL!, request, apiURL, (lesson) =>
      analysesBody([
        studentOf(lesson, { id: 1001, ast: baseProgram(), solutionId: 5 }),
        studentOf(lesson, { id: 1002, ast: withLiteral("20"), solutionId: 5 }),
        studentOf(lesson, { id: 1003, ast: stranger(), solutionId: 6 }),
      ]),
    );
    await setNumber(page, "pairs", 9);

    await expectPairs(page, ["1001-1002", "1001-1003", "1002-1003"]);
    await setNumber(page, "pairs", 2);
    await expect.poll(() => rowCount(page)).toBe(2);
    await setNumber(page, "pairs", 9);
    await expectPairs(page, ["1001-1002", "1001-1003", "1002-1003"]);
  });

  test("shows a solution in every pair it takes part in", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openPairs(page, baseURL!, request, apiURL, (lesson) =>
      bodyOf(lesson, [baseProgram(), withLiteral("20"), stranger()]),
    );
    await setNumber(page, "pairs", 3);

    await expect.poll(() => rowCount(page)).toBe(3);
    for (const id of [1001, 1002, 1003]) {
      await expect(
        page.getByText(nicknameFor(id), { exact: true }),
      ).toHaveCount(2);
    }
  });

  test("shows each student by the nickname of the id, once per side, without a note about the identity", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openPairs(page, baseURL!, request, apiURL, (lesson) =>
      bodyOf(lesson, [baseProgram(), withLiteral("20")]),
    );

    await expect.poll(() => rowCount(page)).toBe(1);
    for (const id of [1001, 1002]) {
      await expect(
        page.getByText(nicknameFor(id), { exact: true }),
      ).toHaveCount(1);
    }
    await expect(page.getByText("Unable to decrypt identity")).toHaveCount(0);
  });

  test("keeps the number and the rows when the analyses are asked for again", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { answered, lesson } = await openPairs(
      page,
      baseURL!,
      request,
      apiURL,
      (current) =>
        bodyOf(current, [baseProgram(), withLiteral("20"), stranger()]),
    );
    await setNumber(page, "pairs", 3);
    await expect.poll(() => rowCount(page)).toBe(3);
    const before = await shownPairs(page, ids);

    answered.use(
      bodyOf(lesson, [baseProgram(), withLiteral("20"), stranger()]),
    );
    await focusUntil(page, () => answered.urls.length > 1);

    await expect(numberField(page, "pairs")).toHaveValue("3");
    await expect.poll(() => shownPairs(page, ids)).toEqual(before);
  });
});
