import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { TaskFormFieldsPageModel } from "./task-form-fields-page-model";
import { expectKnownDefect, openCreateForm } from "./task-form-fields-helpers";

test.describe("/task/create form fields", () => {
  let form: TaskFormFieldsPageModel;

  test.beforeEach(async ({ context, page, baseURL }) => {
    await useAdminUser(context);
    form = await openCreateForm(page, baseURL!);
  });

  test("starts empty with Scratch, not public and no file", async () => {
    await expect(form.inputs.title).toHaveValue("");
    await expect(form.inputs.description).toHaveValue("");
    await expect(form.inputs.type).toHaveText("Scratch");
    await expect(form.isPublic).toHaveAttribute("data-state", "unchecked");
    await expect(form.editButton).toHaveText(
      "Create task in external application",
    );
    await expect(form.submitButton).toBeDisabled();
    await expect(form.submitButton).toHaveValue("Create Task");
    await expect(form.allBadges).toHaveCount(0);
    await expect(form.error("is a required field")).toHaveCount(0);
  });

  test("offers Scratch and Jupyter as types", async () => {
    await form.inputs.type.click();

    await expect(form.typeOptions).toHaveText(["Scratch", "Jupyter"]);
  });

  test("applies a type change at once while there is no file", async () => {
    await form.setTaskType("JUPYTER");

    await expect(form.inputs.type).toHaveText("Jupyter");
    await expect(form.submitButton).toBeEnabled();
    await expect(form.confirmationModal).toHaveCount(0);
  });

  test("enables submit after an edit and disables it when the edit is undone", async () => {
    await form.inputs.title.fill("x");
    await expect(form.submitButton).toBeEnabled();

    await form.inputs.title.fill("");

    await expect(form.submitButton).toBeDisabled();
  });

  test("shows no edited badge while typing in a new task", async () => {
    await form.inputs.title.fill("a title");
    await form.inputs.description.fill("a description");
    await form.setTaskType("JUPYTER");
    await expect(form.submitButton).toBeEnabled();

    await expect(form.allBadges).toHaveCount(0);
  });

  test("asks before making the task public and applies nothing meanwhile", async () => {
    await expect(form.isPublic).toHaveAttribute("data-state", "unchecked");

    await form.isPublic.click();

    await expect(form.confirmationModal).toBeVisible();
    await expect(form.isPublic).toHaveAttribute("data-state", "unchecked");
    await expect(form.submitButton).toBeDisabled();
  });

  test("makes the task public in the form once confirmed", async () => {
    await form.isPublic.click();

    await form.confirm();

    await expect(form.isPublic).toHaveAttribute("data-state", "checked");
    await expect(form.submitButton).toBeEnabled();
  });

  test("leaves the form as it was when making the task public is cancelled", async () => {
    await form.isPublic.click();

    await form.cancel();

    await expect(form.isPublic).toHaveAttribute("data-state", "unchecked");
    await expect(form.submitButton).toBeDisabled();
  });

  test("asks again when the task is ticked a second time after cancelling", async () => {
    await form.isPublic.click();
    await form.cancel();
    await expect(form.isPublic).toHaveAttribute("data-state", "unchecked");

    await form.isPublic.click();

    // known defect: the first click after a cancel only flips the native box
    await expectKnownDefect(
      expect(form.confirmationModal).toBeVisible({ timeout: 1000 }),
    );
  });
});
