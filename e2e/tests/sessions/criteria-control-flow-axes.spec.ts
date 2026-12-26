import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  chartTooltip,
  mixed,
  nicknameFor,
  openCounts,
  putOnX,
  putOnY,
  selectValue,
  sweepChart,
} from "./criteria-control-flow-helpers";

// three students (conditions, loops): (0, 2), (1, 0) and (3, 1)
const programs = [mixed(0, 2), mixed(1, 0), mixed(3, 1)];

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

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the axes of conditions and loops", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("puts every solution at its number of conditions on the x axis", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openCounts(page, baseURL!, request, apiURL, programs);
    await putOnX(page, "condition");

    await expect(selectValue(page, "analysis-x-axis")).toHaveText("If");
    await expect
      .poll(async () => (await places(page))[nicknameFor(1001)]?.[0], {
        timeout: 30000,
      })
      .toBe(0);
    const after = await places(page);
    expect(after[nicknameFor(1001)][0]).toBe(0);
    expect(after[nicknameFor(1002)][0]).toBe(1);
    expect(after[nicknameFor(1003)][0]).toBe(3);
    // the tooltip names the axis
    await expect(chartTooltip(page).first()).toContainText("If");
  });

  test("puts every solution at its number of loops on the y axis", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openCounts(page, baseURL!, request, apiURL, programs);

    await putOnY(page, "loop");

    await expect(selectValue(page, "analysis-y-axis")).toHaveText("Loop");
    await expect
      .poll(async () => (await places(page))[nicknameFor(1001)]?.[1], {
        timeout: 30000,
      })
      .toBe(2);
    const after = await places(page);
    expect(after[nicknameFor(1002)][1]).toBe(0);
    expect(after[nicknameFor(1003)][1]).toBe(1);
    await expect(chartTooltip(page).first()).toContainText("Loop");
  });
});
