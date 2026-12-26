import { Locator } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { fakeStudent, stubStudents } from "../classes/class-students-helpers";
import {
  bodyRows,
  createNamedLesson,
  fakeClass,
  header,
  numberedUsers,
  openClasses,
  openUsers,
  pagerButton,
  userNameCells,
} from "./data-table-rendering-helpers";

const cursorOf = (row: Locator): Promise<string> =>
  row.evaluate((element) => getComputedStyle(element).cursor);

test.describe("the rows of the table act on their own item", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("shows the pointer over a row of a table with a row action and not over a row of a table without one", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openClasses(page, baseURL!, [fakeClass("Pointer one")]);
    await bodyRows(page).first().hover();
    // The pointer comes with the hover style of an interactive table, which
    // applies only on devices that can hover. A touch device has no pointer
    // cursor over any row.
    const canHover = await page.evaluate(
      () => matchMedia("(hover: hover)").matches,
    );
    expect(await cursorOf(bodyRows(page).first())).toBe(
      canHover ? "pointer" : "auto",
    );

    const setup = await createNamedLesson(request, apiURL, ["Pointer task"]);
    await stubStudents(page, setup.classId, [fakeStudent()]);
    await page.goto(`${baseURL}/class/${setup.classId}/students`);
    await expect(bodyRows(page)).toHaveCount(1);
    await bodyRows(page).first().hover();
    expect(await cursorOf(bodyRows(page).first())).not.toBe("pointer");
  });

  test("opens the user of the row on the second page when a cell of it is clicked", async ({
    page,
    baseURL,
  }) => {
    const users = numberedUsers(11);
    await openUsers(page, baseURL!, users);
    await pagerButton(page, "Next").click();
    await expect(userNameCells(page)).toHaveText(["Rendering 11"]);

    await userNameCells(page).first().click();

    await expect(page).toHaveURL(`${baseURL}/user/${users[10].id}/detail`);
  });

  test("opens the item the row shows after a sort, not the item which had that place before", async ({
    page,
    baseURL,
  }) => {
    const users = numberedUsers(3).reverse();
    await openUsers(page, baseURL!, users);
    await expect(userNameCells(page)).toHaveText([
      "Rendering 03",
      "Rendering 02",
      "Rendering 01",
    ]);

    await header(page, "Name").click();
    await expect(userNameCells(page)).toHaveText([
      "Rendering 01",
      "Rendering 02",
      "Rendering 03",
    ]);
    await bodyRows(page).first().locator("td").nth(1).click();

    await expect(page).toHaveURL(`${baseURL}/user/${users[2].id}/detail`);
  });

  test("shows a name cell and a cell for each task in the rows of the progress list and no pointer over them", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createNamedLesson(request, apiURL, [
      "Progress task one",
      "Progress task two",
    ]);
    await stubStudents(page, setup.classId, [fakeStudent(), fakeStudent()]);

    await page.goto(
      `${baseURL}/class/${setup.classId}/session/${setup.sessionId}/progress`,
    );

    await expect(bodyRows(page)).toHaveCount(2);
    await expect(bodyRows(page).first().locator("td")).toHaveCount(3);
    await expect(page.getByRole("columnheader")).toHaveText([
      "Name",
      "Task 1",
      "Task 2",
    ]);
    await expect(bodyRows(page).first().locator("td").first()).not.toHaveText(
      "",
    );
    await bodyRows(page).first().hover();
    expect(await cursorOf(bodyRows(page).first())).not.toBe("pointer");
    await expect(page.locator("thead svg")).toHaveCount(0);
  });

  test("keeps the link of a header which is given as a component", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createNamedLesson(request, apiURL, [
      "Link task one",
      "Link task two",
    ]);
    await stubStudents(page, setup.classId, [fakeStudent()]);

    await page.goto(
      `${baseURL}/class/${setup.classId}/session/${setup.sessionId}/progress`,
    );

    const link = page
      .getByRole("columnheader", { name: "Task 1" })
      .getByRole("link");
    await expect(link).toHaveAttribute(
      "href",
      `/class/${setup.classId}/session/${setup.sessionId}/task/${setup.taskIds[0]}/student`,
    );
    await expect(
      page.getByRole("columnheader", { name: "Task 2" }).getByRole("link"),
    ).toHaveAttribute(
      "href",
      `/class/${setup.classId}/session/${setup.sessionId}/task/${setup.taskIds[1]}/student`,
    );
    await link.click();
    await expect(page).toHaveURL(
      `${baseURL}/class/${setup.classId}/session/${setup.sessionId}/task/${setup.taskIds[0]}/student`,
    );
  });
});
