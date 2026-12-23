import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { expectKnownDefect } from "../task/task-form-fields-helpers";
import { UserFormPageModel } from "./user-form-page-model";
import { UserListPageModel } from "./user-list-page-model";
import {
  countRequests,
  failureText,
  fillForm,
  findStoredUsers,
  holdRequests,
  openCreateForm,
  openCreateFormFromList,
  successText,
  uniqueEmail,
  uniqueName,
  usersPath,
  waitForCreate,
} from "./user-create-helpers";

test.describe("/user/create from the list", () => {
  let form: UserFormPageModel;
  let posts: { count: number };

  test.beforeEach(async ({ context, page, baseURL }) => {
    await useAdminUser(context);
    posts = countRequests(page, "POST", usersPath);
    form = await openCreateFormFromList(page, baseURL!);
  });

  test("creates a teacher with the typed values", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const name = uniqueName();
    const email = uniqueEmail();
    await fillForm(form, { name, email });

    const created = waitForCreate(page);
    await form.submitButton.click();

    const response = await created;
    expect(response.request().postDataJSON()).toEqual({
      name,
      email,
      authenticationProvider: "MICROSOFT",
      type: "TEACHER",
    });
    expect(response.status()).toBe(201);
    expect(await response.json()).toMatchObject({
      name,
      email,
      type: "TEACHER",
      oidcSub: null,
    });
    await page.waitForURL(`${baseURL}/user`);
    const list = await UserListPageModel.create(page);
    await list.getIdByName(name);
    await expect(list.getNameElementByName(name)).toHaveCount(1);
    const stored = await findStoredUsers(request, apiURL, email);
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ name, type: "TEACHER", oidcSub: null });
    expect(posts.count).toBe(1);
  });

  test("creates an admin when the role is changed", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const name = uniqueName();
    const email = uniqueEmail();
    await fillForm(form, { name, email });
    await form.setUserType("ADMIN");

    const created = waitForCreate(page);
    await form.submitButton.click();

    const response = await created;
    expect(response.request().postDataJSON().type).toBe("ADMIN");
    expect(response.status()).toBe(201);
    expect((await response.json()).type).toBe("ADMIN");
    await page.waitForURL(`${baseURL}/user`);
    const stored = await findStoredUsers(request, apiURL, email);
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ name, type: "ADMIN" });
  });

  test("shows the success toast and returns to the list", async ({
    page,
    baseURL,
  }) => {
    const name = uniqueName();
    await fillForm(form, { name, email: uniqueEmail() });

    await form.submitButton.click();

    await expect(page.getByText(successText)).toBeVisible();
    await expect(page.getByText(failureText)).toHaveCount(0);
    await page.waitForURL(`${baseURL}/user`);
    const list = await UserListPageModel.create(page);
    await list.getIdByName(name);
    await expect(list.getNameElementByName(name)).toHaveCount(1);
  });

  test("locks the form while the create is in flight and sends it once", async ({
    page,
    baseURL,
  }) => {
    const name = uniqueName();
    await fillForm(form, { name, email: uniqueEmail() });
    const hold = await holdRequests(page, "POST", usersPath);

    await form.submitButton.click();

    await expect(form.submitButton).toBeDisabled();
    await expect(form.inputs.name).toBeDisabled();
    await expect(form.inputs.email).toBeDisabled();
    await expect(form.typeTrigger).toBeDisabled();
    expect(posts.count).toBe(1);

    hold.release();

    await expect(page.getByText(successText)).toBeVisible();
    await page.waitForURL(`${baseURL}/user`);
    expect(posts.count).toBe(1);
    const list = await UserListPageModel.create(page);
    await list.getIdByName(name);
    await expect(list.getNameElementByName(name)).toHaveCount(1);
  });

  test("refuses a second user with the same address with a server error (B)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const email = uniqueEmail();
    const first = uniqueName();
    await fillForm(form, { name: first, email });
    const firstCreated = waitForCreate(page);
    await form.submitButton.click();
    expect((await firstCreated).status()).toBe(201);
    await page.waitForURL(`${baseURL}/user`);

    const list = await UserListPageModel.create(page);
    await list.createItem();
    form = await UserFormPageModel.create(page);
    await fillForm(form, { name: uniqueName(), email });
    const secondCreated = waitForCreate(page);
    await form.submitButton.click();

    const status = (await secondCreated).status();
    expect(status).toBeGreaterThanOrEqual(400);
    await expect(page.getByText(failureText)).toBeVisible();
    await expect(page).toHaveURL(`${baseURL}/user/create`);
    expect(await findStoredUsers(request, apiURL, email)).toHaveLength(1);
    // the backend's own comment says the 500 is a defect
    await expectKnownDefect(
      Promise.resolve().then(() => expect(status).toBeLessThan(500)),
    );
  });
});

test.describe("/user/create from a direct visit", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("leaves the app for the page before it after a successful create (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const form = await openCreateForm(page, baseURL!);
    const email = uniqueEmail();
    await fillForm(form, { name: uniqueName(), email });

    const created = waitForCreate(page);
    await form.submitButton.click();

    expect((await created).status()).toBe(201);
    // there is no list page behind the form, so going back leaves the app
    await page.waitForURL("about:blank");
    expect(await findStoredUsers(request, apiURL, email)).toHaveLength(1);
  });

  test("goes back to the page which was open before the form", async ({
    page,
    baseURL,
  }) => {
    await page.goto(`${baseURL}/user`);
    await UserListPageModel.create(page);
    const form = await openCreateForm(page, baseURL!);
    await fillForm(form, { name: uniqueName(), email: uniqueEmail() });

    await form.submitButton.click();

    await page.waitForURL(`${baseURL}/user`);
    await UserListPageModel.create(page);
  });
});
