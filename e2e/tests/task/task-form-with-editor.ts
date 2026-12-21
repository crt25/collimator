import { Locator, Page } from "@playwright/test";
import { expect } from "../../helpers";
import { FakeEditor } from "./task-fake-editor";
import { TaskEditModalPageModel } from "./task-edit-modal-page-model";
import { TaskFormPageModel } from "./task-form-page-model";

/** The task form, with the few things the shared page model does not offer. */
export class TaskFormWithEditor extends TaskFormPageModel {
  get confirmationModal(): Locator {
    return this.page.getByTestId("confirmation-modal");
  }

  toast(text: string): Locator {
    return this.page
      .locator("[data-scope=toast][data-part=root]")
      .filter({ hasText: text });
  }

  async openEditor(): Promise<TaskEditModalPageModel> {
    await this.openEditTaskModal();
    return this.taskEditModal;
  }

  /** Opens the editor, waits until it is loaded and saves at once. */
  async openEditorAndSave(): Promise<void> {
    await this.openEditTaskModal();
    await expect(this.taskEditModal.saveButton).toBeEnabled();
    await this.saveTask();
  }

  static async create(page: Page): Promise<TaskFormWithEditor> {
    await page.waitForSelector('[data-testid="task-form"]');
    return new TaskFormWithEditor(page);
  }
}

/**
 * Submits the form of a new task and returns the id of the task.
 * Leaves the page on the detail page of the new task.
 */
export const submitNewTask = async (
  page: Page,
  form: TaskFormPageModel,
): Promise<number> => {
  const responsePromise = page.waitForResponse(
    (r) =>
      r.request().method() === "POST" &&
      /\/api\/v0\/tasks\/?$/.test(new URL(r.url()).pathname),
  );
  await form.submitButton.click();
  const response = await responsePromise;
  expect(response.status()).toBe(201);
  const created = (await response.json()) as { id: number };
  await page.waitForURL(`**/task/${created.id}/detail`);
  return created.id;
};

/**
 * Creates a task through /task/create with the fake editor and returns its id.
 * Leaves the page on the detail page of the new task.
 */
export const createTaskWithFakeEditor = async (
  page: Page,
  baseURL: string,
  editor: FakeEditor,
  task: { title: string; description: string; content?: string },
): Promise<number> => {
  await page.goto(`${baseURL}/task/create`);
  const form = await TaskFormWithEditor.create(page);
  await form.inputs.title.fill(task.title);
  await form.inputs.description.fill(task.description);

  editor.edit(task.content ?? `content of ${task.title}`);
  await form.openEditorAndSave();
  editor.edit(undefined);

  return submitNewTask(page, form);
};

export const openTaskDetail = async (
  page: Page,
  baseURL: string,
  taskId: number,
): Promise<TaskFormWithEditor> => {
  await page.goto(`${baseURL}/task/${taskId}/detail`);
  const form = await TaskFormWithEditor.create(page);
  await expect(form.inputs.title).not.toHaveValue("");
  return form;
};
