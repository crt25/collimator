import { Page } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  aside,
  axes,
  chooseOption,
  openShapes,
  put,
  type AxisValue,
} from "./chart-axes-helpers";
import { plotOf, readLines, recordLines } from "./chart-rendering-helpers";

type Ticks = { x: string[]; y: string[] };

/** The numbers written along the two axes of the picture now, as texts. */
const ticksOf = async (page: Page): Promise<Ticks> => {
  const { lines, texts } = await readLines(page);
  if (lines.length === 0) {
    return { x: [], y: [] };
  }
  const plot = plotOf(lines);
  const numbers = texts.filter((text) => /^[-\d.,]+$/.test(text.text));

  return {
    x: numbers
      .filter((text) => text.y > plot.bottom + 8)
      .sort((a, b) => a.x - b.x)
      .map((text) => text.text),
    y: numbers
      .filter((text) => text.x < plot.left - 4)
      .sort((a, b) => b.y - a.y)
      .map((text) => text.text),
  };
};

/** Whether the ticks are whole numbers, at least two, going up by one. */
const wholeSteps = (ticks: string[]): boolean =>
  ticks.length >= 2 &&
  ticks.every((tick) => /^\d+$/.test(tick)) &&
  ticks.every(
    (tick, index) => index === 0 || Number(tick) > Number(ticks[index - 1]),
  );

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the scales of the axes", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  for (const { value, name } of axes) {
    test(`writes only whole numbers along the x axis when it shows ${name}`, async ({
      page,
      baseURL,
      request,
      apiURL,
    }) => {
      await recordLines(page);
      await openShapes(page, baseURL!, request, apiURL);
      await put(page, "y", aside(value));

      await put(page, "x", value);

      await expect
        .poll(async () => wholeSteps((await ticksOf(page)).x), {
          message: "the numbers along the x axis are whole",
        })
        .toBe(true);
      expect(wholeSteps((await ticksOf(page)).y)).toBe(true);
    });
  }

  test("writes only whole numbers along the y axis for every criterion", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await recordLines(page);
    await openShapes(page, baseURL!, request, apiURL);
    await put(page, "x", "condition");
    for (const { value } of axes.filter(({ value }) => value !== "condition")) {
      await put(page, "y", value as AxisValue);

      await expect
        .poll(async () => wholeSteps((await ticksOf(page)).y), {
          message: `the numbers along the y axis are whole for ${value}`,
        })
        .toBe(true);
    }
  });

  test("rescales only the axis that changes", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await recordLines(page);
    await openShapes(page, baseURL!, request, apiURL);
    await expect
      .poll(async () => (await ticksOf(page)).x.length)
      .toBeGreaterThan(1);
    const before = await ticksOf(page);

    await chooseOption(page, "analysis-x-axis", "loop");

    // the loops of the three analyses are 1, 2 and 3: the x numbers change
    await expect
      .poll(async () => (await ticksOf(page)).x)
      .not.toEqual(before.x);
    const after = await ticksOf(page);
    expect(wholeSteps(after.x)).toBe(true);
    expect(Number(after.x[0])).toBeLessThanOrEqual(1);
    expect(Number(after.x[after.x.length - 1])).toBeGreaterThanOrEqual(3);
    expect(Number(after.x[after.x.length - 1])).toBeLessThan(
      Number(before.x[before.x.length - 1]),
    );
    expect(after.y).toEqual(before.y);
  });
});
