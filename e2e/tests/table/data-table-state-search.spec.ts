import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  classNameCells,
  expectKnownDefect,
  fakeClass,
  fakeUser,
  header,
  numberedClasses,
  openClasses,
  openUsers,
  pagerButton,
  searchBox,
  userNameCells,
} from "./data-table-state-helpers";

test.describe("the search state of the table on /class and /user", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("matches the text exactly as typed: spaces and characters of a regular expression count", async ({
    page,
    baseURL,
  }) => {
    await openClasses(page, baseURL!, [
      fakeClass("a(b[c"),
      fakeClass("a b"),
      fakeClass("ab"),
    ]);

    await searchBox(page).fill("(b[");
    await expect(classNameCells(page)).toHaveText(["a(b[c"]);

    await searchBox(page).fill("a b");
    await expect(classNameCells(page)).toHaveText(["a b"]);

    await searchBox(page).fill(" ");
    await expect(classNameCells(page)).toHaveText(["a b"]);

    await searchBox(page).fill(".*");
    await expect(classNameCells(page)).toHaveCount(0);
  });

  test("leaves the headers and shows no row, no message and no pager for a search without a match (known quirk?)", async ({
    page,
    baseURL,
  }) => {
    await openClasses(page, baseURL!, numberedClasses(12));
    await expect(pagerButton(page, "Next")).toBeVisible();

    await searchBox(page).fill("zzzz");

    await expect(classNameCells(page)).toHaveCount(0);
    await expect(header(page, "Name")).toBeVisible();
    await expect(header(page, "Teacher")).toBeVisible();
    await expect(page.locator("tbody tr")).toHaveCount(0);
    await expect(page.getByTestId("empty-state-content")).toHaveCount(0);
    await expect(pagerButton(page, "Next")).toHaveCount(0);
    await expect(searchBox(page)).toHaveValue("zzzz");
  });

  test("applies a sort and a search together, whichever was chosen first", async ({
    page,
    baseURL,
  }) => {
    await openClasses(page, baseURL!, [
      fakeClass("Group B"),
      fakeClass("Other"),
      fakeClass("Group A"),
    ]);

    await header(page, "Name").click();
    await header(page, "Name").click();
    await expect(classNameCells(page)).toHaveText([
      "Other",
      "Group B",
      "Group A",
    ]);
    await searchBox(page).fill("group");
    await expect(classNameCells(page)).toHaveText(["Group B", "Group A"]);
    await searchBox(page).fill("");
    await expect(classNameCells(page)).toHaveText([
      "Other",
      "Group B",
      "Group A",
    ]);

    await page.reload();
    await expect(classNameCells(page)).toHaveText([
      "Group B",
      "Other",
      "Group A",
    ]);
    await searchBox(page).fill("group");
    await expect(classNameCells(page)).toHaveText(["Group B", "Group A"]);
    await header(page, "Name").click();
    await expect(classNameCells(page)).toHaveText(["Group A", "Group B"]);
    await header(page, "Name").click();
    await expect(classNameCells(page)).toHaveText(["Group B", "Group A"]);
  });

  test("has one search box which is empty at the start, has the placeholder Search and keeps its text when a header is clicked or the page changes", async ({
    page,
    baseURL,
  }) => {
    await openClasses(page, baseURL!, numberedClasses(12));
    await expect(searchBox(page)).toBeVisible();
    await expect(searchBox(page)).toHaveValue("");
    await expect(searchBox(page)).toHaveAttribute("placeholder", "Search");
    await expect(searchBox(page)).toHaveCount(1);

    await searchBox(page).fill("Class 1");
    await expect(classNameCells(page)).toHaveText([
      "Class 10",
      "Class 11",
      "Class 12",
    ]);
    await header(page, "Name").click();
    await expect(searchBox(page)).toHaveValue("Class 1");

    await searchBox(page).fill("Class");
    await expect(classNameCells(page)).toHaveCount(10);
    await pagerButton(page, "Next").click();
    await expect(classNameCells(page)).toHaveCount(2);
    await expect(searchBox(page)).toHaveValue("Class");
  });

  test("finds a user by a part of the name when the first user has no name (B19)", async ({
    page,
    baseURL,
  }) => {
    await openUsers(page, baseURL!, [
      fakeUser(null),
      fakeUser("Jane Doe"),
      fakeUser("Janet Roe"),
    ]);
    await expect(userNameCells(page)).toHaveCount(3);

    // the whole name finds the user, so the search works but only as an exact
    // match
    await searchBox(page).fill("Jane Doe");
    await expect(userNameCells(page)).toHaveText(["Jane Doe"]);
    await searchBox(page).fill("jane doe");
    await expect(userNameCells(page)).toHaveCount(0);

    await searchBox(page).fill("jan");

    await expectKnownDefect(
      expect(userNameCells(page)).toHaveText(["Jane Doe", "Janet Roe"], {
        timeout: 3_000,
      }),
    );
  });

  test("hides a user without a name for every search text and shows it again when the search is cleared", async ({
    page,
    baseURL,
  }) => {
    await openUsers(page, baseURL!, [
      fakeUser("Jane Doe"),
      fakeUser(null),
      fakeUser("Alan"),
    ]);
    await expect(userNameCells(page)).toHaveText(["Jane Doe", "", "Alan"]);

    await searchBox(page).fill("a");
    await expect(userNameCells(page)).toHaveText(["Jane Doe", "Alan"]);

    await searchBox(page).fill("");
    await expect(userNameCells(page)).toHaveText(["Jane Doe", "", "Alan"]);
  });
});
