/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { genericLoadText } from "../robustness/data-loading-helpers";
import {
  analysisLesson,
  breaking,
  breaks,
  callStatement,
  chooseFunction,
  countingProgram,
  criteria,
  expectRanges,
  openPrograms,
  optionValues,
  rangeOf,
  simple,
  subtaskOptions,
  subtaskTrigger,
  studentOf,
  subtaskValue,
} from "./analysis-ast-mapping-helpers";
import {
  analysesBody,
  analysisPageOf,
  answerAnalyses,
} from "./analysis-page-helpers";

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the numbers of the criteria", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("counts the statements of a program, without the sequences", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [countingProgram()]);

    await expectRanges(page, { statement: "15 - 15" });
  });

  test("counts the expressions of a program", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [countingProgram()]);

    await expectRanges(page, { expression: "7 - 7" });
  });

  test("counts the conditions of a program", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [countingProgram()]);

    await expectRanges(page, { condition: "1 - 1" });
  });

  test("counts the loops of a program, the nested ones too", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [countingProgram()]);

    await expectRanges(page, { loop: "3 - 3" });
  });

  test("counts the declarations of the actor and the ones inside a listener", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [countingProgram()]);

    await expectRanges(page, { functionDeclaration: "2 - 2" });
  });

  test("counts the calls of declared functions only, as statements and as expressions", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [countingProgram()]);

    await expectRanges(page, { customFunctionCall: "4 - 4" });
  });

  test("counts the calls of functions which are not declared, and lists their names", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [countingProgram()]);

    await expectRanges(page, { builtInFunctionCall: "5 - 5" });
    await page
      .getByTestId("functionName")
      .locator("[data-part='trigger']")
      .click();

    // f is declared by the program: it is a custom function, not a built-in one
    await expect.poll(() => optionValues(page)).toEqual(["", "print", "len"]);
  });

  test("counts the calls of one built-in function by its name", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [countingProgram()]);
    await expectRanges(page, { builtInFunctionCall: "5 - 5" });

    await chooseFunction(page, "print");
    await expect(await rangeOf(page, "builtInFunctionCall")).toHaveText(
      "3 - 3",
    );

    await chooseFunction(page, "len");
    await expect(await rangeOf(page, "builtInFunctionCall")).toHaveText(
      "2 - 2",
    );
  });

  test("offers the names of the calls of all analyses and takes the range of the chosen name from all", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    const calls = (name: string, count: number) =>
      simple(Array.from({ length: count }, () => callStatement(name)));
    await openPrograms(page, baseURL!, lesson, [
      [calls("print", 3)],
      [calls("len", 1)],
    ]);
    await rangeOf(page, "builtInFunctionCall");
    await page
      .getByTestId("functionName")
      .locator("[data-part='trigger']")
      .click();

    await expect.poll(() => optionValues(page)).toEqual(["", "print", "len"]);

    await page.keyboard.press("Escape");
    await chooseFunction(page, "print");
    await expect(await rangeOf(page, "builtInFunctionCall")).toHaveText(
      "0 - 3",
    );

    await chooseFunction(page, "len");
    await expect(await rangeOf(page, "builtInFunctionCall")).toHaveText(
      "0 - 1",
    );
  });

  test("analyses the student solutions and the reference solutions together", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(
      page,
      baseURL!,
      lesson,
      [[simple(breaks(3))]],
      [[simple(breaks(1))]],
    );

    await expectRanges(page, { statement: "1 - 3" });
  });

  test("counts zero in every criterion for a program without actors, and offers no sub-task", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [[]]);

    await expectRanges(page, {
      statement: "0 - 0",
      expression: "0 - 0",
      condition: "0 - 0",
      loop: "0 - 0",
      functionDeclaration: "0 - 0",
      customFunctionCall: "0 - 0",
      builtInFunctionCall: "0 - 0",
    });
    await expect(subtaskValue(page)).toHaveText("All sub-tasks");
    await subtaskTrigger(page).click();
    await expect(subtaskOptions(page)).toHaveCount(0);
  });

  test("offers no filter and no axis for the height and the indentation of a program", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [[simple([breaking()])]]);

    await page
      .getByTestId("add-filter")
      .locator("[data-part='trigger']")
      .click();
    const filters = await optionValues(page);
    await page.keyboard.press("Escape");
    await page
      .getByTestId("analysis-x-axis")
      .locator("[data-part='trigger']")
      .click();
    const xAxes = await optionValues(page);
    await page.keyboard.press("Escape");
    await page
      .getByTestId("analysis-y-axis")
      .locator("[data-part='trigger']")
      .click();
    const yAxes = await optionValues(page);

    // the criteria which the page offers are the ones of the other tests
    expect(filters).toEqual(expect.arrayContaining(Object.keys(criteria)));
    expect(xAxes).toEqual(expect.arrayContaining(Object.keys(criteria)));
    expect(yAxes).toEqual(expect.arrayContaining(Object.keys(criteria)));
    for (const list of [filters, xAxes, yAxes]) {
      expect(list).not.toContain("height");
      expect(list).not.toContain("indentation");
    }
  });

  test("shows the error and no chart, filter or sub-task select when the tree of an analysis is not JSON", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await answerAnalyses(
      page,
      lesson,
      analysesBody([studentOf(lesson, 1001, "{")]),
    );

    await page.goto(`${baseURL}${analysisPageOf(lesson)}`);

    await expect(page.getByText(genericLoadText)).toBeVisible();
    await expect(page.getByTestId("analysis-chart")).toHaveCount(0);
    await expect(page.getByTestId("add-filter")).toHaveCount(0);
    await expect(page.getByTestId("select-subtask")).toHaveCount(0);
  });
});
