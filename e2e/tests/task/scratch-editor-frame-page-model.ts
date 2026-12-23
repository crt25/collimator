import { FrameLocator, Locator, Page } from "@playwright/test";
import { expect } from "../../helpers";

const escapeRegExp = (text: string): string =>
  text.replace(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);

/**
 * The Scratch editor that is embedded in an iframe, in the task edit modal (teacher)
 * or on the solve page (student).
 */
export class ScratchEditorFramePageModel {
  protected constructor(protected readonly page: Page) {}

  get frame(): FrameLocator {
    return this.page.frameLocator("iframe");
  }

  static async create(page: Page): Promise<ScratchEditorFramePageModel> {
    const model = new ScratchEditorFramePageModel(page);

    await model.frame
      .locator("[class*='scratchCategoryMenuItem']")
      .first()
      .waitFor({ timeout: 60_000 });

    return model;
  }

  async openVariablesCategory(): Promise<void> {
    await this.frame
      .locator("[class*='scratchCategoryMenuItem']")
      .filter({ hasText: "Variables" })
      .first()
      .click();
  }

  /** The reporter of a variable or list in the palette, by its id. */
  reporterById(variableId: string): Locator {
    return this.frame.locator(`g.blocklyDraggable[data-id='${variableId}']`);
  }

  /** The reporter of a variable in the palette, by its name. */
  reporterByName(name: string): Locator {
    return this.frame
      .locator("g.blocklyDraggable[data-category='data']")
      .filter({ hasText: new RegExp(String.raw`^${escapeRegExp(name)}\W*$`) });
  }

  /** The lock button of a variable or list in the palette: only teachers have them. */
  lockButton(variableId: string): Locator {
    return this.reporterById(variableId).locator("g.variable-lock-button");
  }

  /** The entries of the context menu of a reporter, empty when it has no menu. */
  async contextMenuOf(reporter: Locator): Promise<string[]> {
    await reporter.click({ button: "right" });

    // there is no menu when there is nothing to offer, so the menu cannot be waited for
    await this.page.waitForTimeout(700);

    const menu = this.frame.locator(".blocklyContextMenu");
    const entries = await menu.locator(".goog-menuitem").allInnerTexts();

    // close the menu: it covers the palette until it is closed
    await this.frame.locator("body").press("Escape");

    if ((await menu.count()) > 0) {
      await this.openVariablesCategory();
    }

    await expect(menu).toHaveCount(0);

    return entries;
  }

  async makeVariable(name: string): Promise<void> {
    await this.frame
      .getByText("Make a Variable", { exact: true })
      .first()
      .click();
    await this.frame
      .locator("input[class*='prompt_variable-name-text-input']")
      .fill(name);
    await this.page.keyboard.press("Enter");
  }
}
