import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  adminId,
  anyToast,
  askToDelete,
  confirmButton,
  countRequests,
  createStoredAccount,
  createStoredClass,
  deleteFailedText,
  deleteStoredAccount,
  deletedText,
  expectNotShown,
  failRequests,
  modal,
  openUserPage,
  toasts,
  uniqueName,
  userPath,
  userStatus,
  waitForDelete,
} from "./user-actions-helpers";

test.describe("a delete of a user which does not succeed", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("shows the error, keeps the page and keeps the user when the server fails", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const user = await createStoredAccount(request, apiURL);
    await failRequests(page, "DELETE", userPath(user.id), { status: 500 });
    await openUserPage(page, baseURL!, user.id);
    await askToDelete(page, user.id);

    await confirmButton(page).click();

    await expect(toasts(page, deleteFailedText)).toBeVisible();
    await expect(modal(page)).toBeHidden();
    expect(page.url()).toBe(`${baseURL}/user/${user.id}/detail`);
    await expectNotShown(toasts(page, deletedText));
    expect(await userStatus(request, apiURL, user.id)).toBe(200);
  });

  test("deletes on the next try after a failure", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const user = await createStoredAccount(request, apiURL);
    const deletes = countRequests(page, "DELETE", userPath(user.id));
    await failRequests(page, "DELETE", userPath(user.id), { status: 500 }, 1);
    await openUserPage(page, baseURL!, user.id);
    await askToDelete(page, user.id);
    await confirmButton(page).click();
    await expect(toasts(page, deleteFailedText)).toBeVisible();
    expect(page.url()).toBe(`${baseURL}/user/${user.id}/detail`);

    await askToDelete(page, user.id);
    const second = waitForDelete(page, user.id);
    await confirmButton(page).click();

    expect((await second).status()).toBe(200);
    await expect(toasts(page, deletedText)).toBeVisible();
    await page.waitForURL(`${baseURL}/user`);
    expect(deletes.count).toBe(2);
    expect(await userStatus(request, apiURL, user.id)).toBe(404);
  });

  test("refuses a user who owns a class and gives the general error without a reason (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const user = await createStoredAccount(request, apiURL);
    await createStoredClass(request, apiURL, uniqueName(), user.id);
    await openUserPage(page, baseURL!, user.id);
    await askToDelete(page, user.id);
    const answered = waitForDelete(page, user.id);

    await confirmButton(page).click();

    const response = await answered;
    expect(response.status()).toBe(409);
    expect(await response.json()).toMatchObject({
      errorCode: "USER_OWNS_CLASSES",
    });
    // the same text as for any other failure: it does not say why
    await expect(toasts(page, deleteFailedText)).toBeVisible();
    expect(page.url()).toBe(`${baseURL}/user/${user.id}/detail`);
    await expectNotShown(toasts(page, deletedText));
    expect(await userStatus(request, apiURL, user.id)).toBe(200);
  });

  test("reports success for a user who was deleted elsewhere in the meantime (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const user = await createStoredAccount(request, apiURL);
    await openUserPage(page, baseURL!, user.id);
    await askToDelete(page, user.id);
    await deleteStoredAccount(request, apiURL, user.id);
    expect(await userStatus(request, apiURL, user.id)).toBe(404);
    const answered = waitForDelete(page, user.id);

    await confirmButton(page).click();

    // the server deletes a deleted user again without complaint, although it
    // documents a 404 for a missing user and no longer shows him to a read
    expect((await answered).status()).toBe(200);
    await expect(toasts(page, deletedText)).toBeVisible();
    await page.waitForURL(`${baseURL}/user`);
    await expectNotShown(toasts(page, deleteFailedText));
  });

  test("shows the error when the network drops", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const user = await createStoredAccount(request, apiURL);
    const deletes = countRequests(page, "DELETE", userPath(user.id));
    await failRequests(page, "DELETE", userPath(user.id), "abort");
    await openUserPage(page, baseURL!, user.id);
    await askToDelete(page, user.id);

    await confirmButton(page).click();

    await expect(toasts(page, deleteFailedText)).toBeVisible();
    expect(page.url()).toBe(`${baseURL}/user/${user.id}/detail`);
    expect(deletes.count).toBe(1);
    expect(await userStatus(request, apiURL, user.id)).toBe(200);
  });

  test("signs the admin out when the login is no longer accepted", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const user = await createStoredAccount(request, apiURL);
    await failRequests(page, "DELETE", userPath(user.id), { status: 401 });
    await openUserPage(page, baseURL!, user.id);
    await askToDelete(page, user.id);

    await confirmButton(page).click();

    await page.waitForURL(/\/logout/);
    await expectNotShown(anyToast(page));
    expect(await userStatus(request, apiURL, user.id)).toBe(200);
  });

  test("goes to the list as for any user when the delete of the own account is answered as done (answered by a stub)", async ({
    page,
    baseURL,
  }) => {
    // the real delete would remove the login every test uses: the answer is
    // given by the test, so this records what the page does, not the backend
    await failRequests(page, "DELETE", userPath(adminId), {
      status: 200,
      body: {
        id: adminId,
        email: "stub@example.com",
        oidcSub: "1234",
        name: "Stub",
        type: "ADMIN",
      },
    });
    await openUserPage(page, baseURL!, adminId);
    await askToDelete(page, adminId);

    await confirmButton(page).click();

    await expect(toasts(page, deletedText)).toBeVisible();
    await page.waitForURL(`${baseURL}/user`);
  });
});
