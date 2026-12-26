import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { chooseFrench } from "../task/solve-load-helpers";
import {
  drawnPicture,
  legendOf,
  looksOf,
  named,
  openChart,
  readPicture,
  type Student,
} from "./chart-points-helpers";
import { chooseOption } from "./analysis-page-helpers";

/** The four kinds of student, one point each, from the left to the right. */
const kinds: Student[] = [
  { statements: 1, tests: [true] },
  { statements: 2, tests: [true, false] },
  { statements: 3, tests: [false] },
  { statements: 4, tests: [] },
];

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the points of the chart by category", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("draws no point and no legend entry for a task without analyses", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, []);

    const picture = await drawnPicture(page);

    expect(picture.circles).toEqual([]);
    expect(picture.symbols).toEqual([]);
    expect(legendOf(picture)).toEqual([]);
  });

  test("draws a solid green point of radius 8 for a student whose tests all pass", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, [
      { statements: 2, tests: [true, true] },
    ]);

    await expect
      .poll(async () => looksOf(await readPicture(page)))
      .toEqual(["green"]);

    const picture = await readPicture(page);
    expect(picture.circles).toHaveLength(1);
    expect(picture.circles[0].r).toBe(8);
    expect(picture.circles[0].fill.kind).toBe("solid");
    expect(picture.circles[0].fill.rgba).toBe("39,174,96,1.00");
    expect(legendOf(picture)).toEqual(["All tests pass"]);
    expect(named(picture.legend[0].box!)).toBe("green");
  });

  test("draws an orange patterned point for a student who passes some of the tests", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, [
      { statements: 2, tests: [true, false] },
    ]);

    await expect
      .poll(async () => looksOf(await readPicture(page)))
      .toEqual(["orange pattern"]);

    const picture = await readPicture(page);
    expect(picture.circles[0].r).toBe(8);
    expect(picture.circles[0].fill.rgba).toBe("243,156,18,1.00");
    expect(legendOf(picture)).toEqual(["Some tests pass"]);
    expect(named(picture.legend[0].box!)).toBe("orange pattern");
  });

  test("draws a red patterned point for a student who passes no test", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, [
      { statements: 2, tests: [false, false] },
    ]);

    await expect
      .poll(async () => looksOf(await readPicture(page)))
      .toEqual(["red pattern"]);

    const picture = await readPicture(page);
    expect(picture.circles[0].r).toBe(8);
    expect(picture.circles[0].fill.rgba).toBe("231,76,60,1.00");
    expect(legendOf(picture)).toEqual(["No test passes"]);
    expect(named(picture.legend[0].box!)).toBe("red pattern");
  });

  test("draws a purple patterned point named without tests for a student with no test", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, [
      { statements: 2, tests: [] },
    ]);

    await expect
      .poll(async () => looksOf(await readPicture(page)))
      .toEqual(["purple pattern"]);

    const picture = await readPicture(page);
    expect(picture.circles[0].r).toBe(8);
    expect(picture.circles[0].fill.rgba).toBe("155,89,182,1.00");
    expect(legendOf(picture)).toEqual(["Without tests"]);
    expect(named(picture.legend[0].box!)).toBe("purple pattern");
  });

  test("draws the four kinds of student with their own colours, patterns and legend entries", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, kinds);

    await expect
      .poll(async () => looksOf(await readPicture(page)))
      .toEqual(["green", "orange pattern", "red pattern", "purple pattern"]);

    const picture = await readPicture(page);
    expect(legendOf(picture)).toEqual([
      "All tests pass",
      "Some tests pass",
      "No test passes",
      "Without tests",
    ]);
    expect(picture.legend.map((entry) => named(entry.box!))).toEqual(
      picture.circles.map((circle) => named(circle.fill)),
    );
    // the three patterns are three different shapes
    const inks = picture.circles.slice(1).map((circle) => circle.fill.ink);
    expect(new Set(inks).size).toBe(3);
    expect(inks.every((ink) => ink! > 0)).toBe(true);
  });

  test("names the categories in French when the language is French", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, kinds);
    await expect
      .poll(async () => legendOf(await readPicture(page)))
      .toHaveLength(4);

    await chooseFrench(page);

    await expect
      .poll(async () => legendOf(await readPicture(page)))
      .toEqual([
        "Tous les tests réussissent",
        "Certains tests réussissent",
        "Aucun test ne réussit",
        "Sans tests",
      ]);
    expect(looksOf(await readPicture(page))).toEqual([
      "green",
      "orange pattern",
      "red pattern",
      "purple pattern",
    ]);
  });

  test("keeps the category of every student when the axes change, and moves the points", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, kinds);
    await expect
      .poll(async () => looksOf(await readPicture(page)))
      .toHaveLength(4);
    const before = await readPicture(page);
    expect(
      new Set(before.circles.map((circle) => circle.y)).size,
    ).toBeGreaterThan(1);

    await chooseOption(page, "analysis-y-axis", "expression");

    await expect
      .poll(async () => {
        const picture = await readPicture(page);

        return new Set(picture.circles.map((circle) => circle.y)).size;
      })
      .toBe(1);
    const after = await readPicture(page);
    expect(looksOf(after)).toEqual(looksOf(before));
    expect(legendOf(after)).toEqual(legendOf(before));
    // the points keep their order from the left to the right
    expect(after.circles.map((circle) => circle.x)).toEqual(
      [...after.circles.map((circle) => circle.x)].sort((p, q) => p - q),
    );
  });
});
