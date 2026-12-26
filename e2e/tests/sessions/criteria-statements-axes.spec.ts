import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  chartTooltip,
  counting,
  nicknameFor,
  openCounts,
  putOnX,
  putOnY,
  selectValue,
  sweepChart,
} from "./criteria-statements-helpers";

// three students (statements, expressions): (4, 3), (7, 1) and (10, 6)
const programs = [counting(4, 3), counting(7, 1), counting(10, 6)];

/** The place of every student on the chart: name -> [x, y]. */
const places = async (
  page: Parameters<typeof sweepChart>[0],
): Promise<Record<string, number[]>> =>
  Object.fromEntries(
    (await sweepChart(page)).map((point) => [
      point.names[0],
      [point.x, point.y],
    ]),
  );

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the axes of statements and expressions", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("puts every solution at its number of statements on the x axis, which is the default", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openCounts(page, baseURL!, request, apiURL, programs);

    await expect(selectValue(page, "analysis-x-axis")).toHaveText("Statement");
    await expect
      .poll(async () => (await places(page))[nicknameFor(1001)]?.[0], {
        timeout: 30000,
      })
      .toBe(4);
    const after = await places(page);
    expect(after[nicknameFor(1002)][0]).toBe(7);
    expect(after[nicknameFor(1003)][0]).toBe(10);
    // the tooltip names the axis
    await expect(chartTooltip(page).first()).toContainText("Statement");
  });

  test("puts every solution at its number of statements on the y axis", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openCounts(page, baseURL!, request, apiURL, programs);
    await putOnX(page, "expression");

    await putOnY(page, "statement");

    await expect(selectValue(page, "analysis-y-axis")).toHaveText("Statement");
    await expect
      .poll(async () => (await places(page))[nicknameFor(1001)]?.[1], {
        timeout: 30000,
      })
      .toBe(4);
    const after = await places(page);
    expect(after[nicknameFor(1002)][1]).toBe(7);
    expect(after[nicknameFor(1003)][1]).toBe(10);
  });

  test("puts every solution at its number of expressions on the x axis", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openCounts(page, baseURL!, request, apiURL, programs);

    await putOnX(page, "expression");

    await expect(selectValue(page, "analysis-x-axis")).toHaveText("Expression");
    await expect
      .poll(async () => (await places(page))[nicknameFor(1001)]?.[0], {
        timeout: 30000,
      })
      .toBe(3);
    const after = await places(page);
    expect(after[nicknameFor(1002)][0]).toBe(1);
    expect(after[nicknameFor(1003)][0]).toBe(6);
    await expect(chartTooltip(page).first()).toContainText("Expression");
  });

  test("puts every solution at its number of expressions on the y axis", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openCounts(page, baseURL!, request, apiURL, programs);

    await putOnY(page, "expression");

    await expect(selectValue(page, "analysis-y-axis")).toHaveText("Expression");
    await expect
      .poll(async () => (await places(page))[nicknameFor(1001)]?.[1], {
        timeout: 30000,
      })
      .toBe(3);
    const after = await places(page);
    expect(after[nicknameFor(1002)][1]).toBe(1);
    expect(after[nicknameFor(1003)][1]).toBe(6);
  });

  test("puts a solution with more than 100 statements at its real number on the x axis", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openCounts(page, baseURL!, request, apiURL, [
      counting(5),
      counting(130),
    ]);

    await expect
      .poll(async () => (await places(page))[nicknameFor(1002)]?.[0], {
        timeout: 30000,
      })
      .toBe(130);
    expect((await places(page))[nicknameFor(1001)][0]).toBe(5);
  });
});
