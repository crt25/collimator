import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  addFilterValue,
  canonical,
  everyForm,
  four,
  offeredFilters,
  openList,
  openStudents,
  solids,
} from "./analysis-filter-forms-helpers";

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the forms of the filters which are added", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("offers the select to add a filter with its label and shows no filter", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openStudents(page, baseURL!, request, apiURL, four);

    await expect(
      page.getByText("Filtering Criteria", { exact: true }),
    ).toBeVisible();
    await expect(addFilterValue(page)).toHaveText("Add a new filter");
    await expect(page.locator("h4")).toHaveCount(0);
    await expect(everyForm(page)).toHaveCount(0);
  });

  test("adds no filter when the entry to add a filter is chosen, and hides no point (known quirk)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openStudents(page, baseURL!, request, apiURL, four);
    await expect.poll(() => solids(page)).toEqual([true, true, true, true]);

    await openList(page);
    await page.getByTestId("select-option-none").click();

    await expect(addFilterValue(page)).toHaveText("Add a new filter");
    await expect(page.locator("h4")).toHaveCount(0);
    await expect(everyForm(page)).toHaveCount(0);
    expect(await offeredFilters(page)).toEqual(canonical);
    await expect.poll(() => solids(page)).toEqual([true, true, true, true]);
  });
});
