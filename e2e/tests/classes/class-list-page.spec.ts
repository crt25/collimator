import { Page } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { adminHeaders } from "../task/solve-submit-helpers";
import {
  adminId,
  answerOrder,
  adminName,
  createButton,
  createStoredClass,
  createTeacherName,
  createUser,
  deleteStoredClass,
  descriptionText,
  detailsButton,
  header,
  nameCells,
  openList,
  patchStoredClass,
  rowOf,
  routeRealClasses,
  searchBox,
  sortIconOf,
  uniqueName,
} from "./class-list-helpers";

const detailUrl = (baseURL: string, id: number): string =>
  `${baseURL}/class/${id}/detail`;

/** Opens the list showing only the given classes, waiting for the first one. */
const openOnly = async (
  page: Page,
  baseURL: string,
  ids: number[],
): Promise<void> => {
  await routeRealClasses(page, (klass) => ids.includes(klass.id));
  await openList(page, baseURL, ids[0]);
};

test.describe("/class list of real classes", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("shows the tab title, the heading and the description", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const id = await createStoredClass(request, apiURL, uniqueName());

    await openOnly(page, baseURL!, [id]);

    await expect(page).toHaveTitle(/^\S+ - Classes$/);
    await expect(
      page.getByText("Class Manager", { exact: true }).first(),
    ).toBeVisible();
    await expect(
      page.getByText(descriptionText, { exact: true }),
    ).toBeVisible();
    await expect(createButton(page)).toHaveText("Create Class");
  });

  test("shows a class with its name, its teacher and a details button under the headers Name and Teacher", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const name = uniqueName();
    const id = await createStoredClass(request, apiURL, name);

    await openOnly(page, baseURL!, [id]);

    await expect(page.getByTestId(`class-${id}-name`)).toHaveText(name);
    await expect(rowOf(page, id).getByRole("cell").nth(1)).toHaveText(
      adminName,
    );
    await expect(
      rowOf(page, id).getByRole("button", { name: "View Class Details" }),
    ).toHaveCount(1);
    await expect(page.getByRole("columnheader")).toHaveText([
      "Name",
      "Teacher",
      "",
    ]);
    await expect(rowOf(page, id)).toHaveCount(1);
  });

  test("shows the teacher of each class, also for the classes of another teacher", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const teacherName = createTeacherName();
    const teacher = await createUser(request, apiURL, { name: teacherName });
    const own = await createStoredClass(request, apiURL, uniqueName());
    const other = await createStoredClass(
      request,
      apiURL,
      uniqueName(),
      teacher.id,
    );

    await openOnly(page, baseURL!, [own, other]);

    await expect(rowOf(page, own).getByRole("cell").nth(1)).toHaveText(
      adminName,
    );
    await expect(rowOf(page, other).getByRole("cell").nth(1)).toHaveText(
      teacherName,
    );
  });

  test("lists the classes of other teachers for the admin, although the page speaks of the classes you have created (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const teacher = await createUser(request, apiURL, {
      name: createTeacherName(),
    });
    const name = uniqueName();
    const other = await createStoredClass(request, apiURL, name, teacher.id);
    await page.goto(`${baseURL}/class`);

    await searchBox(page).fill(name);

    await expect(page.getByTestId(`class-${other}-name`)).toHaveText(name);
    await expect(rowOf(page, other).getByRole("cell").nth(1)).not.toHaveText(
      adminName,
    );
  });

  test("shows two classes with the same name as two rows with their own ids, each opening its own detail", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const name = uniqueName();
    const first = await createStoredClass(request, apiURL, name);
    const second = await createStoredClass(request, apiURL, name);
    await openOnly(page, baseURL!, [first, second]);

    await expect(nameCells(page)).toHaveText([name, name]);
    await expect(page.getByTestId(`class-${first}-name`)).toHaveCount(1);
    await expect(page.getByTestId(`class-${second}-name`)).toHaveCount(1);

    await detailsButton(page, second).click();

    await expect(page).toHaveURL(detailUrl(baseURL!, second));
  });

  test("shows a name with markup, quotes and unicode as the text typed", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const name = `${uniqueName()} <b>bold</b> "q" & Ünï 日本`;
    const id = await createStoredClass(request, apiURL, name);

    await openOnly(page, baseURL!, [id]);

    const cell = page.getByTestId(`class-${id}-name`);
    await expect(cell).toHaveText(name);
    await expect(cell.locator("b")).toHaveCount(0);
  });

  test("keeps a name of 100 characters without spaces inside the table", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const name = "W".repeat(100);
    const id = await createStoredClass(request, apiURL, name);

    await openOnly(page, baseURL!, [id]);

    const cell = await page.getByTestId(`class-${id}-name`).boundingBox();
    const table = await page.getByRole("table").boundingBox();
    expect(cell!.x + cell!.width).toBeLessThanOrEqual(
      table!.x + table!.width + 1,
    );
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <=
          document.documentElement.clientWidth,
      ),
    ).toBe(true);
  });

  test("keeps the order of the answer without any sort chosen", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const prefix = uniqueName();
    const ids: number[] = [];
    for (const letter of ["c", "a", "b"]) {
      ids.push(await createStoredClass(request, apiURL, `${prefix} ${letter}`));
    }

    const answered = await answerOrder(request, apiURL, ids);
    expect(answered).toHaveLength(3);

    await openOnly(page, baseURL!, ids);

    // the database is asked for no order, so the order of the answer is the
    // one to expect, whatever it is; sorted by name it would be a, b, c
    await expect(nameCells(page)).toHaveText(answered);
  });

  test("opens the detail of the class from a click on its name", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const id = await createStoredClass(request, apiURL, uniqueName());
    await openOnly(page, baseURL!, [id]);

    await page.getByTestId(`class-${id}-name`).click();

    await expect(page).toHaveURL(detailUrl(baseURL!, id));
    await expect(page.getByTestId("class-form")).toBeVisible();
  });

  test("opens the same detail from a click on the teacher cell, of the row clicked", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const teacherName = createTeacherName();
    const teacher = await createUser(request, apiURL, { name: teacherName });
    const first = await createStoredClass(request, apiURL, uniqueName());
    const second = await createStoredClass(
      request,
      apiURL,
      uniqueName(),
      teacher.id,
    );
    await openOnly(page, baseURL!, [first, second]);

    await rowOf(page, second).getByText(teacherName).click();

    await expect(page).toHaveURL(detailUrl(baseURL!, second));
  });

  test("opens the detail from the details button with one history entry", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const id = await createStoredClass(request, apiURL, uniqueName());
    await openOnly(page, baseURL!, [id]);

    await detailsButton(page, id).click();
    await expect(page).toHaveURL(detailUrl(baseURL!, id));
    await expect(page.getByTestId("class-form")).toBeVisible();

    await page.goBack();

    await expect(page).toHaveURL(`${baseURL}/class`);
    await expect(page.getByTestId(`class-${id}-name`)).toBeVisible();
  });

  test("gives every row one button named View Class Details", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const first = await createStoredClass(request, apiURL, uniqueName());
    const second = await createStoredClass(request, apiURL, uniqueName());
    await openOnly(page, baseURL!, [first, second]);

    await expect(
      page.getByRole("button", { name: "View Class Details" }),
    ).toHaveCount(2);
    await expect(detailsButton(page, first)).toHaveAccessibleName(
      "View Class Details",
    );
  });

  test("opens the form for a new class from the create button", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const id = await createStoredClass(request, apiURL, uniqueName());
    await openOnly(page, baseURL!, [id]);

    await createButton(page).click();

    await expect(page).toHaveURL(`${baseURL}/class/create`);
    await expect(page.getByTestId("class-form")).toBeVisible();
  });

  test("shows a class made through the API after a reload and no longer shows it once it is deleted", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await page.goto(`${baseURL}/class`);
    await expect(page.getByTestId("class-list")).toBeVisible();
    const name = uniqueName();
    const id = await createStoredClass(request, apiURL, name);

    await page.reload();
    await searchBox(page).fill(name);
    await expect(page.getByTestId(`class-${id}-name`)).toHaveText(name);

    await deleteStoredClass(request, apiURL, id);
    await page.reload();
    await searchBox(page).fill(name);

    await expect(page.getByTestId("class-list")).toBeVisible();
    await expect(nameCells(page)).toHaveCount(0);
    await expect(searchBox(page)).toHaveValue(name);
  });

  test("keeps a class listed whose teacher cannot be deleted while he owns it", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const teacher = await createUser(request, apiURL, {
      name: createTeacherName(),
    });
    const id = await createStoredClass(
      request,
      apiURL,
      uniqueName(),
      teacher.id,
    );

    const response = await request.delete(
      `${apiURL}/api/v0/users/${teacher.id}`,
      {
        headers: adminHeaders(),
      },
    );

    expect(response.status()).toBe(409);
    await openOnly(page, baseURL!, [id]);
    await expect(page.getByTestId(`class-${id}-name`)).toBeVisible();
  });

  test("shows the list without the earlier search and sort after going back from a detail (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const prefix = uniqueName();
    const ids: number[] = [];
    for (const letter of ["b", "a", "c"]) {
      ids.push(await createStoredClass(request, apiURL, `${prefix} ${letter}`));
    }
    const answered = await answerOrder(request, apiURL, ids);
    await openOnly(page, baseURL!, ids);
    const unsortedIcon = await sortIconOf(header(page, "Name"));
    await header(page, "Name").click();
    await expect(nameCells(page)).toHaveText([
      `${prefix} a`,
      `${prefix} b`,
      `${prefix} c`,
    ]);
    expect(await sortIconOf(header(page, "Name"))).not.toBe(unsortedIcon);
    await searchBox(page).fill(`${prefix} b`);
    await expect(nameCells(page)).toHaveText([`${prefix} b`]);
    await page.getByTestId(`class-${ids[0]}-name`).click();
    await expect(page).toHaveURL(detailUrl(baseURL!, ids[0]));
    await expect(page.getByTestId("class-form")).toBeVisible();

    await page.goBack();

    await expect(page).toHaveURL(`${baseURL}/class`);
    await expect(nameCells(page)).toHaveText(answered);
    await expect(searchBox(page)).toHaveValue("");
    expect(await sortIconOf(header(page, "Name"))).toBe(unsortedIcon);
  });

  test("lists a class renamed through the API in the order the database answers, as no order is asked of it (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const prefix = uniqueName();
    const ids: number[] = [];
    for (const letter of ["a", "b", "c"]) {
      ids.push(await createStoredClass(request, apiURL, `${prefix} ${letter}`));
    }
    await patchStoredClass(request, apiURL, ids[0], {
      name: `${prefix} a renamed`,
      teacherId: adminId,
    });

    const answered = await answerOrder(request, apiURL, ids);
    expect(answered).toHaveLength(3);
    expect(answered).toContain(`${prefix} a renamed`);

    await openOnly(page, baseURL!, ids);

    // no order is asked of the database: the page shows the answer as it is,
    // and the renamed class is where the database puts it
    await expect(nameCells(page)).toHaveText(answered);
  });
});
