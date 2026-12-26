import { Locator, Page } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { stubAppHtml } from "../task/solve-submit-stub-app";
import {
  analysisPaths,
  AnalysisLesson,
  getAnalysisLesson,
} from "./form-selects-and-inputs-analysis-helpers";
import {
  expectKnownDefect,
  openList,
  openOptionIds,
  openOptions,
  valueText,
} from "./form-selects-and-inputs-helpers";

// Every solution shown in a pair is a view of the embedded app: the app is
// replaced by a page which does nothing, so that its errors do not cover the
// controls of the page.
const stubApps = async (page: Page): Promise<void> => {
  await page.route("**/scratch/**", (route) =>
    route.request().resourceType() === "document"
      ? route.fulfill({ contentType: "text/html", body: stubAppHtml })
      : route.fallback(),
  );
};

const frames = (page: Page): Locator => page.locator("iframe");

const subTask = (page: Page): Locator => page.getByTestId("select-subtask");

const numberInput = (page: Page): Locator =>
  page.locator('input[type="number"]');

test.describe("selects and inputs of the analysis pages", () => {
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
    },
  );

  test("of the pairs show the placeholder with a clear button and list all pairs again when it is used", async ({
    page,
    baseURL,
  }) => {
    await page.goto(`${baseURL}${analysisPaths(lesson).pairs}`);
    await expect(subTask(page)).toBeVisible();
    await expect(valueText(subTask(page))).toHaveText("All sub-tasks");
    const clear = subTask(page).locator('[data-part="clear-trigger"]');
    await expect(clear).toBeHidden();
    await expect(frames(page)).toHaveCount(4);

    await subTask(page).locator('[data-part="trigger"]').click();
    await expect(openOptions(page)).toHaveText(["Stage", "Sprite1"]);
    await openList(page).getByTestId("select-option-Sprite1").click();

    await expect(valueText(subTask(page))).toHaveText("Sprite1");
    await expect(clear).toBeVisible();
    await expect(frames(page)).toHaveCount(4);

    await clear.click();

    await expect(valueText(subTask(page))).toHaveText("All sub-tasks");
    await expect(clear).toBeHidden();
    await expect(frames(page)).toHaveCount(4);
  });

  test("of the pairs limits the number of pairs by its field and never goes below one", async ({
    page,
    baseURL,
  }) => {
    await page.goto(`${baseURL}${analysisPaths(lesson).pairs}`);
    const input = numberInput(page);
    await expect(input).toHaveValue("2");
    await expect(input).toHaveAttribute("min", "1");
    await expect(input).toHaveAttribute("max", String(lesson.solutions));
    await expect(frames(page)).toHaveCount(4);

    await input.fill("1");
    await expect(frames(page)).toHaveCount(2);

    await input.fill("3");
    await expect(frames(page)).toHaveCount(6);

    // more than there are solutions: all of them
    await input.fill("5");
    await expect(input).toHaveValue("5");
    await expect(frames(page)).toHaveCount(6);

    await input.fill("0");
    await expect(input).toHaveValue("1");
    await expect(frames(page)).toHaveCount(2);

    await input.fill("-4");
    await expect(input).toHaveValue("1");
    await expect(frames(page)).toHaveCount(2);
  });

  test("of the pairs lists no pair while its field is empty, unlike a value below the minimum (known defect)", async ({
    page,
    baseURL,
  }) => {
    await page.goto(`${baseURL}${analysisPaths(lesson).pairs}`);
    const input = numberInput(page);
    await input.fill("0");
    await expect(input).toHaveValue("1");
    await expect(frames(page)).toHaveCount(2);

    await input.fill("");

    // the empty text becomes the value NaN and no pair is listed: pinned as it
    // is, the other treatments of a value below the minimum keep one pair (B)
    await expect(input).toHaveValue("");
    await expect(frames(page)).toHaveCount(0);
  });

  test("of the solutions never goes below two and lists at most as many solutions as asked", async ({
    page,
    baseURL,
  }) => {
    await page.goto(`${baseURL}${analysisPaths(lesson).solutions}`);
    const input = numberInput(page);
    await expect(input).toHaveValue("2");
    await expect(input).toHaveAttribute("min", "2");
    await expect(input).toHaveAttribute("max", String(lesson.solutions));
    await expect(frames(page)).toHaveCount(2);

    await input.fill("3");
    await expect(frames(page)).toHaveCount(3);

    for (const typed of ["1", "0", "-3"]) {
      await input.fill(typed);

      await expect(input).toHaveValue("2");
      await expect(frames(page)).toHaveCount(2);
    }
  });

  test("of the solutions raises no error when its field is emptied (known defect)", async ({
    page,
    baseURL,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(`${baseURL}${analysisPaths(lesson).solutions}`);
    const input = numberInput(page);
    await input.fill("0");
    await expect(input).toHaveValue("2");
    expect(errors).toEqual([]);

    await input.fill("");
    // one more frame of the page: the error of the change has arrived by then
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(resolve)),
    );

    await expect(input).toHaveValue("");
    await expectKnownDefect(
      expect.poll(() => errors, { timeout: 1000 }).toEqual([]),
    );
    expect(errors).toEqual(["Maximum call stack size exceeded"]);
  });

  test("of the axes show the chosen criterion and change it with a choice", async ({
    page,
    baseURL,
  }) => {
    await page.goto(`${baseURL}${analysisPaths(lesson).analysis}`);
    const xAxis = page.getByTestId("analysis-x-axis");
    const yAxis = page.getByTestId("analysis-y-axis");
    await expect(xAxis).toBeVisible();
    await expect(valueText(xAxis)).toHaveText("Statement");
    await expect(valueText(yAxis)).toHaveText("Passed Tests");

    await xAxis.locator('[data-part="trigger"]').click();
    await expect(openOptions(page)).toHaveCount(8);
    expect(await openOptionIds(page)).toEqual([
      "condition",
      "expression",
      "customFunctionCall",
      "builtInFunctionCall",
      "functionDeclaration",
      "test",
      "loop",
      "statement",
    ]);
    await openList(page).getByTestId("select-option-condition").click();

    await expect(valueText(xAxis)).toHaveText("If");
    await expect(valueText(yAxis)).toHaveText("Passed Tests");

    await yAxis.locator('[data-part="trigger"]').click();
    await openList(page).getByTestId("select-option-loop").click();

    await expect(valueText(yAxis)).toHaveText("Loop");
    await expect(valueText(xAxis)).toHaveText("If");
  });

  test("of the axes carry their test id on a container: choosing through the hidden select of the helper changes no axis", async ({
    page,
    baseURL,
  }) => {
    await page.goto(`${baseURL}${analysisPaths(lesson).analysis}`);
    const xAxis = page.getByTestId("analysis-x-axis");
    await expect(xAxis).toBeVisible();
    expect(await xAxis.evaluate((element) => element.tagName)).toBe("DIV");
    await expect(valueText(xAxis)).toHaveText("Statement");

    // what the page model of the analysis does with its test id
    await xAxis.selectOption("condition");

    await expect(xAxis.locator("select")).toHaveValue("condition");
    await expect(valueText(xAxis)).toHaveText("Statement");
  });
});
