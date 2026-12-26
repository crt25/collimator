/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { Page } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  analysesBody,
  chooseOption,
  groupHeadings,
  sweepBoxes,
  toggleGrouping,
} from "./chart-axes-helpers";
import {
  cardOf,
  comparisonTag,
  modal,
  nicknameFor,
  openComparison,
  students,
  waitForShown,
} from "./code-comparison-helpers";
import { openChart } from "./chart-points-helpers";
import { placesAfter } from "./chart-tooltip-helpers";

/** Opens the viewer of the card of the student and returns its dialog. */
const viewerOf = async (page: Page, name: string) => {
  await cardOf(page, name)
    .locator("iframe")
    .locator("xpath=../../button")
    .click();
  await expect(modal(page).dialog).toBeVisible();

  return modal(page).dialog;
};

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the axes in the viewer and in the groups", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("names the chosen criteria, with the numbers of the solution, in the footer of the viewer", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { app } = await openComparison(
      page,
      baseURL!,
      request,
      apiURL,
      (lesson) =>
        analysesBody(
          students(lesson, [
            { statements: 3, tests: [true, true, false] },
            { statements: 7, tests: [true, false, false] },
          ]),
        ),
    );
    await comparisonTag(page, nicknameFor(1002)).click();
    await waitForShown(app, 1);
    await chooseOption(page, "analysis-x-axis", "loop");
    await chooseOption(page, "analysis-y-axis", "condition");

    const dialog = await viewerOf(page, nicknameFor(1002));

    await expect(dialog).toContainText("Loop: 0");
    await expect(dialog).toContainText("If: 0");
    await expect(dialog).not.toContainText("Statement: ");
    await expect(dialog).not.toContainText("Passed Tests: ");
  });

  test("puts the group points at the mean of the new criteria when the axes change with automatic grouping on", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, [
      { statements: 1, tests: [true, true, true], starred: true },
      { statements: 2, tests: [true, true, false] },
      { statements: 29, tests: [true, false, false], starred: true },
      { statements: 30, tests: [false, false, false] },
    ]);
    await toggleGrouping(page);
    await expect(groupHeadings(page)).toHaveText(["Group: A", "Group: B"]);
    const means = async () =>
      (await sweepBoxes(page, await placesAfter(page, 2))).map(
        ({ xName, x, yName, y }) => [xName, x, yName, y],
      );
    await expect.poll(means, { timeout: 30000 }).toEqual([
      ["Statement", 1.5, "Passed Tests", 2.5],
      ["Statement", 29.5, "Passed Tests", 0.5],
    ]);

    await chooseOption(page, "analysis-x-axis", "test");

    await expect.poll(means, { timeout: 30000 }).toEqual([
      ["Passed Tests", 0.5, "Statement", 29.5],
      ["Passed Tests", 2.5, "Statement", 1.5],
    ]);
  });
});
