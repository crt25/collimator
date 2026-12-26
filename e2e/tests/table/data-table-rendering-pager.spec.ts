import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  bodyRows,
  currentPage,
  expectCurrentPage,
  expectNoPager,
  fakeUser,
  focusUntil,
  mockUsers,
  namesFrom,
  numberButton,
  numberButtons,
  numberedUsers,
  openUsers,
  pagerButton,
  pagination,
  searchBox,
  shownNumbers,
  userNameCells,
} from "./data-table-rendering-helpers";

test.describe("the pager of the table", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("shortens twelve pages with an ellipsis and keeps the first, the last and the neighbors of the current page", async ({
    page,
    baseURL,
  }) => {
    await openUsers(page, baseURL!, numberedUsers(120));
    const ellipses = pagination(page).locator("[data-part='ellipsis']");

    expect(await shownNumbers(page)).toEqual([1, 2, 3, 4, 5, 12]);
    await expect(ellipses).toHaveCount(1);

    for (let target = 2; target <= 6; target++) {
      await pagerButton(page, "Next").click();
      await expectCurrentPage(page, target);
    }
    await expect(userNameCells(page).first()).toHaveText("Rendering 51");
    expect(await shownNumbers(page)).toEqual([1, 5, 6, 7, 12]);
    await expect(ellipses).toHaveCount(2);

    await numberButton(page, 12).click();
    await expect(userNameCells(page).first()).toHaveText("Rendering 111");
    await expectCurrentPage(page, 12);
    expect(await shownNumbers(page)).toEqual([1, 8, 9, 10, 11, 12]);
    await expect(ellipses).toHaveCount(1);
    await expect(pagerButton(page, "Next")).toBeDisabled();

    await numberButton(page, 1).click();
    await expect(userNameCells(page).first()).toHaveText("Rendering 01");
    expect(await shownNumbers(page)).toEqual([1, 2, 3, 4, 5, 12]);
  });

  test("removes the pager when a search leaves ten rows or fewer and brings it back on the first page when the search is cleared", async ({
    page,
    baseURL,
  }) => {
    await openUsers(page, baseURL!, [
      ...numberedUsers(6, "Alpha"),
      ...numberedUsers(19, "Omega"),
    ]);
    await expect(numberButtons(page)).toHaveText(["1", "2", "3"]);

    await searchBox(page).fill("Alpha");

    await expect(userNameCells(page)).toHaveText(namesFrom(1, 6, "Alpha"));
    await expectNoPager(page);

    await searchBox(page).fill("");

    await expect(bodyRows(page)).toHaveCount(10);
    await expect(userNameCells(page)).toHaveText([
      ...namesFrom(1, 6, "Alpha"),
      ...namesFrom(1, 4, "Omega"),
    ]);
    await expect(numberButtons(page)).toHaveText(["1", "2", "3"]);
    await expectCurrentPage(page, 1);
  });

  test("lands on a valid page when the data shrinks below the page the user is on", async ({
    page,
    baseURL,
  }) => {
    const users = numberedUsers(12);
    const list = await openUsers(page, baseURL!, users);
    await pagerButton(page, "Next").click();
    await expect(userNameCells(page)).toHaveText(
      namesFrom(11, 12, "Rendering"),
    );

    const before = list.requests;
    list.users = users.slice(0, 10);
    await focusUntil(page, () => list.requests > before);

    await expect(bodyRows(page)).toHaveCount(10);
    await expect(userNameCells(page)).toHaveText(namesFrom(1, 10, "Rendering"));
    await expectNoPager(page);
    expect(await currentPage(page)).toBeNull();
  });

  test("shows the pager again with the first page current when the data grows after it shrank", async ({
    page,
    baseURL,
  }) => {
    const users = numberedUsers(12);
    const list = await mockUsers(page, users);
    await page.goto(`${baseURL}/user`);
    await expect(numberButtons(page)).toHaveText(["1", "2"]);

    let before = list.requests;
    list.users = users.slice(0, 3).concat([fakeUser("Rendering extra")]);
    await focusUntil(page, () => list.requests > before);
    await expect(bodyRows(page)).toHaveCount(4);
    await expectNoPager(page);

    before = list.requests;
    list.users = users;
    await focusUntil(page, () => list.requests > before);

    await expect(bodyRows(page)).toHaveCount(10);
    await expect(numberButtons(page)).toHaveText(["1", "2"]);
    await expectCurrentPage(page, 1);
  });
});
