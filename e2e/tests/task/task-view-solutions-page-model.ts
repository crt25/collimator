import { Locator, Page } from "@playwright/test";

export class TaskViewPageModel {
  protected constructor(private readonly page: Page) {}

  get solutionSelect(): Locator {
    return this.page.getByTestId("task-view-solution-select");
  }

  get solutionOptions(): Locator {
    return this.solutionSelect.locator("option");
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
