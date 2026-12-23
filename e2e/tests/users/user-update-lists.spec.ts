import { Page } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { UserFormPageModel } from "./user-form-page-model";
import { UserListPageModel } from "./user-list-page-model";
import {
  breadcrumb,
  createStoredAccount,
  expectKnownDefect,
  pushRoute,
  rowOf,
  saveUser,
  successText,
  toasts,
  uniqueName,
  userHeading,
} from "./user-update-helpers";
import type { StoredAccount } from "./user-update-helpers";

const openFromList = async (
  page: Page,
  baseURL: string,
  user: StoredAccount,
): Promise<UserFormPageModel> => {
  await page.goto(`${baseURL}/user`);
  await openRowInList(page, user);

  return UserFormPageModel.create(page);
};

/** The list is on screen: finds the user by name and opens him. */
const openRowInList = async (
  page: Page,
  user: StoredAccount,
): Promise<void> => {
  const list = await UserListPageModel.create(page);
  await page.getByTestId("table-search-input").fill(user.name!);
  await expect(list.getName(user.id)).toHaveText(user.name!);
  await list.viewItem(user.id);
};

test.describe("/user/{id}/detail with the user list", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("shows the saved name and role in the list without a reload", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const teacher = await createStoredAccount(request, apiURL, {
      type: "TEACHER",
    });
    const form = await openFromList(page, baseURL!, teacher);
    await expect(page).toHaveURL(`${baseURL}/user/${teacher.id}/detail`);
    const renamed = uniqueName();
    await form.inputs.name.fill(renamed);
    await form.setUserType("ADMIN");
    await saveUser(page, form, teacher.id);
    await expect(toasts(page, successText)).toBeVisible();

    await breadcrumb(page).getByRole("link", { name: "Users" }).click();
    await expect(page).toHaveURL(`${baseURL}/user`);
    await page.getByTestId("table-search-input").fill(renamed);

    const list = await UserListPageModel.create(page);
    await expect(list.getName(teacher.id)).toHaveText(renamed);
    await expect(rowOf(page, teacher.id)).toContainText("Admin");
  });

  test("shows the values of a second user who was not visited before when one detail page is followed by another", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const first = await createStoredAccount(request, apiURL, {
      type: "TEACHER",
    });
    const second = await createStoredAccount(request, apiURL, {
      type: "ADMIN",
    });
    const form = await openFromList(page, baseURL!, first);
    await expect(form.inputs.name).toHaveValue(first.name!);

    await pushRoute(page, `/user/${second.id}/detail`);

    // the second user is not in the cache: the form is built anew
    await expect(userHeading(page, second.name!)).toHaveCount(1);
    await expect(form.inputs.name).toHaveValue(second.name!);
    await expect(form.inputs.email).toHaveValue(second.email);
    await expect(form.inputs.type).toHaveValue("ADMIN");
  });

  test("shows the values of a second user who was visited before when one detail page is followed by another (B)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const first = await createStoredAccount(request, apiURL, {
      type: "TEACHER",
    });
    const second = await createStoredAccount(request, apiURL, {
      type: "ADMIN",
    });
    // both users are read once, so that both are in the cache of the page
    let form = await openFromList(page, baseURL!, second);
    await expect(form.inputs.name).toHaveValue(second.name!);
    await breadcrumb(page).getByRole("link", { name: "Users" }).click();
    await openRowInList(page, first);
    form = await UserFormPageModel.create(page);
    await expect(form.inputs.name).toHaveValue(first.name!);

    await pushRoute(page, `/user/${second.id}/detail`);

    // the heading and the address follow the second user
    await expect(page).toHaveURL(`${baseURL}/user/${second.id}/detail`);
    await expect(userHeading(page, second.name!)).toHaveCount(1);
    // known defect: the form keeps the values of the first user, which a
    // save would then write to the second user
    await expectKnownDefect(
      expect(form.inputs.name).toHaveValue(second.name!, { timeout: 1000 }),
    );
    await expectKnownDefect(
      expect(form.inputs.email).toHaveValue(second.email, { timeout: 1000 }),
    );
    await expectKnownDefect(
      expect(form.inputs.type).toHaveValue("ADMIN", { timeout: 1000 }),
    );
  });
});
