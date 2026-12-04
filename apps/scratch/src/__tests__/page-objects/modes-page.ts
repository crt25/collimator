/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { Page } from "playwright/test";
import { ScratchEditorPage } from "./scratch-editor";

/**
 * The controls that differ between the modes of the app and the fields of the task config form.
 * For tests that load their task themselves (see rpc-helpers.ts) in any mode.
 */
export class ModesPage extends ScratchEditorPage {
  private constructor(page: Page) {
    super(page);
  }

  get addExtensionButton() {
    return this.page.getByTestId("add-extension-button");
  }

  get tabs() {
    return this.page.getByRole("tab");
  }

  get stageCanvasWrapper() {
    return this.page.locator('[class*="stage-canvas-wrapper"]').first();
  }

  get greenFlag() {
    return this.page.getByTestId("stage-controls").locator("img:first-child");
  }

  get addSpriteButton() {
    return this.page.getByRole("button", { name: "Choose a Sprite" });
  }

  get addBackdropButton() {
    return this.page.getByRole("button", { name: "Choose a Backdrop" });
  }

  get deleteSpriteButton() {
    return this.page.locator('[class*="delete-button_"]');
  }

  get spriteInfo() {
    // the sprite info has five fields: name, x, y, size and direction
    const fields = this.page.locator('[class*="sprite-info"] input');

    return { x: fields.nth(1) };
  }

  get assertionState() {
    return this.page.getByTestId("assertion-state");
  }

  get taskConfig() {
    return {
      allowAllBlocks: this.page.getByTestId("allow-all-standard-blocks-button"),
      allowNoBlocks: this.page.getByTestId("allow-no-blocks-button"),
      variableBlocks: this.page.getByLabel("Allow variable blocks"),
      customBlocks: this.page.getByLabel("Allow 'My Blocks' custom procedures"),
      stageInteraction: this.page.getByLabel(
        "Enable students to interact with the stage",
      ),
      assertions: this.page.getByTestId("enable-assertions-checkbox"),
      maximumExecutionTime: this.page.getByTestId(
        "maximum-execution-time-input",
      ),
      save: this.page.getByTestId("task-config-form-submit-button"),
      // the close button has no test id: it is the first button of the modal that holds the form
      close: this.page
        .getByTestId("task-config-form")
        .locator("xpath=../button[1]"),
    };
  }

  static attach(pwPage: Page) {
    return new ModesPage(pwPage);
  }
}
