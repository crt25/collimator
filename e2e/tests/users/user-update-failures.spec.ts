import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { UserFormPageModel } from "./user-form-page-model";
import {
  anyBadge,
  answerWith,
  breadcrumb,
  connectivityText,
  countRequests,
  createStoredAccount,
  deleteStoredAccount,
  errorTexts,
  expectKnownDefect,
  expectNotShown,
  failRequests,
  failureText,
  genericLoadText,
  holdAnswer,
  holdRequests,
  jsonAnswer,
  nameBadge,
  nameRequired,
  openDetail,
  pristineHint,
  pushRoute,
  readUser,
  saveUser,
  spinner,
  successText,
  toasts,
  uniqueEmail,
  uniqueName,
  userHeading,
  userPath,
} from "./user-update-helpers";
import type { StoredAccount } from "./user-update-helpers";

test.describe("saving /user/{id}/detail when the save fails", () => {
  let teacher: StoredAccount;
  let form: UserFormPageModel;
  let patches: { count: number };

  test.beforeEach(async ({ context, page, baseURL, request, apiURL }) => {
    await useAdminUser(context);
    teacher = await createStoredAccount(request, apiURL, { type: "TEACHER" });
    form = await openDetail(page, baseURL!, teacher.id);
    patches = countRequests(page, "PATCH", userPath(teacher.id));
  });

  test("shows the failure toast, keeps the edits and stores nothing after a server error", async ({
    page,
    request,
    apiURL,
  }) => {
    const renamed = uniqueName();
    await failRequests(page, "PATCH", userPath(teacher.id), { status: 500 });
    await form.inputs.name.fill(renamed);

    await form.submitButton.click();

    await expect(toasts(page, failureText)).toBeVisible();
    await expectNotShown(toasts(page, successText));
    expect(patches.count).toBe(1);
    await expect(form.inputs.name).toHaveValue(renamed);
    await expect(nameBadge(form)).toHaveCount(1);
    await expect(form.submitButton).toBeEnabled();
    await expect(userHeading(page, teacher.name!)).toHaveCount(1);
    expect(await readUser(request, apiURL, teacher.id)).toMatchObject({
      name: teacher.name,
    });
  });

  test("shows the same failure toast when the network drops", async ({
    page,
    request,
    apiURL,
  }) => {
    const renamed = uniqueName();
    await failRequests(page, "PATCH", userPath(teacher.id), "abort");
    await form.inputs.name.fill(renamed);

    await form.submitButton.click();

    await expect(toasts(page, failureText)).toBeVisible();
    await expectNotShown(toasts(page, successText));
    await expect(form.inputs.name).toHaveValue(renamed);
    await expect(form.submitButton).toBeEnabled();
    expect((await readUser(request, apiURL, teacher.id)).name).toBe(
      teacher.name,
    );
  });

  test("shows the same failure toast when the server refuses the change (403)", async ({
    page,
    request,
    apiURL,
  }) => {
    await failRequests(page, "PATCH", userPath(teacher.id), { status: 403 });
    await form.setUserType("ADMIN");

    await form.submitButton.click();

    await expect(toasts(page, failureText)).toBeVisible();
    await expectNotShown(toasts(page, successText));
    await expect(form.inputs.type).toHaveValue("ADMIN");
    await expect(anyBadge(form)).toHaveCount(1);
    expect((await readUser(request, apiURL, teacher.id)).type).toBe("TEACHER");
  });

  test("saves with the same form after a failed save", async ({
    page,
    request,
    apiURL,
  }) => {
    const renamed = uniqueName();
    await failRequests(page, "PATCH", userPath(teacher.id), { status: 500 }, 1);
    await form.inputs.name.fill(renamed);
    await form.submitButton.click();
    await expect(toasts(page, failureText)).toBeVisible();
    await expect(form.submitButton).toBeEnabled();

    const response = await saveUser(page, form, teacher.id);

    expect(response.status()).toBe(200);
    expect(response.request().postDataJSON()).toMatchObject({ name: renamed });
    await expect(toasts(page, successText)).toBeVisible();
    expect(patches.count).toBe(2);
    expect((await readUser(request, apiURL, teacher.id)).name).toBe(renamed);
    await expect(userHeading(page, renamed)).toHaveCount(1);
    await expect(form.submitButton).toBeDisabled();
    await expect(form.submitButton).toHaveAttribute("title", pristineHint);
  });

  test("refuses the address of another user with a server error, reports it and keeps the edits (B)", async ({
    page,
    request,
    apiURL,
  }) => {
    const other = await createStoredAccount(request, apiURL);
    await form.inputs.email.fill(other.email);

    const response = await saveUser(page, form, teacher.id);

    expect(response.status()).toBeGreaterThanOrEqual(400);
    await expect(toasts(page, failureText)).toBeVisible();
    await expectNotShown(toasts(page, successText));
    await expect(form.inputs.email).toHaveValue(other.email);
    await expect(form.submitButton).toBeEnabled();
    expect((await readUser(request, apiURL, teacher.id)).email).toBe(
      teacher.email,
    );
    expect((await readUser(request, apiURL, other.id)).email).toBe(other.email);
    // the address is checked by the database, which ends in a server error
    // (the same cause as the creation of a user with an address in use)
    await expectKnownDefect(
      Promise.resolve().then(() => expect(response.status()).toBeLessThan(500)),
    );
  });

  test("disables the inputs and Save while the request runs and sends it once", async ({
    page,
    request,
    apiURL,
  }) => {
    const held = await holdRequests(page, "PATCH", userPath(teacher.id));
    const renamed = uniqueName();
    await form.inputs.name.fill(renamed);

    await form.submitButton.click();

    await expect(form.submitButton).toBeDisabled();
    await expect(form.inputs.name).toBeDisabled();
    await expect(form.inputs.email).toBeDisabled();
    await expect(form.typeTrigger).toBeDisabled();
    await expect.poll(() => patches.count).toBe(1);
    expect((await readUser(request, apiURL, teacher.id)).name).toBe(
      teacher.name,
    );

    held.release();

    await expect(toasts(page, successText)).toBeVisible();
    await expect(form.inputs.name).toBeEnabled();
    await expect(form.inputs.email).toBeEnabled();
    await expect(form.typeTrigger).toBeEnabled();
    await expect(form.submitButton).toBeDisabled();
    expect(patches.count).toBe(1);
    expect((await readUser(request, apiURL, teacher.id)).name).toBe(renamed);
  });

  test("does not ask when the page is left with unsaved edits (known quirk?)", async ({
    page,
    baseURL,
  }) => {
    await form.inputs.name.fill(uniqueName());
    await expect(nameBadge(form)).toHaveCount(1);

    await breadcrumb(page).getByRole("link", { name: "Users" }).click();

    // no written rule asks for a question here, the task forms do ask
    await expect(page).toHaveURL(`${baseURL}/user`);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
  });
});

