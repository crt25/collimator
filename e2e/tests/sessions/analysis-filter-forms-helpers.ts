import { Locator, Page } from "@playwright/test";
import { expect } from "../../helpers";
import {
  addFilterTrigger,
  looks,
  type Student,
} from "./analysis-filter-state-helpers";

export {
  addFilter,
  addFilterTrigger,
  addFilterValue,
  appliedNames,
  criteria,
  filterHeading,
  looks,
  offeredFilters,
  openStudents,
  openedOptions,
  press,
  readOut,
  removeFilter,
  thumbs,
  type Criterion,
  type Student,
} from "./analysis-filter-state-helpers";
export {
  chooseFrench,
  expectKnownDefect,
} from "../form/form-checkbox-and-ranges-helpers";
export { expect };

/** Four students: 1 to 4 statements and 3 to 0 passed tests, one point each. */
export const four: Student[] = [
  { statements: 1, tests: [true, true, true] },
  { statements: 2, tests: [true, true, false] },
  { statements: 3, tests: [true, false, false] },
  { statements: 4, tests: [false, false, false] },
];

/** The values of the options of the select to add a filter, in the order of the list. */
export const canonical = [
  "none",
  "condition",
  "expression",
  "customFunctionCall",
  "builtInFunctionCall",
  "functionDeclaration",
  "loop",
  "statement",
  "test",
];

/** Every form of a filter which is shown. */
export const everyForm = (page: Page): Locator =>
  page.locator("[data-testid$='-filter-form']");

/** The label above the select to add a filter. */
export const filterLabel = (page: Page): Locator =>
  page.getByTestId("add-filter").locator("xpath=..").locator("label");

/** Which of the points of the chart, from the left to the right, are drawn solid. */
export const solids = async (page: Page): Promise<boolean[]> =>
  (await looks(page)).map(({ solid }) => solid);

/** Opens the list of the select to add a filter. */
export const openList = async (page: Page): Promise<void> => {
  await addFilterTrigger(page).click();
  await expect(
    page.locator("[data-part='content'][data-state='open']"),
  ).toBeVisible();
};
