import { Page } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { FakeEditor } from "./task-fake-editor";
import {
  TaskFormWithEditor,
  createTaskWithFakeEditor,
  openTaskDetail,
} from "./task-form-with-editor";

// Saving after the task file was replaced in the embedded editor (CRT-476).
// The editor is the fake of task-fake-editor.ts, so "a change" is a
// different file content with the same test results.

const saveSuccess = "The task was saved successfully.";
const saveError = "An error occurred while saving the task. Try again later.";
const taskContent = "content v1";

const saveTask = async (form: TaskFormWithEditor): Promise<void> => {
  await form.submitButton.click();
  await expect(form.toast(saveSuccess)).toBeVisible();
  await expect(form.submitButton).toBeDisabled();
};

/** Answers the PATCH of a task with a server error. */
const failTaskSave = (page: Page, taskId: number): Promise<unknown> =>
  page.route(`**/api/v0/tasks/${taskId}`, (route) =>
    route.request().method() === "PATCH"
      ? route.fulfill({ status: 500, json: { message: "boom" } })
      : route.fallback(),
  );

const leaveByTab = (page: Page): Promise<void> =>
  page.getByTestId("task-instance-reference-solutions-tab").click();

test.describe("/task/[taskId]/detail task file changes", () => {
  let editor: FakeEditor;
  let taskId: number;
  let form: TaskFormWithEditor;

  test.beforeEach(async ({ context, page, baseURL }) => {
    await useAdminUser(context);
    editor = await FakeEditor.route(page);

    taskId = await createTaskWithFakeEditor(page, baseURL!, editor, {
      title: "resaved task",
      description: "resaved description",
      content: taskContent,
    });
    form = await openTaskDetail(page, baseURL!, taskId);
  });

  test("stores the file of a second editor change made after a save", async ({
    page,
    baseURL,
  }) => {
    editor.edit("content v2");
    await form.openEditorAndSave();
    await saveTask(form);

    editor.edit("content v3");
    await form.openEditorAndSave();
    await expect(form.submitButton).toBeEnabled();
    await saveTask(form);

    editor.edit(undefined);
    form = await openTaskDetail(page, baseURL!, taskId);
    await form.openEditor();
    await expect(form.taskEditModal.saveButton).toBeEnabled();
    await expect
      .poll(() => editor.loads.at(-1))
      .toMatchObject({ task: "content v3" });
  });

  test("asks before leaving with a second editor change that is not saved", async ({
    page,
  }) => {
    editor.edit("content v2");
    await form.openEditorAndSave();
    await saveTask(form);
    editor.edit("content v3");
    await form.openEditorAndSave();

    await leaveByTab(page);

    await expect(form.confirmationModal).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`/task/${taskId}/detail$`));
  });

  test("lets the user leave without asking after the change was saved", async ({
    page,
  }) => {
    editor.edit("content v2");
    await form.openEditorAndSave();
    await saveTask(form);

    await leaveByTab(page);

    await page.waitForURL(`**/task/${taskId}/reference-solutions`);
    await expect(form.confirmationModal).toBeHidden();
  });

  test("keeps the change saveable and guarded when saving it fails", async ({
    page,
  }) => {
    await failTaskSave(page, taskId);
    editor.edit("content v2");
    await form.openEditorAndSave();

    await form.submitButton.click();

    await expect(form.toast(saveError)).toBeVisible();
    await expect(form.submitButton).toBeEnabled();
    await leaveByTab(page);
    await expect(form.confirmationModal).toBeVisible();
  });

  // Fails on purpose, decision open: today any editor save enables "Save Task"
  // and the leave warning. Assumes that without a change neither should happen.
  test("keeps saving disabled after an editor save that changed nothing", async () => {
    await expect(form.submitButton).toBeDisabled();

    await form.openEditorAndSave();

    await expect(form.submitButton).toBeDisabled();
  });

  test("changes nothing when the editor is cancelled", async ({ page }) => {
    editor.edit("content v2");
    await form.openEditor();
    await expect(form.taskEditModal.saveButton).toBeEnabled();
    await form.taskEditModal.cancel();

    await expect(form.submitButton).toBeDisabled();
    await leaveByTab(page);
    await page.waitForURL(`**/task/${taskId}/reference-solutions`);
  });
});
