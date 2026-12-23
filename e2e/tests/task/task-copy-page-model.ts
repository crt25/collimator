import { Locator, Page } from "@playwright/test";

/** The "Copy Task" item of a task's action menu and the modal it opens. */
export class TaskCopyPageModel {
  protected constructor(private readonly page: Page) {}

  get modal(): Locator {
    return this.page.getByTestId("copy-task-modal");
  }

  get titleInput(): Locator {
    return this.modal.getByRole("textbox");
  }

  get confirmButton(): Locator {
    return this.page.getByTestId("copy-task-confirm-button");
  }

  get cancelButton(): Locator {
    return this.page.getByTestId("copy-task-cancel-button");
  }

  copyItem(taskId: number): Locator {
    return this.page.getByTestId(`task-${taskId}-copy-button`);
  }

  exportItem(taskId: number): Locator {
    return this.page.getByTestId(`task-${taskId}-export-button`);
  }

  deleteItem(taskId: number): Locator {
    return this.page.getByTestId(`task-${taskId}-delete-button`);
  }

  toast(text: string): Locator {
    return this.page
      .locator("[data-scope=toast][data-part=root]")
      .filter({ hasText: text });
  }

  async openActions(taskId: number): Promise<void> {
    await this.page
      .getByTestId(`task-${taskId}-actions-dropdown-button`)
      .click();
  }

  async open(taskId: number): Promise<void> {
    await this.openActions(taskId);
    await this.copyItem(taskId).click();
  }

  static attach(page: Page): TaskCopyPageModel {
    return new TaskCopyPageModel(page);
  }
}
