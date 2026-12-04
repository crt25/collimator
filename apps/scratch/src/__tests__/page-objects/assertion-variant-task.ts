/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { Page } from "playwright/test";
import { loadTask } from "../helpers";
import { TestTask } from "../tasks";
import { ScratchEditorPage } from "./scratch-editor";

/**
 * Page of a variant of the assertion task, see tasks/assertion-variants.ts.
 * Same page as AssertionTaskPage, but for a task given by the test.
 */
export class AssertionVariantTaskPage extends ScratchEditorPage {
  private constructor(page: Page) {
    super(page);
  }

  get taskBlocks() {
    return {
      catActor: {
        visualTopOfEditableStack: this.page.locator(
          "[data-id='HN(hP9y9,$[q0=u7VklJ']",
        ),
      },
    };
  }

  get assertionState() {
    return {
      button: this.page.getByTestId("assertion-state"),
      passed: this.page.getByTestId("assertion-state").getByTestId("passed"),
      total: this.page.getByTestId("assertion-state").getByTestId("total"),
    };
  }

  get assertionsModal() {
    return {
      heading: this.page.getByRole("heading", { name: "Assertions" }),
      rowOf: (assertionName: string) =>
        this.page.locator("tr").filter({ hasText: assertionName }),
    };
  }

  static async load(pwPage: Page, task: TestTask) {
    await loadTask(pwPage, task);

    const page = new AssertionVariantTaskPage(pwPage);
    await page.resetZoom();

    return page;
  }
}
