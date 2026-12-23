import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  anyToast,
  askToDelete,
  cancelButton,
  closeIcon,
  confirmButton,
  countRequests,
  createStoredAccount,
  deleteItem,
  deletedText,
  expectNotShown,
  genericLoadText,
  holdRequests,
  modal,
  openUserPage,
  toasts,
  uniqueName,
  userPath,
  userStatus,
  waitForDelete,
} from "./user-actions-helpers";
import { UserListPageModel } from "./user-list-page-model";

test.describe("deleting a user from /user/{id}/detail", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("asks first and shows the fixed texts without deleting anything", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const user = await createStoredAccount(request, apiURL);
    const deletes = countRequests(page, "DELETE", userPath(user.id));
    await openUserPage(page, baseURL!, user.id);

    await askToDelete(page, user.id);

    await expect(modal(page).getByRole("heading")).toHaveText("Delete User");
    await expect(modal(page)).toContainText(
      "Are you sure you want to delete this user?",
    );
    await expect(confirmButton(page)).toHaveText("Delete User");
    await expect(cancelButton(page)).toBeVisible();
    expect(deletes.count).toBe(0);
    expect(page.url()).toBe(`${baseURL}/user/${user.id}/detail`);
    expect(await userStatus(request, apiURL, user.id)).toBe(200);
  });

  test("keeps the user and the page when the question is cancelled", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const user = await createStoredAccount(request, apiURL);
    const deletes = countRequests(page, "DELETE", userPath(user.id));
    await openUserPage(page, baseURL!, user.id);
    await askToDelete(page, user.id);

    await cancelButton(page).click();

    await expect(modal(page)).toBeHidden();
    expect(deletes.count).toBe(0);
    expect(page.url()).toBe(`${baseURL}/user/${user.id}/detail`);
    expect(await userStatus(request, apiURL, user.id)).toBe(200);
    await expectNotShown(anyToast(page));
  });

  test("keeps the user when the question is closed with the cross", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const user = await createStoredAccount(request, apiURL);
    const deletes = countRequests(page, "DELETE", userPath(user.id));
    await openUserPage(page, baseURL!, user.id);
    await askToDelete(page, user.id);

    await closeIcon(page).click();

    await expect(modal(page)).toBeHidden();
    expect(deletes.count).toBe(0);
    expect(await userStatus(request, apiURL, user.id)).toBe(200);
  });

  test("keeps the user when the question is closed with the escape key", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const user = await createStoredAccount(request, apiURL);
    const deletes = countRequests(page, "DELETE", userPath(user.id));
    await openUserPage(page, baseURL!, user.id);
    await askToDelete(page, user.id);

    await page.keyboard.press("Escape");

    await expect(modal(page)).toBeHidden();
    expect(deletes.count).toBe(0);
    expect(page.url()).toBe(`${baseURL}/user/${user.id}/detail`);
    expect(await userStatus(request, apiURL, user.id)).toBe(200);
  });

  test("deletes the user, says so and goes to the list, which no longer has the user", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const base = uniqueName();
    const user = await createStoredAccount(request, apiURL, {
      name: `${base} a`,
    });
    const other = await createStoredAccount(request, apiURL, {
      name: `${base} b`,
    });
    const deletes = countRequests(page, "DELETE", userPath(user.id));
    await page.goto(`${baseURL}/user`);
    let list = await UserListPageModel.create(page);
    await page.getByTestId("table-search-input").fill(base);
    await expect(list.getName(user.id)).toBeVisible();
    await expect(list.getName(other.id)).toBeVisible();
    await list.viewItem(user.id);
    await page.waitForURL(`${baseURL}/user/${user.id}/detail`);
    await expect(
      page.getByTestId(`user-${user.id}-actions-dropdown-button`),
    ).toBeVisible();
    await askToDelete(page, user.id);
    const deleted = waitForDelete(page, user.id);

    await confirmButton(page).click();

    const response = await deleted;
    expect(response.status()).toBe(200);
    expect(await response.json()).toMatchObject({
      id: user.id,
      email: user.email,
      name: user.name,
      type: "TEACHER",
      oidcSub: null,
    });
    await expect(toasts(page, deletedText)).toBeVisible();
    await page.waitForURL(`${baseURL}/user`);
    await expect(modal(page)).toHaveCount(0);
    list = await UserListPageModel.create(page);
    await page.getByTestId("table-search-input").fill(base);
    await expect(list.getName(other.id)).toBeVisible();
    await expect(list.getName(user.id)).toHaveCount(0);
    expect(deletes.count).toBe(1);
    expect(await userStatus(request, apiURL, user.id)).toBe(404);
    expect(await userStatus(request, apiURL, other.id)).toBe(200);
  });

  test("deletes an admin the same way", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const admin = await createStoredAccount(request, apiURL, { type: "ADMIN" });
    await openUserPage(page, baseURL!, admin.id);
    await askToDelete(page, admin.id);
    const deleted = waitForDelete(page, admin.id);

    await confirmButton(page).click();

    const response = await deleted;
    expect(response.status()).toBe(200);
    expect(await response.json()).toMatchObject({
      id: admin.id,
      type: "ADMIN",
    });
    await expect(toasts(page, deletedText)).toBeVisible();
    await page.waitForURL(`${baseURL}/user`);
    expect(await userStatus(request, apiURL, admin.id)).toBe(404);
  });

  test("asks again after a cancel and deletes when that is confirmed", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const user = await createStoredAccount(request, apiURL);
    await openUserPage(page, baseURL!, user.id);
    await askToDelete(page, user.id);
    await cancelButton(page).click();
    await expect(modal(page)).toBeHidden();

    await askToDelete(page, user.id);
    const deleted = waitForDelete(page, user.id);
    await confirmButton(page).click();

    expect((await deleted).status()).toBe(200);
    await page.waitForURL(`${baseURL}/user`);
    expect(await userStatus(request, apiURL, user.id)).toBe(404);
  });

  test("closes the question at once and reports when the answer arrives (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const user = await createStoredAccount(request, apiURL);
    await openUserPage(page, baseURL!, user.id);
    const held = await holdRequests(page, "DELETE", userPath(user.id));
    await askToDelete(page, user.id);
    const deleted = waitForDelete(page, user.id);

    await confirmButton(page).click();

    // nothing shows that the delete is under way
    await expect(modal(page)).toBeHidden();
    await expect(deleteItem(page, user.id)).toBeHidden();
    expect(page.url()).toBe(`${baseURL}/user/${user.id}/detail`);
    await expectNotShown(anyToast(page));
    expect(await userStatus(request, apiURL, user.id)).toBe(200);

    held.release();

    expect((await deleted).status()).toBe(200);
    await expect(toasts(page, deletedText)).toBeVisible();
    await page.waitForURL(`${baseURL}/user`);
  });

  test("shows the page of a deleted user as a failed load", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const user = await createStoredAccount(request, apiURL);
    await openUserPage(page, baseURL!, user.id);
    await askToDelete(page, user.id);
    await confirmButton(page).click();
    await page.waitForURL(`${baseURL}/user`);

    await page.goto(`${baseURL}/user/${user.id}/detail`);

    await expect(page.getByText(genericLoadText)).toBeVisible();
    await expect(
      page.getByTestId(`user-${user.id}-actions-dropdown-button`),
    ).toHaveCount(0);
    await expect(page.getByText(user.name!, { exact: true })).toHaveCount(0);
  });
});
