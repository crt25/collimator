import { Locator, Page } from "@playwright/test";
import { expect } from "../../helpers";
import { SessionListPageModel } from "./session-list-page-model";

/** One of the two selects of the dialog (the root holds the test id). */
export class CopyLessonSelect {
  constructor(readonly root: Locator) {}

  get trigger(): Locator {
    return this.root.locator('[data-part="trigger"]');
  }

  /** The text the select shows (the chosen option or the placeholder). */
  get text(): Locator {
    return this.root.locator('[data-part="value-text"]');
  }

  get clearTrigger(): Locator {
    return this.root.locator('[data-part="clear-trigger"]');
  }

  /** The options of this select (the closed select holds its options too). */
  get options(): Locator {
    return this.root.locator('[data-testid^="select-option-"]');
  }

  option(value: number | string): Locator {
    return this.root.getByTestId(`select-option-${value}`);
  }

  /** Opens the select and chooses the option, then waits until it has closed. */
  async choose(value: number | string): Promise<void> {
    await this.trigger.click();
    await this.option(value).click();
    await expect(this.root.locator('[data-part="content"]')).toBeHidden();
  }

  /** The ids of the offered options. */
  ids(): Promise<string[]> {
    return this.options.evaluateAll((elements) =>
      elements.map((el) => (el as HTMLElement).dataset.value ?? ""),
    );
  }

  /** The visible names of the offered options. */
  async names(): Promise<string[]> {
    return (await this.options.allTextContents()).map((t) => t.trim());
  }
}

/** The dialog "Copy existing lesson" of the lesson list. */
export class CopyLessonModalPageModel {
  readonly modal: Locator;
  readonly classSelect: CopyLessonSelect;
  readonly lessonSelect: CopyLessonSelect;

  protected constructor(protected readonly page: Page) {
    this.modal = page.getByTestId("copy-lesson-modal");
    this.classSelect = new CopyLessonSelect(
      this.modal.getByTestId("copy-lesson-class-select"),
    );
    this.lessonSelect = new CopyLessonSelect(
      this.modal.getByTestId("copy-lesson-session-select"),
    );
  }

  get openButton(): Locator {
    return this.page.getByTestId("session-copy-button");
  }

  get title(): Locator {
    return this.modal.getByText("Copy existing lesson", { exact: true });
  }

  get description(): Locator {
    return this.modal.getByText("Select a lesson to copy.", { exact: true });
  }

  get confirmButton(): Locator {
    return this.modal.getByTestId("copy-lesson-confirm-button");
  }

  get cancelButton(): Locator {
    return this.modal.getByTestId("copy-lesson-cancel-button");
  }

  get networkError(): Locator {
    return this.modal.getByText(
      "There was a network issue. Please close this dialog and try again later.",
      { exact: true },
    );
  }

  get noClasses(): Locator {
    return this.modal.getByText("No classes available to copy lessons from.", {
      exact: true,
    });
  }

  get noLessons(): Locator {
    return this.modal.getByText("No lessons available in the selected class.", {
      exact: true,
    });
  }

  /** The success toast of the copy that made the lesson with this id. */
  successToast(newId: number): Locator {
    return this.page.locator(`[id="toast:copy-lesson-success-${newId}"]`);
  }

  get successToasts(): Locator {
    return this.page.locator('[id^="toast:copy-lesson-success-"]');
  }

  get errorToast(): Locator {
    return this.page.locator('[id="toast:copy-lesson-error"]');
  }

  /** The action of the success toast of the copy that made this lesson. */
  goToLesson(newId: number): Locator {
    return this.successToast(newId).getByRole("button", {
      name: "Go to lesson",
    });
  }

  async open(): Promise<void> {
    await this.openButton.click();
    await expect(this.modal).toBeVisible();
  }

  /** Chooses the class and then the lesson. */
  async choose(classId: number, sessionId: number): Promise<void> {
    await this.classSelect.choose(classId);
    await this.lessonSelect.choose(sessionId);
  }

  /** Waits until the list page of a class has loaded and returns its model. */
  static async onList(page: Page): Promise<CopyLessonModalPageModel> {
    await SessionListPageModel.create(page);
    await expect(page.getByTestId("session-copy-button")).toBeVisible();

    return new CopyLessonModalPageModel(page);
  }
}
