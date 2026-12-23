import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { TaskFormFieldsPageModel } from "./task-form-fields-page-model";
import {
  createStoredTask,
  openDetailForm,
  unique,
} from "./task-form-fields-helpers";

const description = "A stored description.";

test.describe("/task/{id}/detail form fields", () => {
  let form: TaskFormFieldsPageModel;
  let title: string;

  const open = async (
    page: Parameters<typeof openDetailForm>[0],
    baseURL: string,
    request: Parameters<typeof createStoredTask>[0],
    apiURL: string,
    isPublic = false,
  ): Promise<void> => {
    title = unique("stored task");
    const id = await createStoredTask(request, apiURL, {
      title,
      description,
      isPublic,
    });
    form = await openDetailForm(page, baseURL, id);
  };

  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("fills the form with the stored task", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await open(page, baseURL!, request, apiURL);

    await expect(form.inputs.title).toHaveValue(title);
    await expect(form.inputs.description).toHaveValue(description);
    await expect(form.inputs.type).toHaveText("Scratch");
    await expect(form.isPublic).toHaveAttribute("data-state", "unchecked");
    await expect(form.editButton).toHaveText(
      "Edit task in external application",
    );
    await expect(form.submitButton).toBeDisabled();
    await expect(form.submitButton).toHaveValue("Save Task");
    await expect(form.allBadges).toHaveCount(0);
  });

  test("unticks a public task without asking", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await open(page, baseURL!, request, apiURL, true);
    await expect(form.isPublic).toHaveAttribute("data-state", "checked");

    await form.isPublic.click();

    await expect(form.isPublic).toHaveAttribute("data-state", "unchecked");
    await expect(form.confirmationModal).toHaveCount(0);
    await expect(form.badge("isPublic")).toBeVisible();
    await expect(form.submitButton).toBeEnabled();
  });

  test("marks only the edited field as edited", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await open(page, baseURL!, request, apiURL);

    await form.inputs.title.fill(`${title} changed`);

    await expect(form.badge("title")).toBeVisible();
    await expect(form.allBadges).toHaveCount(1);
    await expect(form.submitButton).toBeEnabled();

    await form.inputs.description.fill("Another description.");

    await expect(form.badge("description")).toBeVisible();
    await expect(form.badge("title")).toBeVisible();
    await expect(form.badge("type")).toHaveCount(0);
    await expect(form.allBadges).toHaveCount(2);
  });

  test("removes the badge and disables submit when the stored value is typed again", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await open(page, baseURL!, request, apiURL);
    await form.inputs.title.fill(`${title} changed`);
    await expect(form.badge("title")).toBeVisible();

    await form.inputs.title.fill(title);

    await expect(form.allBadges).toHaveCount(0);
    await expect(form.submitButton).toBeDisabled();
  });

  test("marks the visibility and the type as edited", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await open(page, baseURL!, request, apiURL);

    await form.isPublic.click();
    await form.confirm();
    await expect(form.badge("isPublic")).toBeVisible();

    await form.setTaskType("JUPYTER");
    await form.confirm();

    await expect(form.badge("type")).toBeVisible();
    await expect(form.badge("title")).toHaveCount(0);
  });

  test("keeps the type and the file when a type change is cancelled", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await open(page, baseURL!, request, apiURL);

    await form.setTaskType("JUPYTER");
    await expect(form.confirmationModal).toBeVisible();
    await form.cancel();

    await expect(form.inputs.type).toHaveText("Scratch");
    await expect(form.editButton).toHaveText(
      "Edit task in external application",
    );
    await expect(form.submitButton).toBeDisabled();
    await expect(form.allBadges).toHaveCount(0);
  });

  test("shows the new type without a file once a type change is confirmed", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await open(page, baseURL!, request, apiURL);

    await form.setTaskType("JUPYTER");
    await form.confirm();

    await expect(form.inputs.type).toHaveText("Jupyter");
    await expect(form.badge("type")).toBeVisible();
    await expect(form.editButton).toHaveText(
      "Create task in external application",
    );
    await expect(form.submitButton).toBeEnabled();
  });
});
