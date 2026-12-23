import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { UserFormPageModel } from "./user-form-page-model";
import {
  adminId,
  anyBadge,
  browserTitle,
  chooseFrench,
  countRequests,
  createStoredAccount,
  emailBadge,
  emailInvalid,
  emailOfLength,
  emailRequired,
  emailTooLong,
  errorTexts,
  expectKnownDefect,
  expectNotShown,
  failureText,
  isDocumentKept,
  markDocument,
  nameBadge,
  nameRequired,
  nameTooLong,
  openDetail,
  pristineHint,
  readUser,
  roleBadge,
  saveUser,
  successText,
  toasts,
  uniqueEmail,
  uniqueName,
  userHeading,
  userPath,
} from "./user-update-helpers";
import type { StoredAccount } from "./user-update-helpers";

test.describe("saving /user/{id}/detail", () => {
  let teacher: StoredAccount;
  let form: UserFormPageModel;

  test.beforeEach(async ({ context, page, baseURL, request, apiURL }) => {
    await useAdminUser(context);
    teacher = await createStoredAccount(request, apiURL, { type: "TEACHER" });
    form = await openDetail(page, baseURL!, teacher.id);
  });

  test("stores a new name, tells the user and leaves the other values alone", async ({
    page,
    request,
    apiURL,
  }) => {
    const other = await createStoredAccount(request, apiURL);
    const renamed = uniqueName();
    await form.inputs.name.fill(renamed);

    const response = await saveUser(page, form, teacher.id);

    expect(response.status()).toBe(200);
    await expect(toasts(page, successText)).toBeVisible();
    expect(await readUser(request, apiURL, teacher.id)).toMatchObject({
      name: renamed,
      email: teacher.email,
      type: "TEACHER",
    });
    // a second user is not touched by the save
    expect((await readUser(request, apiURL, other.id)).name).toBe(other.name);
  });

  test("stays on the page and shows the new name in the heading and the title without a reload", async ({
    page,
    baseURL,
  }) => {
    const renamed = uniqueName();
    await form.inputs.name.fill(renamed);
    await markDocument(page);

    await saveUser(page, form, teacher.id);

    await expect(userHeading(page, renamed)).toHaveCount(1);
    await expect(page).toHaveTitle(browserTitle(renamed));
    await expect(page).toHaveURL(`${baseURL}/user/${teacher.id}/detail`);
    expect(await isDocumentKept(page)).toBe(true);
  });

  test("shows a clean form after the save", async ({ page }) => {
    const renamed = uniqueName();
    await form.inputs.name.fill(renamed);
    await form.setUserType("ADMIN");
    await expect(anyBadge(form)).toHaveCount(2);

    await saveUser(page, form, teacher.id);

    await expect(toasts(page, successText)).toBeVisible();
    await expect(anyBadge(form)).toHaveCount(0);
    await expect(form.submitButton).toBeDisabled();
    await expect(form.submitButton).toHaveAttribute("title", pristineHint);
    await expect(form.inputs.name).toHaveValue(renamed);
    await expect(form.inputs.type).toHaveValue("ADMIN");
  });

  test("shows the stored name after a reload", async ({
    page,
    request,
    apiURL,
  }) => {
    const renamed = uniqueName();
    await form.inputs.name.fill(renamed);
    await saveUser(page, form, teacher.id);
    await expect(toasts(page, successText)).toBeVisible();

    await page.reload();
    form = await UserFormPageModel.create(page);

    await expect(form.inputs.name).toHaveValue(renamed);
    await expect(userHeading(page, renamed)).toHaveCount(1);
    expect((await readUser(request, apiURL, teacher.id)).name).toBe(renamed);
  });

  test("stores a new email", async ({ page, request, apiURL }) => {
    const email = uniqueEmail();
    await form.inputs.email.fill(email);

    const response = await saveUser(page, form, teacher.id);

    expect(response.status()).toBe(200);
    await expect(toasts(page, successText)).toBeVisible();
    await expect(emailBadge(form)).toHaveCount(0);
    expect(await readUser(request, apiURL, teacher.id)).toMatchObject({
      email,
      name: teacher.name,
    });

    await page.reload();
    form = await UserFormPageModel.create(page);
    await expect(form.inputs.email).toHaveValue(email);
  });

  test("promotes a teacher to admin", async ({ page, request, apiURL }) => {
    await form.setUserType("ADMIN");
    await expect(form.inputs.type).toHaveValue("ADMIN");

    const response = await saveUser(page, form, teacher.id);

    expect(response.status()).toBe(200);
    expect(response.request().postDataJSON()).toMatchObject({ type: "ADMIN" });
    await expect(toasts(page, successText)).toBeVisible();
    expect((await readUser(request, apiURL, teacher.id)).type).toBe("ADMIN");

    await page.reload();
    form = await UserFormPageModel.create(page);
    await expect(form.typeTrigger).toHaveText("Admin");
    await expect(form.inputs.type).toHaveValue("ADMIN");
  });

  test("demotes an admin to teacher", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const admin = await createStoredAccount(request, apiURL, {
      type: "ADMIN",
    });
    form = await openDetail(page, baseURL!, admin.id);
    await form.setUserType("TEACHER");
    await expect(form.inputs.type).toHaveValue("TEACHER");

    const response = await saveUser(page, form, admin.id);

    expect(response.status()).toBe(200);
    expect(response.request().postDataJSON()).toMatchObject({
      type: "TEACHER",
    });
    await expect(toasts(page, successText)).toBeVisible();
    expect((await readUser(request, apiURL, admin.id)).type).toBe("TEACHER");

    await page.reload();
    form = await UserFormPageModel.create(page);
    await expect(form.typeTrigger).toHaveText("Teacher");
  });

  test("sends the name, the email, the role and the provider, and no identifier", async ({
    page,
  }) => {
    const renamed = uniqueName();
    await form.inputs.name.fill(renamed);

    const response = await saveUser(page, form, teacher.id);

    expect(response.request().postDataJSON()).toEqual({
      name: renamed,
      email: teacher.email,
      authenticationProvider: "MICROSOFT",
      type: "TEACHER",
    });
  });

  test("stores a changed name, email and role together", async ({
    page,
    request,
    apiURL,
  }) => {
    const renamed = uniqueName();
    const email = uniqueEmail();
    await form.inputs.name.fill(renamed);
    await form.inputs.email.fill(email);
    await form.setUserType("ADMIN");
    await expect(nameBadge(form)).toHaveCount(1);
    await expect(emailBadge(form)).toHaveCount(1);
    await expect(roleBadge(form)).toHaveCount(1);

    const response = await saveUser(page, form, teacher.id);

    expect(response.request().postDataJSON()).toEqual({
      name: renamed,
      email,
      authenticationProvider: "MICROSOFT",
      type: "ADMIN",
    });
    await expect(toasts(page, successText)).toBeVisible();
    expect(await readUser(request, apiURL, teacher.id)).toMatchObject({
      name: renamed,
      email,
      type: "ADMIN",
    });
  });

  test("keeps the stored identifier of the signed-in admin when he is saved", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    form = await openDetail(page, baseURL!, adminId);
    await expect(form.inputs.oidcSub).toHaveValue("1234");
    const email = uniqueEmail();
    await form.inputs.email.fill(email);

    const response = await saveUser(page, form, adminId);

    expect(response.status()).toBe(200);
    const stored = await readUser(request, apiURL, adminId);
    expect(stored.email).toBe(email);
    expect(stored.oidcSub).toBe("1234");
    await expect(form.inputs.oidcSub).toHaveValue("1234");
  });

  test("saves a name of 100 characters and refuses one of 101", async ({
    page,
    request,
    apiURL,
  }) => {
    const patches = countRequests(page, "PATCH", userPath(teacher.id));
    await form.inputs.name.fill("a".repeat(101));

    await form.submitButton.click();

    await expect(errorTexts(page)).toHaveText([nameTooLong]);
    expect(patches.count).toBe(0);
    expect((await readUser(request, apiURL, teacher.id)).name).toBe(
      teacher.name,
    );

    const hundred = "b".repeat(100);
    await form.inputs.name.fill(hundred);
    const response = await saveUser(page, form, teacher.id);

    expect(response.status()).toBe(200);
    await expect(toasts(page, successText)).toBeVisible();
    await expect(errorTexts(page)).toHaveCount(0);
    expect((await readUser(request, apiURL, teacher.id)).name).toBe(hundred);
  });

  test("refuses an empty name without a request, and saves once a name is typed", async ({
    page,
    request,
    apiURL,
  }) => {
    const patches = countRequests(page, "PATCH", userPath(teacher.id));
    await form.inputs.name.fill("");
    await expect(form.submitButton).toBeEnabled();

    await form.submitButton.click();

    await expect(errorTexts(page)).toHaveText([nameRequired]);
    await expectNotShown(toasts(page, successText));
    expect(patches.count).toBe(0);
    expect((await readUser(request, apiURL, teacher.id)).name).toBe(
      teacher.name,
    );

    const renamed = uniqueName();
    await form.inputs.name.fill(renamed);
    await expect(errorTexts(page)).toHaveCount(0);
    const response = await saveUser(page, form, teacher.id);

    expect(response.status()).toBe(200);
    await expect(toasts(page, successText)).toBeVisible();
    expect((await readUser(request, apiURL, teacher.id)).name).toBe(renamed);
  });

  test("refuses an empty email without a request", async ({
    page,
    request,
    apiURL,
  }) => {
    const patches = countRequests(page, "PATCH", userPath(teacher.id));
    await form.inputs.email.fill("");

    await form.submitButton.click();

    await expect(errorTexts(page)).toHaveText([emailRequired]);
    expect(patches.count).toBe(0);
    expect((await readUser(request, apiURL, teacher.id)).email).toBe(
      teacher.email,
    );
  });

  for (const email of ["not-an-email", " a@example.com"]) {
    test(`refuses the address "${email}" without a request`, async ({
      page,
    }) => {
      const patches = countRequests(page, "PATCH", userPath(teacher.id));
      await form.inputs.email.fill(email);

      await form.submitButton.click();

      await expect(errorTexts(page)).toHaveText([emailInvalid]);
      expect(patches.count).toBe(0);
    });
  }

  test("refuses an address of 256 characters and saves one of 254", async ({
    page,
    request,
    apiURL,
  }) => {
    const patches = countRequests(page, "PATCH", userPath(teacher.id));
    await form.inputs.email.fill(emailOfLength(256));

    await form.submitButton.click();

    await expect(errorTexts(page)).toHaveText([emailTooLong]);
    expect(patches.count).toBe(0);

    const long = emailOfLength(254);
    await form.inputs.email.fill(long);
    const response = await saveUser(page, form, teacher.id);

    expect(response.status()).toBe(200);
    await expect(toasts(page, successText)).toBeVisible();
    expect((await readUser(request, apiURL, teacher.id)).email).toBe(long);
  });

  test("sends an address of 255 characters which the server then refuses (known quirk?)", async ({
    page,
    request,
    apiURL,
  }) => {
    await form.inputs.email.fill(emailOfLength(255));

    const response = await saveUser(page, form, teacher.id);

    // the form and the data transfer object allow 255 characters, the check of
    // the address on the server allows 254 at most
    expect(response.status()).toBe(400);
    await expect(toasts(page, failureText)).toBeVisible();
    await expectNotShown(toasts(page, successText));
    expect((await readUser(request, apiURL, teacher.id)).email).toBe(
      teacher.email,
    );
  });

  test("accepts a name of only spaces and stores it (known quirk?)", async ({
    page,
    request,
    apiURL,
  }) => {
    await form.inputs.name.fill("   ");

    const response = await saveUser(page, form, teacher.id);

    // no written rule says that a blank name is wrong, the form lets it pass
    expect(response.status()).toBe(200);
    await expect(toasts(page, successText)).toBeVisible();
    expect((await readUser(request, apiURL, teacher.id)).name).toBe("   ");
  });
});

test.describe("saving /user/{id}/detail in French", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("shows the validation messages in the language of the header", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const user = await createStoredAccount(request, apiURL);
    const form = await openDetail(page, baseURL!, user.id);
    await chooseFrench(page);
    await form.inputs.name.fill("");

    await form.submitButton.click();

    await expect(errorTexts(page)).toHaveCount(1);
    // the label is French
    await expect(errorTexts(page).first()).toContainText("Nom");
    // known defect: the sentence is still in the language chosen before
    await expectKnownDefect(
      expect(errorTexts(page).first()).toHaveText("Nom est un champ requis", {
        timeout: 1000,
      }),
    );
  });

  test("shows the success toast in French", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const user = await createStoredAccount(request, apiURL);
    const form = await openDetail(page, baseURL!, user.id);
    await chooseFrench(page);
    await form.inputs.name.fill(uniqueName());

    await form.submitButton.click();

    await expect(
      toasts(page, "Modifications enregistrées avec succès"),
    ).toBeVisible();
  });
});
