import { Locator, Page } from "@playwright/test";
import { SessionFormPageModel } from "./session-form-page-model";

type Field = "title" | "description" | "sharingType" | "tasks";

const labelText: Record<Field, RegExp> = {
  title: /^Title/,
  description: /^Description/,
  sharingType: /^Sharing Type/,
  tasks: /^Tasks/,
};

/** Reads of the lesson form which the form page model does not offer. */
export class SessionFormFieldsPageModel extends SessionFormPageModel {
  protected constructor(page: Page) {
    super(page);
  }

  /** The options of the select which is open. */
  get options(): Locator {
    return this.page.locator(
      '[data-part="content"][data-state="open"] [data-testid^="select-option-"]',
    );
  }

  /** The text the select shows; the root also holds the hidden options. */
  get addTaskText(): Locator {
    return this.inputs.addTaskSelect.locator('[data-part="value-text"]');
  }

  get sharingTypeText(): Locator {
    return this.inputs.sharingType.locator('[data-part="value-text"]');
  }

  get sharingTypeTrigger(): Locator {
    return this.inputs.sharingType.locator('[data-part="trigger"]');
  }

  get selectedItems(): Locator {
    return this.form.locator('[data-testid^="selected-tasks-item-"]');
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

  selectedItem(taskId: number): Locator {
    return this.form.getByTestId(`selected-tasks-item-${taskId}`);
  }

  async confirm(): Promise<void> {
    await this.confirmationModal.getByTestId("confirm-button").click();
    await this.confirmationModal.waitFor({ state: "hidden" });
  }

  async cancel(): Promise<void> {
    await this.confirmationModal.getByTestId("cancel-button").click();
    await this.confirmationModal.waitFor({ state: "hidden" });
  }

  static async create(page: Page): Promise<SessionFormFieldsPageModel> {
    await page.waitForSelector('[data-testid="session-form"]');

    return new SessionFormFieldsPageModel(page);
  }
}
