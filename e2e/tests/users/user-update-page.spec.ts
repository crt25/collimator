import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { UserFormPageModel } from "./user-form-page-model";
import {
  adminId,
  anyBadge,
  breadcrumb,
  browserTitle,
  chooseFrench,
  createStoredAccount,
  emailBadge,
  nameBadge,
  openDetail,
  pristineHint,
  roleBadge,
  tab,
  uniqueEmail,
  userHeading,
} from "./user-update-helpers";
import type { StoredAccount } from "./user-update-helpers";

test.describe("/user/{id}/detail page", () => {
  let teacher: StoredAccount;
  let form: UserFormPageModel;

  test.beforeEach(async ({ context, page, baseURL, request, apiURL }) => {
    await useAdminUser(context);
    teacher = await createStoredAccount(request, apiURL, { type: "TEACHER" });
    form = await openDetail(page, baseURL!, teacher.id);
  });

  test("fills the form with the stored values of a teacher", async () => {
    await expect(form.inputs.name).toHaveValue(teacher.name!);
    await expect(form.inputs.email).toHaveValue(teacher.email);
    await expect(form.inputs.type).toHaveValue("TEACHER");
    await expect(form.typeTrigger).toHaveText("Teacher");
  });

  test("shows the role of an admin as Admin", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const admin = await createStoredAccount(request, apiURL, {
      type: "ADMIN",
    });

    form = await openDetail(page, baseURL!, admin.id);

    await expect(form.inputs.name).toHaveValue(admin.name!);
    await expect(form.inputs.email).toHaveValue(admin.email);
    await expect(form.inputs.type).toHaveValue("ADMIN");
    await expect(form.typeTrigger).toHaveText("Admin");
  });

  test("shows the identifier read-only, empty for a user who never signed in", async () => {
    await expect(form.inputs.oidcSub).toHaveValue("");
    await expect(form.inputs.oidcSub).toBeDisabled();
  });

  test("shows the identifier of the signed-in admin, read-only", async ({
    page,
    baseURL,
  }) => {
    form = await openDetail(page, baseURL!, adminId);

    await expect(form.inputs.oidcSub).toHaveValue("1234");
    await expect(form.inputs.oidcSub).toBeDisabled();
  });

  test("shows the name in the heading and in the browser title", async ({
    page,
  }) => {
    await expect(userHeading(page, teacher.name!)).toHaveCount(1);
    await expect(page).toHaveTitle(browserTitle(teacher.name!));
  });

  test("marks the details tab and leads back to the list by the breadcrumb", async ({
    page,
    baseURL,
  }) => {
    const detailsTab = tab(page, "User Details");
    await expect(detailsTab).toHaveCount(1);
    await expect(detailsTab).toHaveAttribute("aria-selected", "true");
    const users = breadcrumb(page).getByRole("link", { name: "Users" });
    await expect(users).toHaveAttribute("href", "/user");

    await users.click();

    await expect(page).toHaveURL(`${baseURL}/user`);
  });

  test("disables Save with a hint and shows no mark while nothing is changed", async () => {
    await expect(form.submitButton).toBeDisabled();
    await expect(form.submitButton).toHaveAttribute("title", pristineHint);
    await expect(anyBadge(form)).toHaveCount(0);
  });

  test("marks only the name as edited and enables Save when the name is changed", async () => {
    await form.inputs.name.fill(`${teacher.name} changed`);

    await expect(nameBadge(form)).toHaveCount(1);
    await expect(emailBadge(form)).toHaveCount(0);
    await expect(roleBadge(form)).toHaveCount(0);
    await expect(anyBadge(form)).toHaveCount(1);
    await expect(form.submitButton).toBeEnabled();
    await expect(form.submitButton).not.toHaveAttribute("title", /./);
  });

  test("marks only the email as edited when the email is changed", async () => {
    await form.inputs.email.fill(uniqueEmail());

    await expect(emailBadge(form)).toHaveCount(1);
    await expect(nameBadge(form)).toHaveCount(0);
    await expect(roleBadge(form)).toHaveCount(0);
    await expect(anyBadge(form)).toHaveCount(1);
    await expect(form.submitButton).toBeEnabled();
  });

  test("marks only the role as edited when the role is changed", async () => {
    await form.setUserType("ADMIN");
    await expect(form.inputs.type).toHaveValue("ADMIN");

    await expect(roleBadge(form)).toHaveCount(1);
    await expect(nameBadge(form)).toHaveCount(0);
    await expect(emailBadge(form)).toHaveCount(0);
    await expect(anyBadge(form)).toHaveCount(1);
    await expect(form.submitButton).toBeEnabled();
  });

  test("takes the mark away and disables Save when the name is put back", async () => {
    await form.inputs.name.fill(`${teacher.name} changed`);
    await expect(nameBadge(form)).toHaveCount(1);

    await form.inputs.name.fill(teacher.name!);

    await expect(anyBadge(form)).toHaveCount(0);
    await expect(form.submitButton).toBeDisabled();
    await expect(form.submitButton).toHaveAttribute("title", pristineHint);
  });

  test("takes the mark away when the role is put back", async () => {
    await form.setUserType("ADMIN");
    await expect(roleBadge(form)).toHaveCount(1);

    await form.setUserType("TEACHER");

    await expect(form.inputs.type).toHaveValue("TEACHER");
    await expect(anyBadge(form)).toHaveCount(0);
    await expect(form.submitButton).toBeDisabled();
  });

  test("offers exactly the roles Admin and Teacher", async ({ page }) => {
    await form.typeTrigger.click();

    const options = page.locator('[data-testid^="select-option-"]');
    await expect(options).toHaveCount(2);
    await expect(page.getByTestId("select-option-ADMIN")).toHaveText("Admin");
    await expect(page.getByTestId("select-option-TEACHER")).toHaveText(
      "Teacher",
    );
    await expect(page.getByTestId("select-option-TEACHER")).toHaveAttribute(
      "data-state",
      "checked",
    );
  });

  test("shows the form in the language of the header", async ({ page }) => {
    await chooseFrench(page);

    await expect(form.submitButton).toHaveValue("Sauvegarder l'utilisateur");
    for (const label of [
      "Nom",
      "Adresse e-mail",
      "Rôle",
      "Identifiant OpenId Connect",
    ]) {
      await expect(form.form.getByText(label, { exact: true })).toBeVisible();
    }
    await expect(form.typeTrigger).toHaveText("Enseignant");
    await expect(form.submitButton).toHaveAttribute(
      "title",
      "Aucune modification n'a été apportée au formulaire.",
    );
    await expect(tab(page, "Détails de l'utilisateur")).toHaveCount(1);
    await expect(page).toHaveTitle(
      new RegExp(`^\\S+ - Utilisateur - ${teacher.name}$`),
    );
  });
});
