import { Locator, Page } from "@playwright/test";

export class TaskViewPageModel {
  protected constructor(private readonly page: Page) {}

  get solutionSelect(): Locator {
    return this.page.getByTestId("task-view-solution-select");
  }

  get solutionOptions(): Locator {
    // Chakra allows only one open select, so these options are this select's
    return this.page.locator('[data-testid^="select-option-"]');
  }

  async selectSolution(label: string): Promise<void> {
    await this.solutionSelect.click();
    await this.page.getByRole("option", { name: label }).click();
  }

  get appFrame(): Locator {
    return this.page.locator("iframe");
  }

  toast(text: string): Locator {
    return this.page
      .locator("[data-scope=toast][data-part=root]")
      .filter({ hasText: text });
  }

  static attach(page: Page): TaskViewPageModel {
    return new TaskViewPageModel(page);
  }
}
