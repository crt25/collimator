import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { ADMIN_USER_NAME } from "../../setup/seeding/user";
import { ClassFormPageModel } from "./class-form-page-model";
import {
  adminId,
  answerWith,
  chooseFrench,
  createUser,
  errorTexts,
  genericLoadText,
  hideUserName,
  holdAnswer,
  jsonAnswer,
  openCreateForm,
  pristineHint,
  spinner,
  teacherText,
  teacherValue,
  uniqueName,
  usersPath,
} from "./class-create-helpers";

test.describe("/class/create page", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("shows the title, the heading and an empty form", async ({
    page,
    baseURL,
  }) => {
    const form = await openCreateForm(page, baseURL!);

    await expect(page).toHaveTitle(/Create Class/);
    await expect(
      page.getByText("Create Class", { exact: true }).first(),
    ).toBeVisible();
    await expect(form.inputs.className).toHaveValue("");
    await expect(form.inputs.className).toBeEnabled();
    await expect(teacherValue(form)).toHaveValue("");
    await expect(teacherText(form)).toBeEnabled();
    await expect(
      form.getForm().getByText("Name", { exact: true }),
    ).toBeVisible();
    await expect(
      form.getForm().getByText("Teacher", { exact: true }),
    ).toBeVisible();
    await expect(form.submitButton).toHaveValue("Create Class");
    await expect(form.submitButton).toBeEnabled();
    await expect(errorTexts(page)).toHaveCount(0);
  });

  test("shows no Edited badge and no disabled Submit while editing", async ({
    page,
    baseURL,
  }) => {
    const form = await openCreateForm(page, baseURL!);

    await form.inputs.className.fill("something");
    await form.setTeacher(String(adminId));

    await expect(teacherValue(form)).toHaveValue(String(adminId));
    await expect(form.getForm().getByText("Edited")).toHaveCount(0);
    await expect(form.submitButton).toBeEnabled();
    await expect(form.submitButton).not.toHaveAttribute("title", /.+/);
  });

  test("shows the no changes hint on an enabled Submit until a field is edited (known quirk?)", async ({
    page,
    baseURL,
  }) => {
    const form = await openCreateForm(page, baseURL!);

    await expect(form.submitButton).toBeEnabled();
    await expect(form.submitButton).toHaveAttribute("title", pristineHint);

    await form.inputs.className.fill("x");

    await expect(form.submitButton).not.toHaveAttribute("title", /.+/);
  });

  test("offers every user as a teacher, by name or else by address", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const named = await createUser(request, apiURL, { name: uniqueName() });
    const nameless = await createUser(request, apiURL, { name: uniqueName() });
    await hideUserName(page, nameless.id);
    const form = await openCreateForm(page, baseURL!);

    await form.inputs.teacherId.click();

    await expect(page.getByTestId(`select-option-${adminId}`)).toHaveText(
      ADMIN_USER_NAME,
    );
    await expect(page.getByTestId(`select-option-${named.id}`)).toHaveText(
      named.name!,
    );
    await expect(page.getByTestId(`select-option-${nameless.id}`)).toHaveText(
      nameless.email,
    );
  });

  test("shows the chosen teacher in the select", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const teacher = await createUser(request, apiURL, { name: uniqueName() });
    const form = await openCreateForm(page, baseURL!);

    await form.setTeacher(String(teacher.id));

    await expect(teacherText(form)).toHaveText(teacher.name!);
    await expect(teacherValue(form)).toHaveValue(String(teacher.id));
    await expect(page).toHaveURL(`${baseURL}/class/create`);
  });

  test("shows an error instead of the form when the users cannot be loaded", async ({
    page,
    baseURL,
  }) => {
    await answerWith(page, "GET", usersPath, jsonAnswer(500));

    await page.goto(`${baseURL}/class/create`);

    await expect(page.getByText(genericLoadText)).toBeVisible();
    await expect(page.getByTestId("class-form")).toHaveCount(0);
  });

  test("shows a spinner instead of the form while the users load", async ({
    page,
    baseURL,
  }) => {
    const hold = await holdAnswer(page, "GET", usersPath);

    await page.goto(`${baseURL}/class/create`);

    await expect(spinner(page)).toBeVisible();
    await expect(page.getByTestId("class-form")).toHaveCount(0);

    hold.release();

    const form = await ClassFormPageModel.create(page);
    await expect(form.getForm()).toBeVisible();
    await expect(spinner(page)).toHaveCount(0);
  });

  test("follows the language chosen in the header", async ({
    page,
    baseURL,
  }) => {
    const form = await openCreateForm(page, baseURL!);

    await chooseFrench(page);

    await expect(
      form.getForm().getByText("Nom", { exact: true }),
    ).toBeVisible();
    await expect(
      form.getForm().getByText("Enseignant", { exact: true }),
    ).toBeVisible();
    await expect(form.submitButton).toHaveValue("Créer une classe");
    await expect(
      page.getByText("Créer une classe", { exact: true }).first(),
    ).toBeVisible();
  });
});
