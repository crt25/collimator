import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { chooseFrench } from "../task/solve-load-helpers";
import { UserFormPageModel } from "./user-form-page-model";
import {
  errorTexts,
  emailRequired,
  nameRequired,
  openCreateForm,
  roleText,
} from "./user-create-helpers";

const hint = "No changes to save";

test.describe("/user/create page", () => {
  let form: UserFormPageModel;

  test.beforeEach(async ({ context, page, baseURL }) => {
    await useAdminUser(context);
    form = await openCreateForm(page, baseURL!);
  });

  test("shows the title, the empty fields and the disabled identifier", async ({
    page,
  }) => {
    await expect(
      page.getByText("Create User", { exact: true }).first(),
    ).toBeVisible();
    await expect(page).toHaveTitle(/Create User/);
    await expect(form.inputs.name).toHaveValue("");
    await expect(form.inputs.name).toBeEnabled();
    await expect(form.inputs.email).toHaveValue("");
    await expect(form.inputs.email).toBeEnabled();
    await expect(form.inputs.oidcSub).toHaveValue("");
    await expect(form.inputs.oidcSub).toBeDisabled();
    for (const label of [
      "Name",
      "Email address",
      "Role",
      "OpenID Connect Identifier",
    ]) {
      await expect(form.form.getByText(label, { exact: true })).toBeVisible();
    }
    await expect(form.submitButton).toHaveValue("Create User");
  });

  test("defaults the role to Teacher and offers Teacher and Admin only", async ({
    page,
  }) => {
    await expect(form.inputs.type).toHaveValue("TEACHER");
    await expect(roleText(form)).toHaveText("Teacher");

    await form.typeTrigger.click();

    await expect(page.getByTestId("select-option-TEACHER")).toHaveText(
      "Teacher",
    );
    await expect(page.getByTestId("select-option-ADMIN")).toHaveText("Admin");
    await expect(page.locator('[data-testid^="select-option-"]')).toHaveCount(
      2,
    );
  });

  test("changes the shown role with the choice", async () => {
    await form.setUserType("ADMIN");

    await expect(roleText(form)).toHaveText("Admin");
    await expect(form.inputs.type).toHaveValue("ADMIN");

    await form.setUserType("TEACHER");

    await expect(roleText(form)).toHaveText("Teacher");
    await expect(form.inputs.type).toHaveValue("TEACHER");
  });

  test("shows no Edited badge and keeps Submit enabled while editing", async () => {
    await expect(form.submitButton).toBeEnabled();
    await expect(form.form.getByText("Edited")).toHaveCount(0);

    await form.inputs.name.fill("someone");
    await form.setUserType("ADMIN");

    await expect(form.submitButton).toBeEnabled();
    await expect(form.form.getByText("Edited")).toHaveCount(0);
  });

  test("shows the no changes hint on an enabled Submit until a field is edited (known quirk?)", async () => {
    await expect(form.submitButton).toBeEnabled();
    await expect(form.submitButton).toHaveAttribute("title", hint);

    await form.inputs.name.fill("someone");

    await expect(form.submitButton).not.toHaveAttribute("title", hint);
  });

  test("follows the language chosen in the header", async ({ page }) => {
    await chooseFrench(page);

    await expect(
      page.getByText("Créer un Utilisateur", { exact: true }).first(),
    ).toBeVisible();
    await expect(form.submitButton).toHaveValue("Créer un Utilisateur");
    for (const label of [
      "Nom",
      "Adresse e-mail",
      "Rôle",
      "Identifiant OpenId Connect",
    ]) {
      await expect(form.form.getByText(label, { exact: true })).toBeVisible();
    }
    await expect(roleText(form)).toHaveText("Enseignant");
  });

  test("shows no role error after a submit, as the role always has a value", async ({
    page,
  }) => {
    await form.submitButton.click();

    await expect(errorTexts(page)).toHaveCount(2);
    await expect(form.inputs.type).toHaveValue("TEACHER");
    await expect(errorTexts(page)).toHaveText([nameRequired, emailRequired]);
  });
});
