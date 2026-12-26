import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { UserListPageModel } from "../users/user-list-page-model";
import { UserFormPageModel } from "../users/user-form-page-model";
import {
  chooseFrench,
  classNameTooLongFr,
  emailInvalidFr,
  emailRequiredFr,
  errorsIn,
  expectKnownDefect,
  nameRequired,
  nameRequiredFr,
  nameTooLongFr,
  openClassForm,
  openUserForm,
  teacherRequiredFr,
  uniqueEmail,
  uniqueUserName,
} from "./form-validation-messages-helpers";

test.describe("validation messages in French from the start", () => {
  test.use({ locale: "fr-FR" });

  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("writes the required messages of the user form in French with the French labels", async ({
    page,
    baseURL,
  }) => {
    const form = await openUserForm(page, baseURL!);

    await form.submitButton.click();

    await expect(errorsIn(form.form)).toHaveText([
      nameRequiredFr,
      emailRequiredFr,
    ]);
  });

  test("writes the limit and the format messages of the user form in French", async ({
    page,
    baseURL,
  }) => {
    const form = await openUserForm(page, baseURL!);
    await form.inputs.name.fill("a".repeat(101));
    await form.inputs.email.fill("not-an-email");

    await form.submitButton.click();

    await expect(errorsIn(form.form)).toHaveText([
      nameTooLongFr,
      emailInvalidFr,
    ]);
  });

  test("writes the messages of the class form in French, the teacher with its raw key (known quirk?)", async ({
    page,
    baseURL,
  }) => {
    const form = await openClassForm(page, baseURL!);
    await form.inputs.className.fill("a".repeat(61));

    await form.submitButton.click();

    await expect(errorsIn(form.form)).toHaveText([
      classNameTooLongFr,
      teacherRequiredFr,
    ]);
  });
});

test.describe("validation messages when the language is switched", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("keeps the message that is on the screen in the old language until the next submit (known quirk?)", async ({
    page,
    baseURL,
  }) => {
    const form = await openUserForm(page, baseURL!);
    await form.submitButton.click();
    await expect(errorsIn(form.form).first()).toHaveText(nameRequired);

    await chooseFrench(page);

    await expect(errorsIn(form.form).first()).toHaveText(nameRequired);
    await expect(errorsIn(form.form)).toHaveCount(2);
  });

  test("writes the messages in French on a form which is opened after the switch", async ({
    page,
    baseURL,
  }) => {
    await page.goto(`${baseURL}/user`);
    const list = await UserListPageModel.create(page);
    await chooseFrench(page);
    await list.createItem();
    const form = await UserFormPageModel.create(page);

    await form.submitButton.click();

    await expect(errorsIn(form.form)).toHaveText([
      nameRequiredFr,
      emailRequiredFr,
    ]);
  });

  test("shows the French text on the first submit after a reload", async ({
    page,
    baseURL,
  }) => {
    await openUserForm(page, baseURL!);
    await chooseFrench(page);
    await page.reload();
    const form = await UserFormPageModel.create(page);
    await expect(page.getByRole("button", { name: "Français" })).toBeVisible();

    await form.submitButton.click();

    await expect(errorsIn(form.form)).toHaveText([
      nameRequiredFr,
      emailRequiredFr,
    ]);
  });

  test("shows the French sentence of the previous language when switching back to English (B6)", async ({
    page,
    baseURL,
  }) => {
    await openUserForm(page, baseURL!);
    await chooseFrench(page);
    await page.reload();
    const form = await UserFormPageModel.create(page);
    await page.getByRole("button", { name: "Français" }).click();
    await page.getByRole("menuitem", { name: "English" }).click();
    await expect(page.getByRole("button", { name: "English" })).toBeVisible();

    await form.submitButton.click();

    await expect(errorsIn(form.form)).toHaveCount(2);
    await expect(errorsIn(form.form).first()).toContainText("Name");
    await expectKnownDefect(
      expect(errorsIn(form.form).first()).toHaveText(nameRequired, {
        timeout: 1000,
      }),
    );
  });

  test("keeps French on the messages of a form that was typed in after the switch", async ({
    page,
    baseURL,
  }) => {
    await page.goto(`${baseURL}/user`);
    const list = await UserListPageModel.create(page);
    await chooseFrench(page);
    await list.createItem();
    const form = await UserFormPageModel.create(page);
    await form.submitButton.click();
    await expect(errorsIn(form.form)).toHaveCount(2);

    await form.inputs.name.fill(uniqueUserName());
    await form.inputs.email.fill("not-an-email");
    await form.submitButton.click();

    await expect(errorsIn(form.form)).toHaveText([emailInvalidFr]);
    await form.inputs.email.fill(uniqueEmail());
    await expect(errorsIn(form.form)).toHaveCount(0);
  });
});
