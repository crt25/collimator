import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  AnalysisLesson,
  addFilter,
  analysisPaths,
  chooseFunction,
  chooseSubTask,
  clickTrack,
  criteria,
  dragThumb,
  expectRange,
  getAnalysisLesson,
  openAnalysis,
  press,
  readOut,
  stubApps,
  thumbs,
} from "./form-checkbox-and-ranges-helpers";

// The three solutions of the lesson give these ranges (the lowest and the
// highest value of the criterion over all solutions).
const ranges: [keyof typeof criteria, number, number][] = [
  ["condition", 0, 0],
  ["expression", 0, 3],
  ["customFunctionCall", 0, 0],
  ["builtInFunctionCall", 0, 2],
  ["functionDeclaration", 0, 0],
  ["loop", 0, 1],
  ["statement", 0, 2],
  ["test", 0, 0],
];

test.describe("range inputs of the analysis filters", () => {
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

  test("shows the whole range of the data for a new filter, not the stored 0 and 100", async ({
    page,
  }) => {
    const form = await addFilter(page, criteria.loop);

    await expect(
      form.getByText("Number of loops", { exact: true }),
    ).toBeVisible();
    await expect(readOut(form)).toHaveText("0 - 1");
    await expect(form).not.toContainText("100");
    await expect(thumbs(form)).toHaveCount(2);
  });

  test("puts the thumbs at the ends and gives them the bounds of the range", async ({
    page,
  }) => {
    const form = await addFilter(page, criteria.loop);

    const lower = thumbs(form).nth(0);
    const upper = thumbs(form).nth(1);
    await expect(lower).toHaveAttribute("aria-valuenow", "0");
    await expect(upper).toHaveAttribute("aria-valuenow", "1");
    for (const thumb of [lower, upper]) {
      await expect(thumb).toHaveAttribute("aria-valuemin", "0");
      await expect(thumb).toHaveAttribute("aria-valuemax", "1");
    }
  });

  test("raises the lower value by one with the right arrow and keeps the upper one", async ({
    page,
  }) => {
    const form = await addFilter(page, criteria.expression);
    await expectRange(form, 0, 3);

    await press(page, thumbs(form).nth(0), "ArrowRight");

    await expectRange(form, 1, 3);
  });

  test("lowers the upper value by one with the left arrow and keeps the lower one", async ({
    page,
  }) => {
    const form = await addFilter(page, criteria.expression);

    await press(page, thumbs(form).nth(1), "ArrowLeft");

    await expectRange(form, 0, 2);
  });

  test("moves a thumb to its bound with Home and End, and the upper one never below the lower", async ({
    page,
  }) => {
    const form = await addFilter(page, criteria.expression);
    await press(page, thumbs(form).nth(0), "ArrowRight");
    await expectRange(form, 1, 3);

    await press(page, thumbs(form).nth(1), "Home");

    await expectRange(form, 1, 1);

    await press(page, thumbs(form).nth(1), "End");

    await expectRange(form, 1, 3);

    await press(page, thumbs(form).nth(0), "Home");

    await expectRange(form, 0, 3);

    await press(page, thumbs(form).nth(0), "End");

    await expectRange(form, 3, 3);
  });

  test("does not let the lower thumb pass the upper one", async ({ page }) => {
    const form = await addFilter(page, criteria.expression);
    await press(page, thumbs(form).nth(1), "ArrowLeft");
    await expectRange(form, 0, 2);

    await press(page, thumbs(form).nth(0), "ArrowRight", 5);

    await expectRange(form, 2, 2);
  });

  test("does not let the upper thumb pass the lower one", async ({ page }) => {
    const form = await addFilter(page, criteria.expression);
    await press(page, thumbs(form).nth(0), "ArrowRight");
    await expectRange(form, 1, 3);

    await press(page, thumbs(form).nth(1), "ArrowLeft", 5);

    await expectRange(form, 1, 1);
  });

  test("moves the upper thumb in proportion to the track when it is dragged", async ({
    page,
  }) => {
    const form = await addFilter(page, criteria.expression);

    await dragThumb(page, thumbs(form).nth(1), form, 1 / 3);

    await expectRange(form, 0, 1);
  });

  test("moves the lower thumb in proportion to the track when it is dragged", async ({
    page,
  }) => {
    const form = await addFilter(page, criteria.expression);

    await dragThumb(page, thumbs(form).nth(0), form, 2 / 3);

    await expectRange(form, 2, 3);
  });

  test("moves the nearest thumb to a click on the track", async ({ page }) => {
    const form = await addFilter(page, criteria.expression);

    await clickTrack(page, form, 1 / 3);

    await expectRange(form, 1, 3);

    await clickTrack(page, form, 2 / 3);

    await expectRange(form, 1, 2);
  });

  for (const [key, min, max] of ranges) {
    test(`offers the range of ${criteria[key].name} with its own label and bounds`, async ({
      page,
    }) => {
      const form = await addFilter(page, criteria[key]);

      await expect(
        form.getByText(criteria[key].label, { exact: true }),
      ).toBeVisible();
      await expect(thumbs(form)).toHaveCount(2);
      await expectRange(form, min, max);
      for (const thumb of [thumbs(form).nth(0), thumbs(form).nth(1)]) {
        await expect(thumb).toHaveAttribute("aria-valuemin", `${min}`);
        await expect(thumb).toHaveAttribute("aria-valuemax", `${max}`);
      }
    });
  }

  test("offers the function name select next to the range of the built-in function calls", async ({
    page,
  }) => {
    const form = await addFilter(page, criteria.builtInFunctionCall);

    await expect(
      form.getByText("Function Name", { exact: true }),
    ).toBeVisible();
    await expect(form.getByTestId("functionName")).toBeVisible();
    await expect(form.getByTestId("functionName")).toContainText(
      "Any function",
    );
  });

  test("follows the chosen function in the range of the built-in function calls", async ({
    page,
  }) => {
    const form = await addFilter(page, criteria.builtInFunctionCall);
    await expectRange(form, 0, 2);

    await chooseFunction(page, "motion_movesteps");

    await expectRange(form, 0, 1);

    await chooseFunction(page, "loop_count_smaller_than");

    await expectRange(form, 0, 1);

    await chooseFunction(page, "");

    await expectRange(form, 0, 2);
  });

  test("has no room to move when every solution has the same value", async ({
    page,
  }) => {
    const form = await addFilter(page, criteria.condition);
    await expectRange(form, 0, 0);

    await press(page, thumbs(form).nth(0), "ArrowRight");
    await press(page, thumbs(form).nth(0), "End");
    await press(page, thumbs(form).nth(1), "ArrowLeft");
    await press(page, thumbs(form).nth(1), "Home");

    await expectRange(form, 0, 0);
  });

  test("changes the range with the sub-task and shows an empty range for a sub-task without the criterion", async ({
    page,
  }) => {
    const form = await addFilter(page, criteria.expression);
    await expectRange(form, 0, 3);

    await chooseSubTask(page, "Stage");

    await expectRange(form, 0, 0);
    await expect(thumbs(form).nth(1)).toHaveAttribute("aria-valuemax", "0");

    await chooseSubTask(page, "Sprite1");

    await expectRange(form, 0, 3);
  });
});
