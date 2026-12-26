import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  addFilter,
  addFilterValue,
  chooseFrench,
  criteria,
  expectKnownDefect,
  four,
  openList,
  openStudents,
} from "./analysis-filter-forms-helpers";

test.describe("/class/{id}/session/{id}/task/{id}/analysis: a change in the form of a filter", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("shows the label, the names and the options in the language of the page", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openStudents(page, baseURL!, request, apiURL, four);
    await addFilter(page, criteria.statement);
    await addFilter(page, criteria.test);

    await chooseFrench(page);

    await expect(
      page.getByText("Critères de filtrage", { exact: true }),
    ).toBeVisible();
    await expect(page.locator("h4")).toHaveText([
      "Déclaration",
      "Tests réussis",
    ]);
    await expect(addFilterValue(page)).toHaveText("Ajouter un nouveau filtre");
    await openList(page);
    await expect(
      page.locator(
        "[data-part='content'][data-state='open'] [data-testid^='select-option-']",
      ),
    ).toHaveText([
      "Ajouter un nouveau filtre",
      "Si",
      "Expression",
      "Appels de fonctions personnelles",
      "Appels de fonctions intégrées",
      "Déclaration de fonction",
      "Boucle",
    ]);
  });

  test("breaks the page when a filter is added to a task which has no solution (known defect B24)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openStudents(page, baseURL!, request, apiURL, []);
    await expect(addFilterValue(page)).toHaveText("Add a new filter");

    await openList(page);
    await page
      .locator("[data-part='content'][data-state='open']")
      .getByTestId("select-option-test")
      .click();

    // correct: the form is shown as for any other task
    await expectKnownDefect(
      expect(page.getByTestId("test-filter-form")).toBeVisible({
        timeout: 3000,
      }),
    );
    // seen: the whole page is replaced by the error text of the app
    await expect(
      page.getByText(/Application error: a client-side exception/),
    ).toBeVisible();
    await expect(page.getByTestId("add-filter")).toHaveCount(0);
    await expect(page.locator("h4")).toHaveCount(0);
  });
});
