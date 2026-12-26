import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  classNameCells,
  fakeClass,
  fakeUser,
  firstTen,
  header,
  openClasses,
  openUsers,
  searchBox,
  sortIconOf,
  teacherCells,
  twelveNames,
  userNameCells,
} from "./data-table-state-helpers";

test.describe("the sort state of the table on /class and /user", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("sorts by one column at a time: sorting by the teacher replaces the sort by the name", async ({
    page,
    baseURL,
  }) => {
    await openClasses(page, baseURL!, [
      fakeClass("One", "Zoe"),
      fakeClass("Two", "Max"),
      fakeClass("Three", "Ann"),
    ]);
    const neutral = await sortIconOf(header(page, "Name"));

    await header(page, "Name").click();
    await expect(classNameCells(page)).toHaveText(["One", "Three", "Two"]);
    expect(await sortIconOf(header(page, "Name"))).not.toBe(neutral);

    await header(page, "Teacher").click();

    await expect(classNameCells(page)).toHaveText(["Three", "Two", "One"]);
    await expect(teacherCells(page)).toHaveText(["Ann", "Max", "Zoe"]);
    expect(await sortIconOf(header(page, "Name"))).toBe(neutral);
    expect(await sortIconOf(header(page, "Teacher"))).not.toBe(neutral);
  });

  test("shows the icon of a sorted header as the same markup on another header in the same state", async ({
    page,
    baseURL,
  }) => {
    await openClasses(page, baseURL!, [
      fakeClass("B", "Y"),
      fakeClass("A", "Z"),
      fakeClass("C", "X"),
    ]);
    const neutral = await sortIconOf(header(page, "Teacher"));

    await header(page, "Name").click();
    await expect(classNameCells(page)).toHaveText(["A", "B", "C"]);
    const nameAscending = await sortIconOf(header(page, "Name"));
    await header(page, "Name").click();
    await expect(classNameCells(page)).toHaveText(["C", "B", "A"]);
    const nameDescending = await sortIconOf(header(page, "Name"));

    await header(page, "Teacher").click();
    await expect(teacherCells(page)).toHaveText(["X", "Y", "Z"]);
    const teacherAscending = await sortIconOf(header(page, "Teacher"));
    await header(page, "Teacher").click();
    await expect(teacherCells(page)).toHaveText(["Z", "Y", "X"]);
    const teacherDescending = await sortIconOf(header(page, "Teacher"));

    expect(new Set([neutral, nameAscending, nameDescending]).size).toBe(3);
    expect(teacherAscending).toBe(nameAscending);
    expect(teacherDescending).toBe(nameDescending);
  });

  test("sorts a list of twelve rows with a digit in a late row by the numbers in the names and ignoring case (known quirk?)", async ({
    page,
    baseURL,
  }) => {
    const data = twelveNames(
      ["Class 10", "Class 2", "beta", "Alpha"],
      ["zz tail 1", "zz tail 2"],
    );
    await openClasses(
      page,
      baseURL!,
      data.map((name) => fakeClass(name)),
    );

    await header(page, "Name").click();

    await expect(classNameCells(page)).toHaveText(
      firstTen(["Alpha", "beta", "Class 2", "Class 10", ...data.slice(4)]),
    );
  });

  test("sorts a list of twelve rows with no digit in the late rows ignoring case, with 10 still before 2 (known quirk?)", async ({
    page,
    baseURL,
  }) => {
    const data = twelveNames(
      ["Class 2", "Class 10", "beta", "Alpha"],
      ["zz tail a", "zz tail b"],
    );
    await openClasses(
      page,
      baseURL!,
      data.map((name) => fakeClass(name)),
    );

    await header(page, "Name").click();

    await expect(classNameCells(page)).toHaveText(
      firstTen(["Alpha", "beta", "Class 10", "Class 2", ...data.slice(4)]),
    );
  });

  test("chooses the way of sorting from the rows the search leaves: the same three names sort differently once a search narrows the list (known quirk?)", async ({
    page,
    baseURL,
  }) => {
    const data = twelveNames(
      ["Class 10", "class 5", "Class 2", "Other"],
      ["zz tail 1", "zz tail 2"],
    );
    await openClasses(
      page,
      baseURL!,
      data.map((name) => fakeClass(name)),
    );
    await header(page, "Name").click();
    await expect(classNameCells(page).first()).toHaveText("Class 2");
    await expect(classNameCells(page).nth(1)).toHaveText("class 5");
    await expect(classNameCells(page).nth(2)).toHaveText("Class 10");

    await searchBox(page).fill("class");

    await expect(classNameCells(page)).toHaveText([
      "Class 10",
      "Class 2",
      "class 5",
    ]);
  });

  test("keeps rows with the same value in the order of the data, in both directions", async ({
    page,
    baseURL,
  }) => {
    await openClasses(page, baseURL!, [
      fakeClass("same", "Zed"),
      fakeClass("other", "Mid"),
      fakeClass("same", "Amy"),
      fakeClass("same", "Bob"),
    ]);

    await header(page, "Name").click();
    await expect(classNameCells(page)).toHaveText([
      "other",
      "same",
      "same",
      "same",
    ]);
    await expect(teacherCells(page)).toHaveText(["Mid", "Zed", "Amy", "Bob"]);

    await header(page, "Name").click();
    await expect(classNameCells(page)).toHaveText([
      "same",
      "same",
      "same",
      "other",
    ]);
    await expect(teacherCells(page)).toHaveText(["Zed", "Amy", "Bob", "Mid"]);
  });

  test("sorts a user without a name without an error, but the place of that user and of the names around it is not a sort order (known quirk?)", async ({
    page,
    baseURL,
  }) => {
    const users = [
      fakeUser("Mia"),
      fakeUser(null),
      fakeUser("Abe"),
      fakeUser("Zoe"),
      fakeUser("Eve"),
    ];
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await openUsers(page, baseURL!, users);

    // the empty name is "greater" and "smaller" than every name at once, so
    // the engine's sort leaves the names around it out of order: Mia comes
    // last in the ascending list and first in the descending one
    await header(page, "Name").click();
    await expect(userNameCells(page)).toHaveText([
      "Abe",
      "Eve",
      "Zoe",
      "",
      "Mia",
    ]);
    await header(page, "Name").click();
    await expect(userNameCells(page)).toHaveText([
      "Mia",
      "",
      "Zoe",
      "Eve",
      "Abe",
    ]);

    expect(errors).toEqual([]);
  });

  test("sorts when the icon inside the header is clicked", async ({
    page,
    baseURL,
  }) => {
    await openClasses(page, baseURL!, [fakeClass("b"), fakeClass("a")]);

    await header(page, "Name").locator("svg").click();

    await expect(classNameCells(page)).toHaveText(["a", "b"]);
  });

  test("cannot be sorted from the keyboard: the header takes no focus and Enter and Space do nothing (known quirk?)", async ({
    page,
    baseURL,
  }) => {
    await openClasses(page, baseURL!, [fakeClass("b"), fakeClass("a")]);
    const name = header(page, "Name");
    await expect(name).not.toHaveAttribute("tabindex", /.+/);

    await name.focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Space");
    const focusedHeader = await page.evaluate(
      () => document.activeElement?.closest("th") !== null,
    );

    // a sort by the keys would have made this click sort descending
    await name.click();
    await expect(classNameCells(page)).toHaveText(["a", "b"]);
    expect(focusedHeader).toBe(false);
  });
});
