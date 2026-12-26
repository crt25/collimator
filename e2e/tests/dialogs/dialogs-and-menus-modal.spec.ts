import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  allToasts,
  askToDelete,
  cancelButton,
  chooseFrench,
  classPath,
  classStatus,
  closeIcon,
  confirmButton,
  countDeletes,
  deleteFailedText,
  deleteQuestion,
  deletedText,
  expectNotShown,
  failRequests,
  holdRequests,
  makeClass,
  menuItems,
  modal,
  openClassPage,
  settle,
  toast,
  trigger,
  waitForDelete,
} from "./dialogs-and-menus-helpers";

const titleOf = (): string => "Delete Class";

test.describe("the dialog of the class detail page", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("shows the title, the question and two buttons with their texts", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const klass = await makeClass(request, apiURL, "dialog texts");
    const deletes = countDeletes(page, klass.id);
    await openClassPage(page, baseURL!, klass.id);

    await askToDelete(page, klass.id);

    await expect(modal(page).getByRole("heading")).toHaveText(titleOf());
    await expect(modal(page)).toContainText(deleteQuestion);
    await expect(cancelButton(page)).toBeVisible();
    await expect(confirmButton(page)).toHaveText("Delete Class");
    await expect(closeIcon(page)).toBeVisible();
    expect(deletes.count).toBe(0);
  });

  test("closes with Cancel and sends nothing", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const klass = await makeClass(request, apiURL, "dialog cancel");
    const deletes = countDeletes(page, klass.id);
    await openClassPage(page, baseURL!, klass.id);
    await askToDelete(page, klass.id);

    await cancelButton(page).click();

    await expect(modal(page)).toBeHidden();
    await expect(trigger(page, klass.id)).toBeVisible();
    await expectNotShown(allToasts(page));
    expect(deletes.count).toBe(0);
    expect(page.url()).toBe(`${baseURL}/class/${klass.id}/detail`);
    expect(await classStatus(request, apiURL, klass.id)).toBe(200);
  });

  test("draws the X as a button which has no name for assistive tools (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const klass = await makeClass(request, apiURL, "dialog x name");
    await openClassPage(page, baseURL!, klass.id);
    await askToDelete(page, klass.id);

    await expect(closeIcon(page)).toBeVisible();
    await expect(closeIcon(page)).toHaveAccessibleName("");
    await expect(modal(page).getByRole("button", { name: /\S/ })).toHaveText([
      "Cancel",
      "Delete Class",
    ]);
  });

  test("closes with the X and sends nothing", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const klass = await makeClass(request, apiURL, "dialog x");
    const deletes = countDeletes(page, klass.id);
    await openClassPage(page, baseURL!, klass.id);
    await askToDelete(page, klass.id);

    await closeIcon(page).click();

    await expect(modal(page)).toBeHidden();
    await expectNotShown(allToasts(page));
    expect(deletes.count).toBe(0);
    expect(page.url()).toBe(`${baseURL}/class/${klass.id}/detail`);
    expect(await classStatus(request, apiURL, klass.id)).toBe(200);
  });

  test("closes on Escape and sends nothing", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const klass = await makeClass(request, apiURL, "dialog escape");
    const deletes = countDeletes(page, klass.id);
    await openClassPage(page, baseURL!, klass.id);
    await askToDelete(page, klass.id);

    await page.keyboard.press("Escape");

    await expect(modal(page)).toBeHidden();
    await expectNotShown(allToasts(page));
    expect(deletes.count).toBe(0);
    expect(await classStatus(request, apiURL, klass.id)).toBe(200);
  });

  test("closes on a click beside the dialog and sends nothing", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const klass = await makeClass(request, apiURL, "dialog backdrop");
    const deletes = countDeletes(page, klass.id);
    await openClassPage(page, baseURL!, klass.id);
    await askToDelete(page, klass.id);
    await settle(page);

    await page.mouse.click(2, 2);

    await expect(modal(page)).toBeHidden();
    await expectNotShown(allToasts(page));
    expect(deletes.count).toBe(0);
    expect(await classStatus(request, apiURL, klass.id)).toBe(200);
  });

  test("can be opened again after Cancel, shows the same texts and then confirms with one request", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const klass = await makeClass(request, apiURL, "dialog again");
    const deletes = countDeletes(page, klass.id);
    await openClassPage(page, baseURL!, klass.id);
    await askToDelete(page, klass.id);
    await cancelButton(page).click();
    await expect(modal(page)).toBeHidden();

    await askToDelete(page, klass.id);

    await expect(modal(page).getByRole("heading")).toHaveText(titleOf());
    await expect(modal(page)).toContainText(deleteQuestion);
    expect(deletes.count).toBe(0);

    const deleted = waitForDelete(page, klass.id);
    await confirmButton(page).click();
    expect((await deleted).status()).toBe(200);

    await page.waitForURL(`${baseURL}/class`);
    expect(deletes.count).toBe(1);
    expect(await classStatus(request, apiURL, klass.id)).toBe(404);
  });

  test("closes on Confirm at once, while the delete is still unanswered, and shows no toast yet", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const klass = await makeClass(request, apiURL, "dialog pending");
    const deletes = countDeletes(page, klass.id);
    const held = await holdRequests(page, "DELETE", classPath(klass.id));
    await openClassPage(page, baseURL!, klass.id);
    await askToDelete(page, klass.id);

    await confirmButton(page).click();

    await expect(modal(page)).toBeHidden();
    await expect.poll(() => deletes.count).toBe(1);
    await expectNotShown(allToasts(page));
    expect(page.url()).toBe(`${baseURL}/class/${klass.id}/detail`);
    expect(await classStatus(request, apiURL, klass.id)).toBe(200);

    held.release();

    await expect(toast(page, deletedText)).toBeVisible();
    await page.waitForURL(`${baseURL}/class`);
    expect(deletes.count).toBe(1);
  });

  test("tells that the class is deleted and leads to the class list when the delete succeeds", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const klass = await makeClass(request, apiURL, "dialog success");
    const deletes = countDeletes(page, klass.id);
    await openClassPage(page, baseURL!, klass.id);
    await askToDelete(page, klass.id);

    const deleted = waitForDelete(page, klass.id);
    const shown = toast(page, deletedText).waitFor({ state: "visible" });
    await confirmButton(page).click();

    expect((await deleted).status()).toBe(200);
    await shown;
    await page.waitForURL(`${baseURL}/class`);
    await expectNotShown(toast(page, deleteFailedText));
    expect(deletes.count).toBe(1);
    expect(await classStatus(request, apiURL, klass.id)).toBe(404);
  });

  test("tells that the delete failed, stays on the page and keeps the class when the delete fails", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const klass = await makeClass(request, apiURL, "dialog failure");
    await failRequests(page, "DELETE", classPath(klass.id), { status: 500 });
    await openClassPage(page, baseURL!, klass.id);
    await askToDelete(page, klass.id);

    await confirmButton(page).click();

    await expect(toast(page, deleteFailedText)).toBeVisible();
    await expectNotShown(toast(page, deletedText));
    await expect(modal(page)).toBeHidden();
    await expect(menuItems(page)).toHaveCount(0);
    expect(page.url()).toBe(`${baseURL}/class/${klass.id}/detail`);
    expect(await classStatus(request, apiURL, klass.id)).toBe(200);
  });

  test("shows its texts and the result in the chosen language", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const klass = await makeClass(request, apiURL, "dialog french");
    await openClassPage(page, baseURL!, klass.id);
    await chooseFrench(page);

    await askToDelete(page, klass.id);

    await expect(modal(page).getByRole("heading")).toHaveText(
      "Effacer la classe",
    );
    await expect(modal(page)).toContainText(
      "Êtes-vous sûr ? Vous ne pourrez pas annuler cette action ensuite.",
    );
    await expect(cancelButton(page)).toBeHidden();
    await expect(
      modal(page).getByRole("button", { name: "Annuler" }),
    ).toBeVisible();
    await expect(confirmButton(page)).toHaveText("Effacer la classe");

    await confirmButton(page).click();

    await expect(toast(page, "La classe a été effacée.")).toBeVisible();
    await expectNotShown(toast(page, deletedText));
  });
});
