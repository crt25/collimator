import { Locator, Page } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  classesEmptyText,
  expectCurrentPage,
  fakeClass,
  focusUntil,
  mockClassList,
  mockUsers,
  namesFrom,
  numberButtons,
  numberedUsers,
  openClasses,
  openUsers,
  pagerButton,
  searchBox,
  userNameCells,
} from "./data-table-rendering-helpers";

const emptyState = (page: Page): Locator =>
  page.getByTestId("empty-state-content");

test.describe("the headers and the cells of the table", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("gives the narrow column of the details button a fifth of the width of the other columns in a table with a fixed layout", async ({
    page,
    baseURL,
  }) => {
    await openClasses(page, baseURL!, [
      fakeClass("One"),
      fakeClass("Two"),
      fakeClass("Three"),
    ]);

    const widths = await page
      .locator("thead th")
      .evaluateAll((cells) =>
        cells.map((cell) => cell.getBoundingClientRect().width),
      );
    const layout = await page
      .locator("table")
      .evaluate((table) => getComputedStyle(table).tableLayout);

    expect(layout).toBe("fixed");
    expect(widths).toHaveLength(3);
    expect(Math.abs(widths[0] - widths[1])).toBeLessThan(1);
    // the sizes are 150 for a column by default and 32 for the narrow one
    expect(widths[0] / widths[2]).toBeGreaterThan(4.5);
    expect(widths[0] / widths[2]).toBeLessThan(4.9);
  });
});

test.describe("the search box of the table", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("draws the box with the placeholder Search above the table where the list asks for it", async ({
    page,
    baseURL,
  }) => {
    await openUsers(page, baseURL!, numberedUsers(3));
    await expect(searchBox(page)).toBeVisible();
    await expect(searchBox(page)).toHaveAttribute("placeholder", "Search");
    await expect(searchBox(page)).toHaveCount(1);
    const box = await searchBox(page).boundingBox();
    const table = await page.locator("table").boundingBox();
    expect(box!.y + box!.height).toBeLessThanOrEqual(table!.y);
  });
});

test.describe("the table without data", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("draws nothing but its title in the empty state: no button and no table", async ({
    page,
    baseURL,
  }) => {
    await mockClassList(page, []);
    await page.goto(`${baseURL}/class`);

    await expect(emptyState(page)).toHaveText(classesEmptyText);
    await expect(emptyState(page).getByRole("button")).toHaveCount(0);
    await expect(emptyState(page).getByRole("link")).toHaveCount(0);
    await expect(emptyState(page).locator("table")).toHaveCount(0);
    await expect(emptyState(page).locator("input")).toHaveCount(0);
  });

  test("draws nothing at all for an empty user list, which has no empty state element", async ({
    page,
    baseURL,
  }) => {
    await mockUsers(page, []);
    await page.goto(`${baseURL}/user`);

    await expect(page.getByTestId("user-list")).toBeAttached();
    await expect(page.getByTestId("user-create-button")).toBeVisible();
    await expect(page.locator("table")).toHaveCount(0);
    await expect(emptyState(page)).toHaveCount(0);
    await expect(searchBox(page)).toHaveCount(0);
    await expect(page.getByRole("columnheader")).toHaveCount(0);
  });

  test("shows the first page again when rows come back after an empty answer while the user was on the second page", async ({
    page,
    baseURL,
  }) => {
    const users = numberedUsers(12);
    const list = await openUsers(page, baseURL!, users);
    await pagerButton(page, "Next").click();
    await expect(userNameCells(page)).toHaveText(
      namesFrom(11, 12, "Rendering"),
    );

    let before = list.requests;
    list.users = [];
    await focusUntil(page, () => list.requests > before);
    await expect(page.locator("table")).toHaveCount(0);

    before = list.requests;
    list.users = users;
    await focusUntil(page, () => list.requests > before);

    await expect(userNameCells(page)).toHaveText(namesFrom(1, 10, "Rendering"));
    await expectCurrentPage(page, 1);
    await expect(numberButtons(page)).toHaveText(["1", "2"]);
  });
});
