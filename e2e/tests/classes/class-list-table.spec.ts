/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { Page } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  ListedClass,
  fakeClass,
  header,
  mockClassList,
  nameCells,
  names,
  pagerButton,
  rowOf,
  searchBox,
  sortIconOf,
} from "./class-list-helpers";

test.describe("/class table with a mocked list", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  const open = async (
    page: Page,
    baseURL: string,
    classes: ListedClass[],
  ): Promise<void> => {
    await mockClassList(page, classes);
    await page.goto(`${baseURL}/class`);
    await expect(nameCells(page).first()).toBeAttached();
  };

  const teacherCells = (page: Page) => page.locator("tbody tr td:nth-child(2)");

  test("keeps the order of the answer without any sort chosen", async ({
    page,
    baseURL,
  }) => {
    const classes = [
      fakeClass("Charlie"),
      fakeClass("alice"),
      fakeClass("Bob"),
    ];

    await open(page, baseURL!, classes);

    await expect(nameCells(page)).toHaveText(names(classes));
  });

  test("sorts by name ascending, descending, ascending and never back to the order of the answer", async ({
    page,
    baseURL,
  }) => {
    await open(page, baseURL!, [
      fakeClass("Charlie"),
      fakeClass("Alice"),
      fakeClass("Bob"),
    ]);

    await header(page, "Name").click();
    await expect(nameCells(page)).toHaveText(["Alice", "Bob", "Charlie"]);

    await header(page, "Name").click();
    await expect(nameCells(page)).toHaveText(["Charlie", "Bob", "Alice"]);

    await header(page, "Name").click();
    await expect(nameCells(page)).toHaveText(["Alice", "Bob", "Charlie"]);
  });

  test("sorts the names by the code of their characters: capital letters before small ones, 10 before 2 (known quirk?)", async ({
    page,
    baseURL,
  }) => {
    await open(page, baseURL!, [
      fakeClass("Class 10"),
      fakeClass("Class 2"),
      fakeClass("alpha"),
      fakeClass("Beta"),
    ]);

    await header(page, "Name").click();
    await expect(nameCells(page)).toHaveText([
      "Beta",
      "Class 10",
      "Class 2",
      "alpha",
    ]);

    await header(page, "Name").click();
    await expect(nameCells(page)).toHaveText([
      "alpha",
      "Class 2",
      "Class 10",
      "Beta",
    ]);
  });

  test("sorts by the name of the teacher", async ({ page, baseURL }) => {
    await open(page, baseURL!, [
      fakeClass("One", "Mia"),
      fakeClass("Two", "Zoe"),
      fakeClass("Three", "Abe"),
    ]);

    await header(page, "Teacher").click();
    await expect(teacherCells(page)).toHaveText(["Abe", "Mia", "Zoe"]);

    await header(page, "Teacher").click();
    await expect(teacherCells(page)).toHaveText(["Zoe", "Mia", "Abe"]);
    await expect(nameCells(page)).toHaveText(["Two", "One", "Three"]);
  });

  test("does not sort by the column of the details buttons", async ({
    page,
    baseURL,
  }) => {
    const classes = [fakeClass("Zed"), fakeClass("Amy"), fakeClass("Max")];
    await open(page, baseURL!, classes);
    const headers = page.getByRole("columnheader");

    await headers.nth(2).click();
    await expect(nameCells(page)).toHaveText(names(classes));
    await headers.nth(2).click();

    await expect(nameCells(page)).toHaveText(names(classes));
    expect(await sortIconOf(headers.nth(2))).toBeNull();
  });

  test("changes the icon of the sorted header with each click", async ({
    page,
    baseURL,
  }) => {
    await open(page, baseURL!, [fakeClass("B"), fakeClass("A")]);
    const name = header(page, "Name");
    const neutral = await sortIconOf(name);

    await name.click();
    await expect(nameCells(page)).toHaveText(["A", "B"]);
    const ascending = await sortIconOf(name);
    await name.click();
    await expect(nameCells(page)).toHaveText(["B", "A"]);
    const descending = await sortIconOf(name);

    expect(neutral).not.toBeNull();
    expect(ascending).not.toBe(neutral);
    expect(descending).not.toBe(neutral);
    expect(descending).not.toBe(ascending);
    expect(await sortIconOf(header(page, "Teacher"))).toBe(neutral);
  });

  test("filters by name, ignoring case, by any part of the name", async ({
    page,
    baseURL,
  }) => {
    await open(page, baseURL!, [
      fakeClass("Alpha Group"),
      fakeClass("Beta Group"),
      fakeClass("alpha club"),
    ]);

    await searchBox(page).fill("ALPHA");
    await expect(nameCells(page)).toHaveText(["Alpha Group", "alpha club"]);

    await searchBox(page).fill("eta g");
    await expect(nameCells(page)).toHaveText(["Beta Group"]);
  });

  test("searches the name only, not the teacher", async ({ page, baseURL }) => {
    await open(page, baseURL!, [fakeClass("Maths", "Needle Person")]);

    await searchBox(page).fill("needle");
    await expect(nameCells(page)).toHaveCount(0);

    await searchBox(page).fill("maths");
    await expect(nameCells(page)).toHaveCount(1);
  });

  test("shows headers and no row, but no message, for a search without a match (known quirk?)", async ({
    page,
    baseURL,
  }) => {
    await open(page, baseURL!, [fakeClass("Alpha"), fakeClass("Beta")]);

    await searchBox(page).fill("zzz");

    await expect(nameCells(page)).toHaveCount(0);
    await expect(header(page, "Name")).toBeVisible();
    await expect(header(page, "Teacher")).toBeVisible();
    await expect(page.getByTestId("empty-state-content")).toHaveCount(0);
    await expect(searchBox(page)).toHaveValue("zzz");
    await expect(page.locator("tbody tr")).toHaveCount(0);
  });

  test("shows every row again when the search is cleared", async ({
    page,
    baseURL,
  }) => {
    const classes = [fakeClass("Alpha"), fakeClass("Beta")];
    await open(page, baseURL!, classes);
    await searchBox(page).fill("alp");
    await expect(nameCells(page)).toHaveCount(1);

    await searchBox(page).fill("");

    await expect(nameCells(page)).toHaveText(names(classes));
  });

  test("takes the characters of a regular expression as they are", async ({
    page,
    baseURL,
  }) => {
    const odd = fakeClass("a(b[c");
    await open(page, baseURL!, [odd, fakeClass("abc")]);

    await searchBox(page).fill("(b[");

    await expect(nameCells(page)).toHaveText(["a(b[c"]);
  });

  test("has one search box with the placeholder Search and no filter menu", async ({
    page,
    baseURL,
  }) => {
    await open(page, baseURL!, [fakeClass("Alpha")]);

    await expect(searchBox(page)).toHaveCount(1);
    await expect(searchBox(page)).toHaveAttribute("placeholder", "Search");
    await expect(page.getByText("Filter by...")).toHaveCount(0);
  });

  test("sorts the rows which the search leaves", async ({ page, baseURL }) => {
    await open(page, baseURL!, [
      fakeClass("Group B"),
      fakeClass("Other"),
      fakeClass("Group A"),
    ]);

    await searchBox(page).fill("group");
    await header(page, "Name").click();
    await header(page, "Name").click();

    await expect(nameCells(page)).toHaveText(["Group B", "Group A"]);
  });

  const numbered = (count: number): ListedClass[] =>
    Array.from({ length: count }, (_, index) =>
      fakeClass(`Class ${String(index + 1).padStart(2, "0")}`),
    );

  test("shows no pager for ten classes", async ({ page, baseURL }) => {
    await open(page, baseURL!, numbered(10));

    await expect(nameCells(page)).toHaveCount(10);
    await expect(pagerButton(page, "Next")).toHaveCount(0);
    await expect(pagerButton(page, "Previous")).toHaveCount(0);
  });

  test("shows ten rows and a pager for eleven classes", async ({
    page,
    baseURL,
  }) => {
    const classes = numbered(11);
    await open(page, baseURL!, classes);

    await expect(nameCells(page)).toHaveText(names(classes.slice(0, 10)));
    await expect(pagerButton(page, "Previous")).toBeDisabled();

    await pagerButton(page, "Next").click();

    await expect(nameCells(page)).toHaveText(["Class 11"]);
    await expect(pagerButton(page, "Next")).toBeDisabled();
  });

  test("sorts all pages, not only the visible one", async ({
    page,
    baseURL,
  }) => {
    const classes = numbered(11).reverse();
    await open(page, baseURL!, classes);
    await expect(nameCells(page)).toHaveText(names(classes.slice(0, 10)));

    await header(page, "Name").click();

    await expect(nameCells(page)).toHaveText(names(classes.slice(1).reverse()));
  });

  test("goes back to the first page when a search is typed on the second", async ({
    page,
    baseURL,
  }) => {
    await open(page, baseURL!, numbered(11));
    await pagerButton(page, "Next").click();
    await expect(nameCells(page)).toHaveText(["Class 11"]);

    await searchBox(page).fill("Class 0");

    await expect(nameCells(page)).toHaveCount(9);
    await expect(nameCells(page).first()).toHaveText("Class 01");
  });

  test("shows an empty teacher cell for a teacher without a name and still opens the class", async ({
    page,
    baseURL,
  }) => {
    const nameless = fakeClass("Nameless", null);
    await open(page, baseURL!, [nameless, fakeClass("Other")]);

    await expect(rowOf(page, nameless.id).getByRole("cell").nth(1)).toHaveText(
      "",
    );

    await rowOf(page, nameless.id).getByRole("cell").nth(1).click();

    await expect(page).toHaveURL(`${baseURL}/class/${nameless.id}/detail`);
  });
});
