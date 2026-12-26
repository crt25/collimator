import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  AnalysisLesson,
  analysisPaths,
  computingText,
  getAnalysisLesson,
  groupingBox,
  groupingRoot,
  openAnalysis,
  readChartPoints,
  stubApps,
} from "./form-checkbox-and-ranges-helpers";

// The three solutions of the lesson show three round points of the chart, one
// for each number of statements; with the automatic grouping they are one.
const manualPoints = [
  { tick: 0, color: "red", solid: true },
  { tick: 1, color: "red", solid: true },
  { tick: 2, color: "red", solid: true },
];
const automaticPoints = [{ tick: 1, color: "purple", solid: true }];

test.describe("checkbox of the analysis page", () => {
  let lesson: AnalysisLesson;

  test.beforeEach(
    async ({ context, page, baseURL, request, apiURL, browser }, testInfo) => {
      test.setTimeout(240_000);
      await useAdminUser(context);
      await stubApps(page);
      lesson = await getAnalysisLesson(
        testInfo.file,
        browser,
        baseURL!,
        request,
        apiURL,
      );
      await openAnalysis(page, baseURL!, analysisPaths(lesson).analysis);
    },
  );

  test("starts unticked, with its label, and carries no test id or mark", async ({
    page,
  }) => {
    await expect(groupingBox(page)).toBeVisible();
    await expect(groupingBox(page)).not.toBeChecked();
    await expect(groupingBox(page)).toBeEnabled();
    await expect(groupingRoot(page)).toHaveAttribute("data-state", "unchecked");
    await expect(groupingRoot(page)).toHaveText("Automatic Grouping");
    await expect(groupingRoot(page)).not.toHaveAttribute("data-testid", /.+/);
    await expect(page.getByText("Edited", { exact: true })).toHaveCount(0);
    await expect(page.getByText(computingText)).toHaveCount(0);
  });

  test("ticks at once with a click on the box, with no question and no mark", async ({
    page,
  }) => {
    await groupingRoot(page).locator('[data-part="control"]').click();

    await expect(groupingBox(page)).toBeChecked();
    await expect(groupingRoot(page)).toHaveAttribute("data-state", "checked");
    await expect(page.getByTestId("confirmation-modal")).toHaveCount(0);
    await expect(page.getByText("Edited", { exact: true })).toHaveCount(0);
  });

  test("ticks and unticks with a click on the label text", async ({ page }) => {
    await page.getByText("Automatic Grouping", { exact: true }).click();

    await expect(groupingBox(page)).toBeChecked();

    await page.getByText("Automatic Grouping", { exact: true }).click();

    await expect(groupingBox(page)).not.toBeChecked();
    await expect(groupingRoot(page)).toHaveAttribute("data-state", "unchecked");
  });

  test("ticks and unticks with the space key and keeps the focus", async ({
    page,
  }) => {
    await groupingBox(page).focus();
    await expect(groupingBox(page)).toBeFocused();

    await page.keyboard.press("Space");

    await expect(groupingBox(page)).toBeChecked();
    await expect(groupingBox(page)).toBeFocused();

    await page.keyboard.press("Space");

    await expect(groupingBox(page)).not.toBeChecked();
    await expect(groupingBox(page)).toBeFocused();
  });

  test("groups the solutions by itself when it is ticked and leaves no notice of the computation", async ({
    page,
  }) => {
    await expect
      .poll(() => readChartPoints(page), { message: "points before" })
      .toEqual(manualPoints);

    await groupingRoot(page).click();

    await expect(groupingBox(page)).toBeChecked();
    // the notice is gone as soon as the groups are there
    await expect(page.getByText(computingText)).toHaveCount(0);
    await expect
      .poll(() => readChartPoints(page), { message: "points after" })
      .toEqual(automaticPoints);
    await expect(groupingBox(page)).toBeChecked();
  });

  test("shows the manual groups again when it is unticked", async ({
    page,
  }) => {
    await groupingRoot(page).click();
    await expect
      .poll(() => readChartPoints(page), { message: "automatic" })
      .toEqual(automaticPoints);

    await groupingRoot(page).click();

    await expect(groupingBox(page)).not.toBeChecked();
    await expect(page.getByText(computingText)).toHaveCount(0);
    await expect
      .poll(() => readChartPoints(page), { message: "manual again" })
      .toEqual(manualPoints);
  });
});
