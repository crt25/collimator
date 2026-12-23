import { Locator, Page } from "@playwright/test";
import { TaskFormPageModel } from "./task-form-page-model";

type Field = "title" | "description" | "type" | "isPublic";

const labelText: Record<Field, RegExp> = {
  title: /^Title/,
  description: /^Description/,
  type: /^Type/,
  isPublic: /^This task is public/,
};

/** Reads of the task form which the form page model does not offer. */
export class TaskFormFieldsPageModel extends TaskFormPageModel {
  protected constructor(page: Page) {
    super(page);
  }

  get isPublic(): Locator {
    return this.form.getByTestId("isPublic");
  }

  get isPublicCheckbox(): Locator {
    return this.isPublic.getByRole("checkbox");
  }

  get editButton(): Locator {
    return this.form.getByTestId("edit-task-button");
  }

  get typeOptions(): Locator {
    return this.page.locator('[data-testid^="select-option-"]');
  }

  get confirmationModal(): Locator {
    return this.page.getByTestId("confirmation-modal");
  }

  get allBadges(): Locator {
    return this.form.getByText("Edited", { exact: true });
  }

  badge(field: Field): Locator {
    return this.form
      .locator("label")
      .filter({ hasText: labelText[field] })
      .getByText("Edited", { exact: true });
  }

  error(text: string): Locator {
    return this.form.getByText(text);
  }

  async confirm(): Promise<void> {
    await this.confirmationModal.getByTestId("confirm-button").click();
    await this.confirmationModal.waitFor({ state: "hidden" });
  }

  async cancel(): Promise<void> {
    await this.confirmationModal.getByTestId("cancel-button").click();
    await this.confirmationModal.waitFor({ state: "hidden" });
  }

  static async create(page: Page): Promise<TaskFormFieldsPageModel> {
    await page.waitForSelector('[data-testid="task-form"]');
    return new TaskFormFieldsPageModel(page);
  }
}
