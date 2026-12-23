import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { openCreateForm } from "./task-form-fields-helpers";
import {
  EditorDialogs,
  makePublicBody,
  makePublicTitle,
  captureSent,
} from "./task-editor-dialogs-helpers";
import {
  openStoredTask,
  readStored,
  saveSuccess,
  taskPath,
} from "./task-form-submit-helpers";

test.describe("the make-public question of the task form", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("asks with its title, text and buttons when the public box is ticked", async ({
    page,
    baseURL,
  }) => {
    const form = await openCreateForm(page, baseURL!);
    const dialogs = new EditorDialogs(page, form);

    await form.isPublic.click();

    await dialogs.expectQuestion(
      makePublicTitle,
      makePublicBody,
      "Yes, make it public",
    );
    await expect(form.isPublic).toHaveAttribute("data-state", "unchecked");
  });

  test("closes with Escape like Cancel and leaves the box unticked", async ({
    page,
    baseURL,
  }) => {
    const form = await openCreateForm(page, baseURL!);
    const dialogs = new EditorDialogs(page, form);
    await form.isPublic.click();
    await expect(dialogs.question).toBeVisible();

    await dialogs.escape();

    await expect(dialogs.question).toBeHidden();
    await expect(form.isPublic).toHaveAttribute("data-state", "unchecked");
    await expect(form.submitButton).toBeDisabled();
  });

  test("stores a task as public after the question was confirmed", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { form, taskId } = await openStoredTask(
      page,
      baseURL!,
      request,
      apiURL,
    );
    expect((await readStored(request, apiURL, taskId)).task.isPublic).toBe(
      false,
    );
    await form.isPublic.click();
    await form.confirm();
    const sent = await captureSent(page, "PATCH", taskPath(taskId));

    await form.submitButton.click();

    await expect(page.getByText(saveSuccess)).toBeVisible();
    expect(sent).toHaveLength(1);
    expect(sent[0].parts.isPublic).toBe("true");
    expect((await readStored(request, apiURL, taskId)).task.isPublic).toBe(
      true,
    );
    await page.reload();
    await expect(form.inputs.title).not.toHaveValue("");
    await expect(form.isPublic).toHaveAttribute("data-state", "checked");
  });

  test("keeps a task private when the question was cancelled and something else is saved", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { form, taskId, title } = await openStoredTask(
      page,
      baseURL!,
      request,
      apiURL,
    );
    await form.isPublic.click();
    await form.cancel();
    await form.inputs.title.fill(`${title} changed`);
    const sent = await captureSent(page, "PATCH", taskPath(taskId));

    await form.submitButton.click();

    await expect(page.getByText(saveSuccess)).toBeVisible();
    expect(sent).toHaveLength(1);
    expect(sent[0].parts.isPublic).toBe("false");
    const stored = await readStored(request, apiURL, taskId);
    expect(stored.task.isPublic).toBe(false);
    expect(stored.task.title).toBe(`${title} changed`);
  });
});
