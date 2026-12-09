/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { Locator, Page } from "playwright/test";
import { isBlockFlyoutCanvas } from "../../utilities/scratch-selectors";
import { ScratchEditorPage } from "./scratch-editor";

/** The blocks directly on the flyout canvas: the blocks a user can drag, without their nested shadows and inputs. */
const topLevelFlyoutBlocks = `${isBlockFlyoutCanvas} > g.blocklyDraggable[data-id]`;

/**
 * The toolbox of the editor: the category menu and the blocks of the flyout. For tests that load
 * their task themselves (see rpc-helpers.ts) in any mode.
 */
export class ToolboxPage extends ScratchEditorPage {
  private constructor(page: Page) {
    super(page);
  }

  /** The items of the category menu, in the order of the menu. */
  get categories() {
    return this.page.locator(".scratchCategoryMenuItem");
  }

  getCategory(name: string) {
    return this.categories.filter({ hasText: name });
  }

  /** The labels of the flyout (the motion category shows one when the stage is selected). */
  get flyoutLabels() {
    return this.page.locator("svg.blocklyFlyout .blocklyFlyoutLabelText");
  }

  /** All blocks a user can drag out of the flyout. */
  get flyoutBlocks() {
    return this.page.locator(topLevelFlyoutBlocks);
  }

  /**
   * A flyout block whose XML carries the id of the target (`<targetId>__<opcode>`): the reporters
   * of position, direction, costume, size and volume, and the costume and sound dropdown blocks.
   */
  getTargetBlockInToolbox(opcode: string) {
    return this.page.locator(
      `${isBlockFlyoutCanvas} g.blocklyDraggable[data-id$='__${opcode}']`,
    );
  }

  /**
   * The data ids of the draggable flyout blocks, top to bottom. A block whose XML has no id has its
   * opcode as data id; the blocks with a target id end in `__<opcode>`.
   */
  flyoutBlockIds() {
    return this.page.locator(topLevelFlyoutBlocks).evaluateAll((blocks) =>
      blocks
        .map((block) => ({
          id: block.getAttribute("data-id")!,
          y: block.getBoundingClientRect().top,
        }))
        .sort((a, b) => a.y - b.y)
        .map((block) => block.id),
    );
  }

  /**
   * The opcodes of the flyout blocks, top to bottom, with the target id removed: `motion_xposition`
   * for `<targetId>__motion_xposition`.
   */
  async flyoutOpcodes() {
    return (await this.flyoutBlockIds()).map((id) => id.replace(/^.*__/, ""));
  }

  /**
   * The texts of a flyout block (its labels and the values of its numbers, texts and dropdowns), in
   * DOM order. Blockly renders spaces as non-breaking spaces; they are returned as plain spaces.
   */
  async fieldTexts(block: Locator) {
    return (await block.locator(".blocklyText").allTextContents()).map((text) =>
      text.replace(/\u00a0/g, " "),
    );
  }

  static attach(pwPage: Page) {
    return new ToolboxPage(pwPage);
  }
}
