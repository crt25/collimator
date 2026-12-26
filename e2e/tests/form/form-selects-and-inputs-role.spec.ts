import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  chooseFrench,
  createStoredAccount,
  openClassCreate,
  openList,
  openOptionIds,
  openOptions,
  openUserCreate,
  openUserDetail,
  roleBadge,
  userAnyBadge,
  userNameBadge,
  emailBadge,
  valueText,
  allBadges,
} from "./form-selects-and-inputs-helpers";

test.describe("select of the role of a user", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("shows Teacher at the start of a new user and offers Teacher and Admin by name", async ({
    page,
    baseURL,
  }) => {
    const form = await openUserCreate(page, baseURL!);

    await expect(form.typeTrigger).toHaveText("Teacher");
    await expect(form.inputs.type).toHaveValue("TEACHER");

    await form.typeTrigger.click();

    await expect(openOptions(page)).toHaveCount(2);
    expect(await openOptionIds(page)).toEqual(["TEACHER", "ADMIN"]);
    await expect(page.getByTestId("select-option-TEACHER")).toHaveText(
      "Teacher",
    );
    await expect(page.getByTestId("select-option-ADMIN")).toHaveText("Admin");
  });

  test("shows the chosen option, closes the list and sets the hidden select", async ({
    page,
    baseURL,
  }) => {
    const form = await openUserCreate(page, baseURL!);

    await form.setUserType("ADMIN");

    await expect(form.typeTrigger).toHaveText("Admin");
    await expect(openList(page)).toHaveCount(0);
    await expect(form.inputs.type).toHaveValue("ADMIN");

    await form.setUserType("TEACHER");

    await expect(form.typeTrigger).toHaveText("Teacher");
    await expect(openList(page)).toHaveCount(0);
    await expect(form.inputs.type).toHaveValue("TEACHER");
  });

  test("starts at the stored role of a user and shows no mark", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const admin = await createStoredAccount(request, apiURL, {
      type: "ADMIN",
    });
    const teacher = await createStoredAccount(request, apiURL, {
      type: "TEACHER",
    });

    let form = await openUserDetail(page, baseURL!, admin.id);
    await expect(form.inputs.name).toHaveValue(admin.name!);
    await expect(form.typeTrigger).toHaveText("Admin");
    await expect(roleBadge(form)).toHaveCount(0);
    await expect(form.submitButton).toBeDisabled();

    form = await openUserDetail(page, baseURL!, teacher.id);
    await expect(form.inputs.name).toHaveValue(teacher.name!);
    await expect(form.typeTrigger).toHaveText("Teacher");
    await expect(roleBadge(form)).toHaveCount(0);
    await expect(form.submitButton).toBeDisabled();
  });

  test("marks only the role as edited when another role is chosen", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const teacher = await createStoredAccount(request, apiURL, {
      type: "TEACHER",
    });
    const form = await openUserDetail(page, baseURL!, teacher.id);
    await expect(form.inputs.name).toHaveValue(teacher.name!);

    await form.setUserType("ADMIN");

    await expect(roleBadge(form)).toHaveCount(1);
    await expect(userNameBadge(form)).toHaveCount(0);
    await expect(emailBadge(form)).toHaveCount(0);
    await expect(form.submitButton).toBeEnabled();
  });

  test("takes the mark away when the stored role is chosen again", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const teacher = await createStoredAccount(request, apiURL, {
      type: "TEACHER",
    });
    const form = await openUserDetail(page, baseURL!, teacher.id);
    await expect(form.inputs.name).toHaveValue(teacher.name!);
    await form.setUserType("ADMIN");
    await expect(roleBadge(form)).toHaveCount(1);

    await form.setUserType("TEACHER");

    await expect(form.typeTrigger).toHaveText("Teacher");
    await expect(roleBadge(form)).toHaveCount(0);
    await expect(form.submitButton).toBeDisabled();
  });

  test("shows no mark on the selects of a new user and of a new class, also after a choice", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const form = await openUserCreate(page, baseURL!);
    await form.setUserType("ADMIN");
    await expect(form.typeTrigger).toHaveText("Admin");
    await expect(userAnyBadge(form)).toHaveCount(0);

    const classForm = await openClassCreate(page, baseURL!);
    const other = await createStoredAccount(request, apiURL);
    await page.reload();
    await classForm.getForm().waitFor();
    await classForm.setTeacher(String(other.id));
    await expect(valueText(classForm.getForm())).toHaveText(other.name!);

    await expect(allBadges(classForm.getForm())).toHaveCount(0);
  });

  test("keeps a hidden select with the name of the field and the value of the choice", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const admin = await createStoredAccount(request, apiURL, {
      type: "ADMIN",
    });
    const form = await openUserDetail(page, baseURL!, admin.id);

    await expect(form.inputs.type).toHaveCount(1);
    await expect(form.inputs.type).toHaveAttribute("aria-hidden", "true");
    await expect(form.inputs.type).toHaveAttribute("tabindex", "-1");
    await expect(form.inputs.type).toHaveValue("ADMIN");

    await form.setUserType("TEACHER");

    await expect(form.inputs.type).toHaveValue("TEACHER");
  });

  test("shows the role and its mark in the language of the header", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const teacher = await createStoredAccount(request, apiURL, {
      type: "TEACHER",
    });
    const form = await openUserDetail(page, baseURL!, teacher.id);
    await expect(form.inputs.name).toHaveValue(teacher.name!);
    await chooseFrench(page);

    await expect(page.getByText("Rôle", { exact: true })).toBeVisible();
    await expect(form.typeTrigger).toHaveText("Enseignant");

    await form.typeTrigger.click();
    await expect(openOptions(page)).toHaveCount(2);
    await expect(page.getByTestId("select-option-ADMIN")).toHaveText(
      "Administrateur",
    );
    await page.getByTestId("select-option-ADMIN").click();

    await expect(form.typeTrigger).toHaveText("Administrateur");
    await expect(
      form.form
        .locator('[data-scope="select"][data-part="label"]')
        .getByText("Modifié", { exact: true }),
    ).toHaveCount(1);
    await expect(roleBadge(form)).toHaveCount(0);
  });
});
