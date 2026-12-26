import { Locator, Page } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  chooseFrench,
  classNameCells,
  fakeClass,
  fakeUser,
  focusUntil,
  header,
  mockUsers,
  numberedClasses,
  openClasses,
  pagerButton,
  searchBox,
  userNameCells,
} from "./data-table-state-helpers";

const pagination = (page: Page): Locator =>
  page.getByRole("navigation", { name: "pagination" });

/** The buttons of the page numbers in the pager. */
const numberButtons = (page: Page): Locator =>
  pagination(page).getByRole("button").filter({ hasText: /^\d+$/ });

const numberButton = (page: Page, number: number): Locator =>
  pagination(page)
    .getByRole("button")
    .filter({ hasText: new RegExp(`^${number}$`) });

const namesFrom = (from: number, to: number, prefix = "Class"): string[] =>
  Array.from(
    { length: to - from + 1 },
    (_, index) => `${prefix} ${String(from + index).padStart(2, "0")}`,
  );

test.describe("the page state of the table on /class and /user", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  for (const [count, buttons, firstPage, lastPage] of [
    [20, 2, 10, 10],
    [21, 3, 10, 1],
  ]) {
    test(`shows a pager with ${buttons} pages for ${count} rows`, async ({
      page,
      baseURL,
    }) => {
      await openClasses(page, baseURL!, numberedClasses(count));

      await expect(classNameCells(page)).toHaveCount(firstPage);
      await expect(numberButtons(page)).toHaveCount(buttons);
      await numberButton(page, buttons).click();
      await expect(classNameCells(page)).toHaveCount(lastPage);
      await expect(classNameCells(page).last()).toHaveText(`Class ${count}`);
    });
  }

  test("moves between the pages with Next, Previous and the page numbers and disables Previous on the first page and Next on the last", async ({
    page,
    baseURL,
  }) => {
    await openClasses(page, baseURL!, numberedClasses(25));
    await expect(classNameCells(page)).toHaveText(namesFrom(1, 10));
    await expect(pagerButton(page, "Previous")).toBeDisabled();
    await expect(pagerButton(page, "Next")).toBeEnabled();
    await expect(numberButton(page, 1)).toHaveAttribute("aria-current", "page");

    await pagerButton(page, "Next").click();
    await expect(classNameCells(page)).toHaveText(namesFrom(11, 20));
    await expect(pagerButton(page, "Previous")).toBeEnabled();
    await expect(numberButton(page, 2)).toHaveAttribute("aria-current", "page");
    await expect(numberButton(page, 1)).not.toHaveAttribute(
      "aria-current",
      "page",
    );

    await pagerButton(page, "Next").click();
    await expect(classNameCells(page)).toHaveText(namesFrom(21, 25));
    await expect(pagerButton(page, "Next")).toBeDisabled();
    await expect(numberButton(page, 3)).toHaveAttribute("aria-current", "page");

    await pagerButton(page, "Previous").click();
    await expect(classNameCells(page)).toHaveText(namesFrom(11, 20));

    await numberButton(page, 3).click();
    await expect(classNameCells(page)).toHaveText(namesFrom(21, 25));

    await numberButton(page, 1).click();
    await expect(classNameCells(page)).toHaveText(namesFrom(1, 10));
    await expect(pagerButton(page, "Previous")).toBeDisabled();
  });

  test("has a fixed page size of ten: nothing in the table offers another one", async ({
    page,
    baseURL,
  }) => {
    await openClasses(page, baseURL!, numberedClasses(25));

    await expect(page.getByRole("combobox")).toHaveCount(0);
    await expect(page.locator("select")).toHaveCount(0);
    await expect(page.locator("tbody tr")).toHaveCount(10);
    await pagerButton(page, "Next").click();
    await expect(classNameCells(page).first()).toHaveText("Class 11");
    await expect(page.locator("tbody tr")).toHaveCount(10);
    await pagerButton(page, "Next").click();
    await expect(page.locator("tbody tr")).toHaveCount(5);
  });

  test("goes back to the first page when a header is clicked on the second page, the first time and again", async ({
    page,
    baseURL,
  }) => {
    await openClasses(page, baseURL!, numberedClasses(25).reverse());
    await pagerButton(page, "Next").click();
    await expect(classNameCells(page).first()).toHaveText("Class 15");

    await header(page, "Name").click();
    await expect(classNameCells(page)).toHaveText(namesFrom(1, 10));
    await expect(numberButton(page, 1)).toHaveAttribute("aria-current", "page");

    await pagerButton(page, "Next").click();
    await expect(classNameCells(page)).toHaveText(namesFrom(11, 20));
    await header(page, "Name").click();

    await expect(classNameCells(page)).toHaveText(namesFrom(16, 25).reverse());
    await expect(numberButton(page, 1)).toHaveAttribute("aria-current", "page");
  });

  test("goes back to the first page when the search changes on the second page and shrinks the pager to the rows found", async ({
    page,
    baseURL,
  }) => {
    await openClasses(page, baseURL!, [
      ...numberedClasses(12, "Alpha"),
      ...numberedClasses(13, "Beta"),
    ]);
    await pagerButton(page, "Next").click();
    await expect(classNameCells(page).first()).toHaveText("Alpha 11");

    await searchBox(page).fill("Alpha");

    await expect(classNameCells(page)).toHaveText(namesFrom(1, 10, "Alpha"));
    await expect(numberButtons(page)).toHaveCount(2);
    await expect(numberButton(page, 1)).toHaveAttribute("aria-current", "page");

    await pagerButton(page, "Next").click();
    await expect(classNameCells(page)).toHaveText(namesFrom(11, 12, "Alpha"));

    await searchBox(page).fill("Alpha 0");

    await expect(classNameCells(page)).toHaveText(namesFrom(1, 9, "Alpha"));
    await expect(numberButtons(page)).toHaveCount(0);
    await expect(pagerButton(page, "Next")).toHaveCount(0);
  });

  test("keeps the page, the order and the search when the list is fetched again with the same content and goes back to the first page when the content differs", async ({
    page,
    baseURL,
  }) => {
    const classes = numberedClasses(25);
    const list = await openClasses(page, baseURL!, classes);
    await searchBox(page).fill("Class");
    await header(page, "Name").click();
    await header(page, "Name").click();
    await expect(classNameCells(page).first()).toHaveText("Class 25");
    await pagerButton(page, "Next").click();
    await expect(classNameCells(page).first()).toHaveText("Class 15");

    // the same content in new objects: the page stays where it was
    let before = list.requests;
    list.classes = classes.map((klass) => ({ ...klass }));
    await focusUntil(page, () => list.requests > before);
    await expect(classNameCells(page)).toHaveText(namesFrom(6, 15).reverse());
    await expect(searchBox(page)).toHaveValue("Class");

    // one name changed: the data is new and the table starts on its first page
    before = list.requests;
    list.classes = classes.map((klass, index) =>
      index === 3 ? { ...klass, name: "Class 04 changed" } : { ...klass },
    );
    await focusUntil(page, () => list.requests > before);

    await expect(classNameCells(page)).toHaveText(namesFrom(16, 25).reverse());
    await expect(searchBox(page)).toHaveValue("Class");
    await expect(numberButton(page, 1)).toHaveAttribute("aria-current", "page");
    await pagerButton(page, "Next").click();
    await pagerButton(page, "Next").click();
    await expect(classNameCells(page)).toHaveText([
      "Class 05",
      "Class 04 changed",
      "Class 03",
      "Class 02",
      "Class 01",
    ]);
  });

  test("applies the old search and sort again when rows come back after an empty answer", async ({
    page,
    baseURL,
  }) => {
    const classes = [
      fakeClass("Bram"),
      fakeClass("Cam"),
      fakeClass("Dan"),
      fakeClass("Eve"),
    ];
    const list = await openClasses(page, baseURL!, classes);
    await searchBox(page).fill("a");
    await header(page, "Name").click();
    await header(page, "Name").click();
    await expect(classNameCells(page)).toHaveText(["Dan", "Cam", "Bram"]);

    let before = list.requests;
    list.classes = [];
    await focusUntil(page, () => list.requests > before);
    await expect(page.getByTestId("empty-state-content")).toBeVisible();
    await expect(searchBox(page)).toHaveCount(0);
    await expect(page.locator("table")).toHaveCount(0);

    before = list.requests;
    list.classes = classes;
    await focusUntil(page, () => list.requests > before);

    await expect(searchBox(page)).toHaveValue("a");
    await expect(classNameCells(page)).toHaveText(["Dan", "Cam", "Bram"]);
  });

  test("starts again with the order of the data, no search and the first page after the page was left and entered with Back (known quirk?)", async ({
    page,
    baseURL,
  }) => {
    await openClasses(page, baseURL!, numberedClasses(25).reverse());
    await searchBox(page).fill("Class");
    await header(page, "Name").click();
    await pagerButton(page, "Next").click();
    await expect(classNameCells(page).first()).toHaveText("Class 11");

    await page.getByRole("link", { name: "Home" }).first().click();
    await expect(page).toHaveURL(`${baseURL}/`);
    // going back before the home page has been drawn would cancel the visit
    await expect(page.getByRole("link", { name: /^Classes/ })).toBeVisible();
    await page.goBack();

    await expect(page).toHaveURL(`${baseURL}/class`);
    await expect(classNameCells(page)).toHaveText(namesFrom(16, 25).reverse());
    await expect(searchBox(page)).toHaveValue("");
    await expect(numberButton(page, 1)).toHaveAttribute("aria-current", "page");
  });

  test("keeps the state of each table to itself: the user list and the class list start with no sort and no search after the other one was used", async ({
    page,
    baseURL,
  }) => {
    await mockUsers(page, [fakeUser("Zed"), fakeUser("Amy"), fakeUser("Max")]);
    await openClasses(page, baseURL!, [
      fakeClass("Zebra"),
      fakeClass("Cat"),
      fakeClass("Ant"),
    ]);
    await header(page, "Name").click();
    await searchBox(page).fill("t");
    await expect(classNameCells(page)).toHaveText(["Ant", "Cat"]);

    await page.getByRole("link", { name: "Home" }).first().click();
    await page.getByRole("link", { name: /^Users/ }).click();
    await expect(page).toHaveURL(`${baseURL}/user`);

    await expect(userNameCells(page)).toHaveText(["Zed", "Amy", "Max"]);
    await expect(searchBox(page)).toHaveValue("");

    await header(page, "Name").click();
    await searchBox(page).fill("m");
    await expect(userNameCells(page)).toHaveText(["Amy", "Max"]);
    await page.getByRole("link", { name: "Home" }).first().click();
    await page.getByRole("link", { name: /^Classes/ }).click();
    await expect(page).toHaveURL(`${baseURL}/class`);

    await expect(classNameCells(page)).toHaveText(["Zebra", "Cat", "Ant"]);
    await expect(searchBox(page)).toHaveValue("");
  });

  test("keeps the sort, the search and the page when the language is changed and translates the labels", async ({
    page,
    baseURL,
  }) => {
    await openClasses(page, baseURL!, numberedClasses(25));
    await searchBox(page).fill("Class");
    await header(page, "Name").click();
    await header(page, "Name").click();
    await pagerButton(page, "Next").click();
    await expect(classNameCells(page)).toHaveText(namesFrom(6, 15).reverse());

    await chooseFrench(page);

    await expect(header(page, "Nom")).toBeVisible();
    await expect(header(page, "Enseignant")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Suivant", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Précédent", exact: true }),
    ).toBeEnabled();
    await expect(searchBox(page)).toHaveAttribute(
      "placeholder",
      "Rechercher...",
    );
    await expect(searchBox(page)).toHaveValue("Class");
    await expect(classNameCells(page)).toHaveText(namesFrom(6, 15).reverse());
    await expect(numberButton(page, 2)).toHaveAttribute("aria-current", "page");
  });
});
