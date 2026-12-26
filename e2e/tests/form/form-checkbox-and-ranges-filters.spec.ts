import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  AnalysisLesson,
  addFilter,
  analysisPaths,
  chooseFrench,
  chooseFunction,
  createEmptyLesson,
  criteria,
  expectKnownDefect,
  expectRange,
  filterHeading,
  getAnalysisLesson,
  openAnalysis,
  press,
  readChartPoints,
  readOut,
  removeFilter,
  stubApps,
  thumbs,
} from "./form-checkbox-and-ranges-helpers";

// The three solutions of the lesson have 0, 1 and 2 statements, which are the
// three points of the chart from the left to the right, all drawn solid while
// they match every filter and faded when they do not.
const solid = (ticks: number[]): { tick: number; solid: boolean }[] =>
  [0, 1, 2].map((tick) => ({ tick, solid: ticks.includes(tick) }));

const matches = async (
  page: Parameters<typeof readChartPoints>[0],
): Promise<{ tick: number; solid: boolean }[]> =>
  (await readChartPoints(page)).map(({ tick, solid }) => ({ tick, solid }));

test.describe("filters of the analysis page", () => {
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

  test("draws every point solid while the range is the whole range of the data", async ({
    page,
  }) => {
    await expect
      .poll(() => matches(page), { message: "before the filter" })
      .toEqual(solid([0, 1, 2]));

    const form = await addFilter(page, criteria.statement);
    await expectRange(form, 0, 2);

    await expect
      .poll(() => matches(page), { message: "with the whole range" })
      .toEqual(solid([0, 1, 2]));
  });

  test("fades the points which lie outside the range when the range is narrowed", async ({
    page,
  }) => {
    const form = await addFilter(page, criteria.statement);

    await press(page, thumbs(form).nth(0), "ArrowRight");
    await expectRange(form, 1, 2);

    await expect
      .poll(() => matches(page), { message: "lower end raised" })
      .toEqual(solid([1, 2]));

    await press(page, thumbs(form).nth(1), "ArrowLeft");
    await expectRange(form, 1, 1);

    await expect
      .poll(() => matches(page), { message: "upper end lowered" })
      .toEqual(solid([1]));
  });

  test("draws the points solid again when the range is widened", async ({
    page,
  }) => {
    const form = await addFilter(page, criteria.statement);
    await press(page, thumbs(form).nth(0), "ArrowRight", 2);
    await expectRange(form, 2, 2);
    await expect
      .poll(() => matches(page), { message: "narrowed" })
      .toEqual(solid([2]));

    await press(page, thumbs(form).nth(0), "ArrowLeft", 2);
    await expectRange(form, 0, 2);

    await expect
      .poll(() => matches(page), { message: "widened" })
      .toEqual(solid([0, 1, 2]));
  });

  test("draws the points solid again when the narrowed filter is removed", async ({
    page,
  }) => {
    const form = await addFilter(page, criteria.statement);
    await press(page, thumbs(form).nth(0), "ArrowRight");
    await expect
      .poll(() => matches(page), { message: "narrowed" })
      .toEqual(solid([1, 2]));

    await removeFilter(page, criteria.statement);

    await expect(filterHeading(page, criteria.statement)).toHaveCount(0);
    await expect
      .poll(() => matches(page), { message: "removed" })
      .toEqual(solid([0, 1, 2]));
  });

  test("starts from the whole range again when a removed filter is added again", async ({
    page,
  }) => {
    const form = await addFilter(page, criteria.loop);
    await expectRange(form, 0, 1);
    await press(page, thumbs(form).nth(0), "ArrowRight");
    await expectRange(form, 1, 1);

    await removeFilter(page, criteria.loop);
    const again = await addFilter(page, criteria.loop);

    await expectRange(again, 0, 1);
  });

  test("keeps a separate range for every filter", async ({ page }) => {
    const loop = await addFilter(page, criteria.loop);
    const statement = await addFilter(page, criteria.statement);
    await expectRange(loop, 0, 1);
    await expectRange(statement, 0, 2);

    await press(page, thumbs(statement).nth(0), "ArrowRight");

    await expectRange(statement, 1, 2);
    await expectRange(loop, 0, 1);

    await press(page, thumbs(loop).nth(1), "ArrowLeft");

    await expectRange(loop, 0, 0);
    await expectRange(statement, 1, 2);
  });

  test("fades a point which fails any one of two filters", async ({ page }) => {
    const statement = await addFilter(page, criteria.statement);
    const expression = await addFilter(page, criteria.expression);
    await press(page, thumbs(statement).nth(0), "ArrowRight");
    await expect
      .poll(() => matches(page), { message: "one filter" })
      .toEqual(solid([1, 2]));

    await press(page, thumbs(expression).nth(0), "End");
    await expectRange(expression, 3, 3);

    await expect
      .poll(() => matches(page), { message: "two filters" })
      .toEqual(solid([2]));
  });

  test("shows the labels in the language of the header", async ({ page }) => {
    await chooseFrench(page);
    await expect(
      page.getByRole("checkbox", { name: "Regroupement automatique" }),
    ).toBeVisible();

    for (const criterion of Object.values(criteria)) {
      const form = await addFilter(page, criterion);

      await expect(
        form.getByText(criterion.labelFrench, { exact: true }),
      ).toBeVisible();
      await expect(readOut(form)).toHaveText(/^\d+ - \d+$/);
    }
    await expectRange(page.getByTestId(criteria.loop.form), 0, 1);
    await expectRange(page.getByTestId(criteria.statement.form), 0, 2);
  });

  test("keeps the value of the upper end when the range of the data grows after a thumb was moved (known quirk?)", async ({
    page,
  }) => {
    // the control: an untouched filter follows the range of the chosen function
    const control = await addFilter(page, criteria.builtInFunctionCall);
    await chooseFunction(page, "motion_movesteps");
    await expectRange(control, 0, 1);
    await chooseFunction(page, "");
    await expectRange(control, 0, 2);
    await removeFilter(page, criteria.builtInFunctionCall);

    const form = await addFilter(page, criteria.builtInFunctionCall);
    await chooseFunction(page, "motion_movesteps");
    await expectRange(form, 0, 1);
    await press(page, thumbs(form).nth(0), "ArrowRight");
    await press(page, thumbs(form).nth(0), "ArrowLeft");
    await expectRange(form, 0, 1);

    await chooseFunction(page, "");

    // the data range is 0 to 2 again, the upper end of the filter stayed at 1
    await expect(thumbs(form).nth(1)).toHaveAttribute("aria-valuemax", "2");
    await expectRange(form, 0, 1);
  });
});

test.describe("filters of the analysis page without a solution", () => {
  test.beforeEach(async ({ context, page }) => {
    await useAdminUser(context);
    await stubApps(page);
  });

  test("breaks the page when a filter is added to a task which has no solution (known defect)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const empty = await createEmptyLesson(request, apiURL);
    await openAnalysis(
      page,
      baseURL!,
      `/class/${empty.classId}/session/${empty.sessionId}/task/${empty.taskId}/analysis`,
    );
    await expect(page.getByTestId("add-filter")).toBeVisible();
    await expect(page.getByTestId("loop-filter-form")).toHaveCount(0);

    await page
      .getByTestId("add-filter")
      .locator('[data-part="trigger"]')
      .click();
    await page
      .locator('[data-scope="select"][data-part="content"][data-state="open"]')
      .getByTestId("select-option-loop")
      .click();

    // correct: the filter is added as on any other task
    await expectKnownDefect(
      expect(page.getByTestId("loop-filter-form")).toBeVisible({
        timeout: 3000,
      }),
    );
    // seen: the whole page is replaced by the error text of the app
    await expect(
      page.getByText(/Application error: a client-side exception/),
    ).toBeVisible();
    await expect(page.getByTestId("add-filter")).toHaveCount(0);
  });
});
