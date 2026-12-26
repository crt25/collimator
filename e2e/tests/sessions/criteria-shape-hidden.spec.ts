import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  openedOptions,
  openStudents,
  type Student,
} from "./analysis-filter-state-helpers";

const students: Student[] = [
  { statements: 1, tests: [true] },
  { statements: 2, tests: [false] },
];

const hidden = [
  "Nestedness (AST Tree Height)",
  "Code Indentation",
  "astHeight",
  "indentation",
];

test.describe("/class/{id}/session/{id}/task/{id}/analysis: height and indentation criteria", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  for (const axis of ["analysis-x-axis", "analysis-y-axis"]) {
    test(`does not offer height or indentation on the ${axis}`, async ({
      page,
      baseURL,
      request,
      apiURL,
    }) => {
      await openStudents(page, baseURL!, request, apiURL, students);

      await page.getByTestId(axis).locator("[data-part='trigger']").click();
      const list = page.locator("[data-part='content'][data-state='open']");
      await expect(list).toBeVisible();
      const values = await openedOptions(page);
      const labels = await list
        .locator("[data-testid^='select-option-']")
        .allInnerTexts();

      expect(values.slice().sort()).toEqual(
        [
          "builtInFunctionCall",
          "condition",
          "customFunctionCall",
          "expression",
          "functionDeclaration",
          "loop",
          "statement",
          "test",
        ].sort(),
      );
      for (const name of hidden) {
        expect([...values, ...labels]).not.toContain(name);
      }
    });
  }
});
