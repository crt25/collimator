import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { TaskFormFieldsPageModel } from "./task-form-fields-page-model";
import {
  countRequests,
  createStoredTask,
  openDetailForm,
  saveSuccess,
  unique,
} from "./task-form-fields-helpers";

test.describe("/task/{id}/detail saving", () => {
  let form: TaskFormFieldsPageModel;
  let taskId: number;
  let title: string;
  const description = "A stored description.";

  const open = async (
    page: Parameters<typeof openDetailForm>[0],
    baseURL: string,
    request: Parameters<typeof createStoredTask>[0],
    apiURL: string,
    storedTitle = unique("stored task"),
  ): Promise<void> => {
    title = storedTitle;
    taskId = await createStoredTask(request, apiURL, {
      title,
      description,
    });
    form = await openDetailForm(page, baseURL, taskId);
  };

  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("is clean again after a successful save", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await open(page, baseURL!, request, apiURL);
    const changed = `${title} changed`;
    await form.inputs.title.fill(changed);
    await expect(form.badge("title")).toBeVisible();

    await form.submitButton.click();

    await expect(page.getByText(saveSuccess)).toBeVisible();
    await expect(form.submitButton).toBeDisabled();
    await expect(form.allBadges).toHaveCount(0);
    await expect(form.inputs.title).toHaveValue(changed);
  });

  test("shows a saved change after a reload", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await open(page, baseURL!, request, apiURL);
    const changed = `${title} changed`;
    await form.inputs.title.fill(changed);
    await form.inputs.description.fill("A saved description.");
    await form.submitButton.click();
    await expect(page.getByText(saveSuccess)).toBeVisible();

    await page.reload();

    await expect(form.inputs.title).toHaveValue(changed);
    await expect(form.inputs.description).toHaveValue("A saved description.");
    await expect(
      page.getByText(changed, { exact: true }).first(),
    ).toBeVisible();
  });

  test("rejects a cleared title and sends nothing", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await open(page, baseURL!, request, apiURL);
    const patches = countRequests(page, "PATCH", `/api/v0/tasks/${taskId}`);
    await form.inputs.title.fill("");

    await form.submitButton.click();

    await expect(form.error("Title is a required field")).toBeVisible();
    await expect(page.getByText(saveSuccess)).toHaveCount(0);
    expect(patches.count).toBe(0);
    await expect(page).toHaveURL(`${baseURL}/task/${taskId}/detail`);
  });

  // The form allows 60 characters, the backend 200: a task stored through the
  // API with a longer title cannot be saved from the form until it is cut. The
  // schema comment says the limit is deliberate; whether old titles should
  // remain editable is undecided.
  test("cannot save a task with a title longer than 60 characters until it is cut", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const longTitle = "t".repeat(100);
    await open(page, baseURL!, request, apiURL, longTitle);
    const patches = countRequests(page, "PATCH", `/api/v0/tasks/${taskId}`);
    await expect(form.inputs.title).toHaveValue(longTitle);
    await form.inputs.description.fill("Another description.");

    await form.submitButton.click();

    await expect(
      form.error("Title must be at most 60 characters"),
    ).toBeVisible();
    expect(patches.count).toBe(0);

    await form.inputs.title.fill("t".repeat(60));
    await form.submitButton.click();

    await expect(page.getByText(saveSuccess)).toBeVisible();
    expect(patches.count).toBe(1);
  });
});
