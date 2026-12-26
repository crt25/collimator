import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  addFilter,
  bounds,
  callCriterion,
  calling,
  chooseFrench,
  declarationCriterion,
  declaring,
  filterHeading,
  limits,
  offeredFilters,
  openCounts,
  openList,
  press,
  readOut,
  removeFilter,
  thumbs,
} from "./criteria-declarations-helpers";

const names = (count: number): string[] =>
  Array.from({ length: count }, (_, index) => `d${index}`);

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the forms of the declaration and call filters", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("adds the declaration filter with its name, its label, the range of the data and two thumbs", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openCounts(page, baseURL!, request, apiURL, [
      declaring([]),
      declaring(names(2)),
      declaring(names(3)),
    ]);

    const form = await addFilter(page, declarationCriterion);

    await expect(filterHeading(page, declarationCriterion)).toHaveText(
      "Function Declaration",
    );
    await expect(
      form.getByText("Number of function declarations"),
    ).toBeVisible();
    // the range of the data, not the stored 0 - 100
    await expect(readOut(form)).toHaveText("0 - 3");
    await expect(thumbs(form)).toHaveCount(2);
    expect(await bounds(form)).toEqual([0, 3]);
    expect(await limits(form)).toEqual([0, 3]);
    await expect(page.getByTestId(callCriterion.form)).toHaveCount(0);
  });

  test("adds the call filter with its name, its label, the range of the data and two thumbs", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openCounts(page, baseURL!, request, apiURL, [
      calling(1, 1),
      calling(1, 4),
      calling(1, 5),
    ]);

    const form = await addFilter(page, callCriterion);

    await expect(filterHeading(page, callCriterion)).toHaveText(
      "Custom Function Calls",
    );
    // the shipped text has a double s
    await expect(
      form.getByText("Number of custom function callss"),
    ).toBeVisible();
    await expect(readOut(form)).toHaveText("1 - 5");
    await expect(thumbs(form)).toHaveCount(2);
    expect(await bounds(form)).toEqual([1, 5]);
    expect(await limits(form)).toEqual([1, 5]);
    await expect(page.getByTestId(declarationCriterion.form)).toHaveCount(0);
  });

  test("offers both criteria in the list, takes an applied one out and offers it again when its filter is removed", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openCounts(page, baseURL!, request, apiURL, [declaring(names(1))]);
    expect(await offeredFilters(page)).toEqual(
      expect.arrayContaining(["functionDeclaration", "customFunctionCall"]),
    );

    await addFilter(page, declarationCriterion);

    const applied = await offeredFilters(page);
    expect(applied).not.toContain("functionDeclaration");
    expect(applied).toContain("customFunctionCall");

    await removeFilter(page, declarationCriterion);

    await expect(filterHeading(page, declarationCriterion)).toHaveCount(0);
    expect(await offeredFilters(page)).toContain("functionDeclaration");
  });

  test("includes the reference solutions in the range of the declaration filter", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openCounts(
      page,
      baseURL!,
      request,
      apiURL,
      [declaring([]), declaring(names(1))],
      [declaring(names(4))],
    );

    const form = await addFilter(page, declarationCriterion);

    await expect(readOut(form)).toHaveText("0 - 4");
    expect(await limits(form)).toEqual([0, 4]);
  });

  test("leaves no range to move when all solutions have the same number of declarations", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openCounts(page, baseURL!, request, apiURL, [
      declaring(names(2)),
      declaring(names(2)),
      declaring(names(2)),
    ]);

    const form = await addFilter(page, declarationCriterion);
    await expect(readOut(form)).toHaveText("2 - 2");
    await press(page, thumbs(form).nth(0), "ArrowRight", 2);
    await press(page, thumbs(form).nth(1), "ArrowLeft", 2);

    await expect(readOut(form)).toHaveText("2 - 2");
    expect(await bounds(form)).toEqual([2, 2]);
  });

  test("leaves no range to move when all solutions have the same number of calls", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openCounts(page, baseURL!, request, apiURL, [
      calling(1, 2),
      calling(1, 2),
    ]);

    const form = await addFilter(page, callCriterion);
    await expect(readOut(form)).toHaveText("2 - 2");
    await press(page, thumbs(form).nth(0), "ArrowRight", 2);

    await expect(readOut(form)).toHaveText("2 - 2");
    expect(await bounds(form)).toEqual([2, 2]);
  });

  test("writes the names and the labels of both filters in French", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openCounts(page, baseURL!, request, apiURL, [calling(1, 1)]);
    await chooseFrench(page);

    await openList(page);
    const list = page.locator("[data-part='content'][data-state='open']");
    await expect(
      list.getByTestId(`select-option-${declarationCriterion.option}`),
    ).toHaveText("Déclaration de fonction");
    await expect(
      list.getByTestId(`select-option-${callCriterion.option}`),
    ).toHaveText("Appels de fonctions personnelles");
    await page.keyboard.press("Escape");
    const declarations = await addFilter(page, declarationCriterion);
    const calls = await addFilter(page, callCriterion);

    await expect(page.locator("h4")).toHaveText([
      "Déclaration de fonction",
      "Appels de fonctions personnelles",
    ]);
    await expect(
      declarations.getByText("Nombre de déclarations de fonctions"),
    ).toBeVisible();
    await expect(
      calls.getByText("Nombre d'appels de fonctions personnelles"),
    ).toBeVisible();
    await expect(
      declarations.getByText("Number of function declarations"),
    ).toHaveCount(0);
  });
});
