/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { Page } from "playwright/test";
import { ScratchEditorPage } from "./scratch-editor";

export class PenPage extends ScratchEditorPage {
  private constructor(page: Page) {
    super(page);
  }

  get addExtensionButton() {
    return this.page.getByTestId("add-extension-button");
  }

  /** The tiles of the extension library. */
  get libraryTiles() {
    return this.page.locator(
      ".ReactModalPortal [class*='library-item_library-item']",
    );
  }

  get penTile() {
    return this.libraryTiles.filter({ hasText: "Draw with your sprites." });
  }

  async addPen() {
    await this.addExtensionButton.click();
    await this.penTile.click();
  }

  get penCategory() {
    return this.page
      .locator(".scratchCategoryMenuItem")
      .filter({ hasText: "Pen" });
  }

  getCategory(name: string) {
    return this.page
      .locator(".scratchCategoryMenuItem")
      .filter({ hasText: name });
  }

  /** The pen blocks a user can drag out of the flyout. */
  get penFlyoutBlocks() {
    return this.page.locator(
      "svg.blocklyFlyout .blocklyBlockCanvas > g.blocklyDraggable[data-id^='pen_']",
    );
  }

  get stageCanvas() {
    return this.page.locator("[class*='stage_stage'] canvas").first();
  }

  /** The pixels of the stage, to compare before and after a run. */
  async stagePicture() {
    return (await this.stageCanvas.screenshot()).toString("base64");
  }

  static attach(pwPage: Page) {
    return new PenPage(pwPage);
  }
}