test.describe("loading /user/{id}/detail", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("shows a spinner and no form while the user loads", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const user = await createStoredAccount(request, apiURL);
    const held = await holdAnswer(page, "GET", userPath(user.id));

    await page.goto(`${baseURL}/user/${user.id}/detail`);

    await expect(spinner(page)).toBeVisible();
    await expect(page.getByTestId("user-form")).toHaveCount(0);
    await expect(page).toHaveTitle(/^\S+ - User -\s*$/);
    expect(held.seen()).toBe(1);

    held.release();

    await expect(page.getByTestId("user-form")).toHaveCount(1);
    await expect(spinner(page)).toHaveCount(0);
    await expect(page).toHaveTitle(new RegExp(` - User - ${user.name}$`));
  });

  test("shows the generic error and no form for a user that does not exist", async ({
    page,
    baseURL,
  }) => {
    await page.goto(`${baseURL}/user/99999999/detail`);

    await expect(page.getByText(genericLoadText)).toBeVisible();
    await expectNotShown(page.getByTestId("user-form"));
  });

  test("shows the generic error and no form for a user who was deleted", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const user = await createStoredAccount(request, apiURL);
    await deleteStoredAccount(request, apiURL, user.id);

    await page.goto(`${baseURL}/user/${user.id}/detail`);

    await expect(page.getByText(genericLoadText)).toBeVisible();
    await expectNotShown(page.getByTestId("user-form"));
  });

  test("shows the network error and no form when the server cannot be reached", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const user = await createStoredAccount(request, apiURL);
    await answerWith(page, "GET", userPath(user.id), "abort");

    await page.goto(`${baseURL}/user/${user.id}/detail`);

    await expect(page.getByText(connectivityText)).toBeVisible();
    await expectNotShown(page.getByText(genericLoadText));
    await expectNotShown(page.getByTestId("user-form"));
  });

  test("shows the generic error when the server answers with an error", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const user = await createStoredAccount(request, apiURL);
    await answerWith(page, "GET", userPath(user.id), jsonAnswer(500));

    await page.goto(`${baseURL}/user/${user.id}/detail`);

    await expect(page.getByText(genericLoadText)).toBeVisible();
    await expectNotShown(page.getByText(connectivityText));
    await expectNotShown(page.getByTestId("user-form"));
  });

  test("keeps the spinner for an id that is not a number, with no request, no error and no form (known quirk?)", async ({
    page,
    baseURL,
  }) => {
    await page.goto(`${baseURL}/user`);
    await expect(page.getByTestId("user-list")).toBeVisible();
    const reads: string[] = [];
    page.on("request", (request) => {
      if (new URL(request.url()).pathname.startsWith("/api/v0/users/")) {
        reads.push(request.url());
      }
    });

    await pushRoute(page, "/user/abc/detail");

    await expect(page).toHaveURL(`${baseURL}/user/abc/detail`);
    await expect(spinner(page)).toBeVisible();
    await page.waitForLoadState("networkidle");
    await expect(spinner(page)).toBeVisible();
    await expect(page).toHaveTitle(/^\S+ - User -\s*$/);
    await expectNotShown(page.getByText(genericLoadText));
    await expectNotShown(page.getByText(connectivityText));
    await expectNotShown(page.getByTestId("user-form"));
    expect(reads).toEqual([]);
  });

  test("opens the user whose number starts an id with trailing characters (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const user = await createStoredAccount(request, apiURL);
    await page.goto(`${baseURL}/user`);
    await expect(page.getByTestId("user-list")).toBeVisible();

    await pushRoute(page, `/user/${user.id}abc/detail`);

    const form = await UserFormPageModel.create(page);
    await expect(form.inputs.name).toHaveValue(user.name!);
    await expect(form.inputs.email).toHaveValue(user.email);
  });

  test("shows the identifier as the heading and an empty name for a user without a name", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const user = await createStoredAccount(request, apiURL);
    const nameless = JSON.stringify({
      ...user,
      name: null,
      oidcSub: "sub-nameless",
    });
    await answerWith(page, "GET", userPath(user.id), {
      status: 200,
      contentType: "application/json",
      body: nameless,
    });

    const form = await openDetail(page, baseURL!, user.id);

    await expect(userHeading(page, "sub-nameless")).toHaveCount(1);
    await expect(form.inputs.name).toHaveValue("");
    await expect(form.inputs.oidcSub).toHaveValue("sub-nameless");
    await expect(page).toHaveTitle(/^\S+ - User -\s*$/);

    // saving without a name asks for one
    const patches = countRequests(page, "PATCH", userPath(user.id));
    await form.inputs.email.fill(uniqueEmail());
    await form.submitButton.click();

    await expect(errorTexts(page)).toHaveText([nameRequired]);
    expect(patches.count).toBe(0);
  });
});
