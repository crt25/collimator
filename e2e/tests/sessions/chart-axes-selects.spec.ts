import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  analysesBody,
  analysisLesson,
  axes,
  axisSelect,
  axisText,
  axisTrigger,
  chooseFrench,
  chooseOption,
  expectSeen,
  nicknameFor,
  openList,
  openShapes,
  openWith,
  optionsOf,
  put,
} from "./chart-axes-helpers";

const students = [1001, 1002, 1003].map((id) => nicknameFor(id));

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the selects of the axes", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("starts with the statements on the x axis and the passed tests on the y axis", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openShapes(page, baseURL!, request, apiURL);

    await expect(axisText(page, "x")).toHaveText("Statement");
    await expect(axisText(page, "y")).toHaveText("Passed Tests");
    await expectSeen(page, "statement", "test", students);
  });

  test("offers the same eight criteria in both selects, in an order which is neither alphabetical nor that of the filters (known quirk: no document gives the order of the criteria)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openShapes(page, baseURL!, request, apiURL);
    const all = axes.map(({ value, name }) => [value, name]);

    expect(await optionsOf(page, "x")).toEqual(all);
    expect(await optionsOf(page, "y")).toEqual(all);
  });

  test("shows both selects with the default criteria when there are no analyses", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);

    await openWith(page, baseURL!, lesson, analysesBody([]));

    await expect(axisSelect(page, "x")).toBeVisible();
    await expect(axisSelect(page, "y")).toBeVisible();
    await expect(axisText(page, "x")).toHaveText("Statement");
    await expect(axisText(page, "y")).toHaveText("Passed Tests");
  });

  test("changes only the x axis when a criterion is chosen in the x select", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openShapes(page, baseURL!, request, apiURL);

    await chooseOption(page, "analysis-x-axis", "loop");

    await expect(axisText(page, "x")).toHaveText("Loop");
    await expect(axisText(page, "y")).toHaveText("Passed Tests");
    await expectSeen(page, "loop", "test", students);
  });

  test("changes only the y axis when a criterion is chosen in the y select", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openShapes(page, baseURL!, request, apiURL);

    await chooseOption(page, "analysis-y-axis", "loop");

    await expect(axisText(page, "y")).toHaveText("Loop");
    await expect(axisText(page, "x")).toHaveText("Statement");
    await expectSeen(page, "statement", "loop", students);
  });

  test("swaps the axes when the criterion of the y axis is chosen for the x axis", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openShapes(page, baseURL!, request, apiURL);

    await chooseOption(page, "analysis-x-axis", "test");

    await expect(axisText(page, "x")).toHaveText("Passed Tests");
    await expect(axisText(page, "y")).toHaveText("Statement");
    await expectSeen(page, "test", "statement", students);
  });

  test("swaps the axes when the criterion of the x axis is chosen for the y axis", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openShapes(page, baseURL!, request, apiURL);

    await chooseOption(page, "analysis-y-axis", "statement");

    await expect(axisText(page, "y")).toHaveText("Statement");
    await expect(axisText(page, "x")).toHaveText("Passed Tests");
    await expectSeen(page, "test", "statement", students);
  });

  test("swaps back to the first arrangement with the same choice made twice", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openShapes(page, baseURL!, request, apiURL);

    await chooseOption(page, "analysis-x-axis", "test");
    await expect(axisText(page, "x")).toHaveText("Passed Tests");
    await chooseOption(page, "analysis-x-axis", "statement");

    await expect(axisText(page, "x")).toHaveText("Statement");
    await expect(axisText(page, "y")).toHaveText("Passed Tests");
    await expectSeen(page, "statement", "test", students);
  });

  test("keeps all eight criteria in both lists after the axes are swapped", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openShapes(page, baseURL!, request, apiURL);
    await chooseOption(page, "analysis-x-axis", "test");
    await expect(axisText(page, "y")).toHaveText("Statement");
    const all = axes.map(({ value, name }) => [value, name]);

    expect(await optionsOf(page, "x")).toEqual(all);
    expect(await optionsOf(page, "y")).toEqual(all);
  });

  test("does not remember the chosen axes after a reload", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openShapes(page, baseURL!, request, apiURL);
    await put(page, "x", "loop");
    await put(page, "y", "condition");

    await page.reload();

    await expect(axisText(page, "x")).toHaveText("Statement");
    await expect(axisText(page, "y")).toHaveText("Passed Tests");
  });

  test("names the criteria in French when the page is French, the statement as the declaration (known quirk: the French names of statement and function declaration read alike)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openShapes(page, baseURL!, request, apiURL);
    await chooseFrench(page);

    await expect(axisText(page, "x")).toHaveText("Déclaration");
    await expect(axisText(page, "y")).toHaveText("Tests réussis");
    expect((await optionsOf(page, "x")).map(([, text]) => text)).toEqual([
      "Si",
      "Expression",
      "Appels de fonctions personnelles",
      "Appels de fonctions intégrées",
      "Déclaration de fonction",
      "Tests réussis",
      "Boucle",
      "Déclaration",
    ]);
  });

  test("marks the chosen criterion in the open list", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openShapes(page, baseURL!, request, apiURL);
    await put(page, "y", "loop");

    await axisTrigger(page, "y").click();

    const list = openList(page);
    await expect(list.locator("[data-state='checked']")).toHaveCount(1);
    await expect(list.getByTestId("select-option-loop")).toHaveAttribute(
      "data-state",
      "checked",
    );
  });

  test("chooses a criterion with the keyboard like with the mouse", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openShapes(page, baseURL!, request, apiURL);
    await axisTrigger(page, "y").focus();

    await page.keyboard.press("Enter");
    await expect(openList(page)).toBeVisible();
    const list = openList(page);
    await expect(list.getByTestId("select-option-test")).toHaveAttribute(
      "data-highlighted",
      "",
    );
    await page.keyboard.press("ArrowDown");
    await expect(list.getByTestId("select-option-loop")).toHaveAttribute(
      "data-highlighted",
      "",
    );
    await page.keyboard.press("Enter");

    await expect(axisText(page, "y")).toHaveText("Loop");
    await expect(axisText(page, "x")).toHaveText("Statement");
    await expectSeen(page, "statement", "loop", students);
  });
});
