import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  calling,
  chartTooltip,
  nicknameFor,
  openCounts,
  putOnX,
  putOnY,
  selectValue,
  sweepChart,
} from "./criteria-declarations-helpers";

// three students (declarations, calls): (1, 0), (2, 1) and (3, 4)
const programs = [calling(1, 0), calling(2, 1), calling(3, 4)];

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

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the axes of function declarations and custom function calls", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("puts every solution at its number of declarations on the x axis and at its number of calls on the y axis", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openCounts(page, baseURL!, request, apiURL, programs);

    await putOnX(page, "functionDeclaration");
    await putOnY(page, "customFunctionCall");

    await expect(selectValue(page, "analysis-x-axis")).toHaveText(
      "Function Declaration",
    );
    await expect(selectValue(page, "analysis-y-axis")).toHaveText(
      "Custom Function Calls",
    );
    await expect
      .poll(async () => (await places(page))[nicknameFor(1003)]?.[0], {
        timeout: 30000,
      })
      .toBe(3);
    const after = await places(page);
    expect(after[nicknameFor(1001)]).toEqual([1, 0]);
    expect(after[nicknameFor(1002)]).toEqual([2, 1]);
    expect(after[nicknameFor(1003)]).toEqual([3, 4]);
    // the tooltip names both axes
    await expect(chartTooltip(page).first()).toContainText(
      "Function Declaration",
    );
    await expect(chartTooltip(page).first()).toContainText(
      "Custom Function Calls",
    );
  });

  test("puts every solution at its number of calls on the x axis and at its number of declarations on the y axis", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openCounts(page, baseURL!, request, apiURL, programs);

    await putOnX(page, "customFunctionCall");
    await putOnY(page, "functionDeclaration");

    await expect(selectValue(page, "analysis-x-axis")).toHaveText(
      "Custom Function Calls",
    );
    await expect(selectValue(page, "analysis-y-axis")).toHaveText(
      "Function Declaration",
    );
    await expect
      .poll(async () => (await places(page))[nicknameFor(1003)]?.[0], {
        timeout: 30000,
      })
      .toBe(4);
    const after = await places(page);
    expect(after[nicknameFor(1001)]).toEqual([0, 1]);
    expect(after[nicknameFor(1002)]).toEqual([1, 2]);
    expect(after[nicknameFor(1003)]).toEqual([4, 3]);
  });
});
