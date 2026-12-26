import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  askToDelete,
  cancelButton,
  classPages,
  classStatus,
  closeIcon,
  confirmButton,
  countDeletes,
  deleteItem,
  deleteQuestion,
  makeClass,
  menuItems,
  modal,
  nameOf,
  openClassPage,
  pageOf,
  routeRealClasses,
  tabTrigger,
  trigger,
} from "./class-actions-helpers";

test.describe("the Actions menu of a class", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  for (const which of classPages) {
    test(`offers only the delete item on the ${which} page of the class`, async ({
      page,
      baseURL,
      request,
      apiURL,
    }) => {
      const klass = await makeClass(request, apiURL);
      await openClassPage(page, baseURL!, klass.id, which);
      await expect(menuItems(page)).toHaveCount(0);

      await expect(trigger(page, klass.id)).toHaveText("Actions");
      await trigger(page, klass.id).click();

      await expect(menuItems(page)).toHaveText(["Delete Class"]);
      await expect(deleteItem(page, klass.id)).toBeVisible();
      await expect(deleteItem(page, klass.id)).toHaveText("Delete Class");
      await expect(modal(page)).toHaveCount(0);
    });
  }

  test("draws the tabs but no Actions menu on the page which creates a lesson", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const klass = await makeClass(request, apiURL);

    await page.goto(`${baseURL}${pageOf(klass.id, "session/create")}`);

    await expect(tabTrigger(page, "session")).toBeVisible({ timeout: 20_000 });
    await expect(tabTrigger(page, "detail")).toBeVisible();
    await expect(tabTrigger(page, "students")).toBeVisible();
    await expect(trigger(page, klass.id)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Actions" })).toHaveCount(0);
  });

  test("closes the menu and asks before it deletes when the delete item is chosen", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const klass = await makeClass(request, apiURL);
    const deletes = countDeletes(page, klass.id);
    await openClassPage(page, baseURL!, klass.id);

    await askToDelete(page, klass.id);

    await expect(modal(page).getByRole("heading")).toHaveText("Delete Class");
    await expect(modal(page)).toContainText(deleteQuestion);
    await expect(confirmButton(page)).toHaveText("Delete Class");
    await expect(cancelButton(page)).toBeVisible();
    await expect(menuItems(page)).toHaveCount(0);
    expect(deletes.count).toBe(0);
    expect(new URL(page.url()).pathname).toBe(pageOf(klass.id, "detail"));
    expect(await classStatus(request, apiURL, klass.id)).toBe(200);
  });

  test("keeps the class and the page when the question is cancelled", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const klass = await makeClass(request, apiURL);
    const deletes = countDeletes(page, klass.id);
    await routeRealClasses(page, (item) => item.id === klass.id);
    await openClassPage(page, baseURL!, klass.id);
    await askToDelete(page, klass.id);

    await cancelButton(page).click();

    await expect(modal(page)).toBeHidden();
    expect(deletes.count).toBe(0);
    expect(new URL(page.url()).pathname).toBe(pageOf(klass.id, "detail"));
    expect(await classStatus(request, apiURL, klass.id)).toBe(200);
    // the class is still in the list
    await page.goto(`${baseURL}/class`);
    await expect(nameOf(page, klass.id)).toHaveText(klass.name);
  });

  test("keeps the class when the question is closed with the cross or with Escape", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const klass = await makeClass(request, apiURL);
    const deletes = countDeletes(page, klass.id);
    await openClassPage(page, baseURL!, klass.id);

    await askToDelete(page, klass.id);
    await closeIcon(page).click();
    await expect(modal(page)).toBeHidden();

    await askToDelete(page, klass.id);
    await page.keyboard.press("Escape");
    await expect(modal(page)).toBeHidden();

    expect(deletes.count).toBe(0);
    expect(new URL(page.url()).pathname).toBe(pageOf(klass.id, "detail"));
    expect(await classStatus(request, apiURL, klass.id)).toBe(200);
  });

  test("opens the question with the keyboard alone", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const klass = await makeClass(request, apiURL);
    const deletes = countDeletes(page, klass.id);
    await openClassPage(page, baseURL!, klass.id);

    await trigger(page, klass.id).focus();
    await page.keyboard.press("Enter");
    await expect(deleteItem(page, klass.id)).toBeVisible();
    await page.keyboard.press("ArrowDown");
    // the menu marks the item it would choose; the focus stays on the menu
    await expect(deleteItem(page, klass.id)).toHaveAttribute(
      "data-highlighted",
      "",
    );
    await page.keyboard.press("Enter");

    await expect(modal(page)).toBeVisible();
    await expect(modal(page).getByRole("heading")).toHaveText("Delete Class");
    expect(deletes.count).toBe(0);
  });
});
