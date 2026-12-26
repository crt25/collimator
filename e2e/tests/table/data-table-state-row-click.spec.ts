import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  createListSetup,
  listPath,
  openList,
  shareButton,
  shareModal,
  titleCells,
  unique,
} from "../sessions/session-list-helpers";
import {
  classNameCells,
  fakeClass,
  header,
  openClasses,
  searchBox,
} from "./data-table-state-helpers";

test.describe("the click on a row of the table", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("does not open the row for a click on the icon inside a button", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createListSetup(request, apiURL, [
      { title: unique("icon lesson") },
    ]);
    const lesson = setup.lessons[0];
    await openList(page, baseURL!, setup.classId);

    await shareButton(page, lesson.sessionId).locator("svg").click();

    await expect(shareModal(page)).toBeVisible();
    await expect(page).toHaveURL(`${baseURL}${listPath(setup.classId)}`);
    await expect(titleCells(page)).toHaveCount(1);
  });

  test("does not open a row for a click on a header or on the search box", async ({
    page,
    baseURL,
  }) => {
    await openClasses(page, baseURL!, [fakeClass("b"), fakeClass("a")]);

    await header(page, "Name").click();
    await expect(classNameCells(page)).toHaveText(["a", "b"]);
    await header(page, "Teacher").click();
    await searchBox(page).click();
    await searchBox(page).fill("a");
    await expect(classNameCells(page)).toHaveText(["a"]);

    await expect(page).toHaveURL(`${baseURL}/class`);
  });
});
