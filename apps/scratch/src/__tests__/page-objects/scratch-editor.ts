/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { randomBytes } from "crypto";
import { expect, Locator, Page } from "playwright/test";
import {
  getAllTargetBlocksSelector,
  getBlockCanvasSelector,
  getBlockConfigButtonSelector,
  getBlockSelector,
  getBlockConfigFormSelector,
  getFlyoutSelector,
} from "../locators";
import {
  isBlockWitOpCodeInFlyoutCanvas,
  isScratchBlock,
  isVisualTopOfStack,
} from "../../utilities/scratch-selectors";

export class ScratchEditorPage {
  protected readonly page: Page;

  protected constructor(page: Page) {
    this.page = page;
  }

  get stage() {
    return this.page.getByTestId("stage-selector");
  }

  get fullscreenButton() {
    return this.page.getByTestId("stage-fullscreen-button");
  }

  get unFullscreenButton() {
    return this.page.getByTestId("stage-unfullscreen-button");
  }

  get blocksOfCurrentTarget() {
    return this.page.locator(getAllTargetBlocksSelector(true));
  }

  get blocksOfCurrentTargetNonFrozen() {
    return this.page.locator(getAllTargetBlocksSelector(false));
  }

  get blockConfigForm() {
    return this.page.locator(getBlockConfigFormSelector());
  }

  get toolbox() {
    return this.page.locator(getFlyoutSelector());
  }

  get blockCanvas() {
    return this.page.locator(getBlockCanvasSelector());
  }

  get openTaskConfigButton() {
    return this.page.getByTestId("open-taskconfig-button");
  }

  get taskConfigForm() {
    return this.page.getByTestId("task-config-form");
  }

  static zoomResetButtonSelector =
    '[*|href="/scratch/static/blocks-media/default/zoom-reset.svg"]';

  get zoomResetButton() {
    return this.page.locator(ScratchEditorPage.zoomResetButtonSelector);
  }

  getBlockConfigButton(opcode: string) {
    return this.page.locator(getBlockConfigButtonSelector(opcode));
  }

  openBlockConfig(opcode: string, options?: { force?: boolean }) {
    const configButton = this.getBlockConfigButton(opcode);

    return configButton.click(options);
  }

  getBlockFreezeButton(block: Locator) {
    return block.locator(".stack-freeze-button");
  }

  toggleBlockFreezeButton(block: Locator) {
    return this.getBlockFreezeButton(block).click();
  }

  getBlockInToolbox(opcode: string) {
    return this.page.locator(isBlockWitOpCodeInFlyoutCanvas(opcode));
  }

  enableFullScreen() {
    return this.fullscreenButton.click();
  }

  disableFullScreen() {
    return this.unFullscreenButton.click();
  }

  selectStage() {
    return this.stage.click();
  }

  openTaskConfig() {
    return this.openTaskConfigButton.click();
  }

  async pressGreenFlag() {
    return this.page
      .getByTestId("stage-controls")
      .locator("img:first-child")
      .click();
  }

  async pressStopButton() {
    return this.page.getByTestId("stage-controls").getByTitle("Stop").click();
  }

  async removeAllNonFrozenBlocks() {
    while ((await this.blocksOfCurrentTargetNonFrozen.count()) > 0) {
      await this.blocksOfCurrentTargetNonFrozen.first().dragTo(this.toolbox, {
        force: true,
      });

      // wait for scratch to update
      await this.page.waitForTimeout(1000);
    }
  }

  async scrollBlockIntoView(scrollToBlock: Locator) {
    const toolboxMiddle = await this.toolbox.evaluate(
      (toolbox) =>
        toolbox.getBoundingClientRect().top +
        toolbox.getBoundingClientRect().height / 2,
    );

    const toolboxRight = await this.toolbox.evaluate(
      (toolbox) =>
        toolbox.getBoundingClientRect().x +
        toolbox.getBoundingClientRect().width,
    );

    await this.page.mouse.move(toolboxRight + 100, toolboxMiddle);

    const offsetX =
      (await scrollToBlock.evaluate(
        (canvas) => canvas.getBoundingClientRect().x,
      )) -
      toolboxRight -
      75; // ensure the entire block (including the freeze buttons at the top right) is visible

    // scroll all the way to the right so that
    await this.page.mouse.wheel(offsetX, 0);
  }

  async removeBlock(block: Locator) {
    await this.scrollBlockIntoView(block);

    return block.dragTo(this.toolbox, { force: true });
  }

  getSpriteSelectorItem(spriteName: string) {
    return this.page
      .locator('[class*="sprite-selector-item"]')
      .filter({ has: this.page.getByText(spriteName, { exact: true }) })
      .first();
  }

  /**
   * Drags a block from the current workspace onto another sprite in the
   * sprite pane, which copies it into that sprite. A single mouse jump does
   * not register as a scratch-blocks drag, so the pointer is moved in steps
   * and rests on the sprite before dropping.
   */
  async dragBlockToSprite(block: Locator, spriteName: string) {
    await this.scrollBlockIntoView(block);

    const sprite = this.getSpriteSelectorItem(spriteName);
    const blockPosition = (await block.boundingBox())!;

    await this.page.mouse.move(
      blockPosition.x + blockPosition.width / 2,
      blockPosition.y + blockPosition.height / 2,
    );
    await this.page.mouse.down();
    await this.page.mouse.move(blockPosition.x + 100, blockPosition.y + 100, {
      steps: 5,
    });
    await sprite.hover({ force: true });
    await this.page.waitForTimeout(500);
    await this.page.mouse.up();
  }

  async moveBlock(
    block: Locator,
    target: Locator,
    targetPosition?: { x: number; y: number },
  ) {
    await this.scrollBlockIntoView(block);

    return block.dragTo(target, {
      force: true,
      targetPosition: targetPosition
        ? {
            x: targetPosition.x,
            y: targetPosition.y,
          }
        : undefined,
    });
  }

  async appendNewBlockToBottomOfStack(opcode: string, block: Locator) {
    const randomClass = "bottom-of-stack-" + randomBytes(20).toString("hex");

    await block.evaluate(
      (el, { isScratchBlock, randomClass }) =>
        // get first blocks that does not have any child blocks
        [el, ...el.querySelectorAll(isScratchBlock)]
          .find((el) => el.querySelector(isScratchBlock) === null)
          ?.classList.add(randomClass),
      { isScratchBlock, randomClass },
    );

    const lastBlock = this.page.locator(`.${randomClass}`);

    await this.scrollBlockIntoView(lastBlock);

    await this.getBlockInToolbox(opcode).dragTo(lastBlock, {
      force: true,
      targetPosition: {
        x: 50,
        y: 50,
      },
    });
  }

  /**
   * @param places.grab where to take the block in the toolbox, from its top left corner. Its center by
   * default, which is an empty place in a block with a body, such as repeat.
   * @param places.drop where to let go, from the top left corner of the workspace. Near the bottom right
   * corner by default, where a high block can connect to a stack above it.
   */
  async createNewStack(
    opcode: string,
    {
      grab,
      drop,
    }: {
      grab?: { x: number; y: number };
      drop?: { x: number; y: number };
    } = {},
  ) {
    const stackDropMargin = 150;

    const getStackDropCoordinate = (canvasSize: number) =>
      canvasSize - Math.min(stackDropMargin, canvasSize / 2);

    const topBlocks = this.page.locator(isVisualTopOfStack);
    const existingTopBlockIds = await topBlocks.evaluateAll((blocks) =>
      blocks.map((block) => block.getAttribute("data-id")),
    );
    const canvasBounds = await this.blockCanvas.boundingBox();

    if (!canvasBounds) {
      throw new Error("Failed to find the block canvas");
    }

    await this.getBlockInToolbox(opcode).dragTo(this.blockCanvas, {
      force: true,
      sourcePosition: grab,
      targetPosition: drop ?? {
        // keep the new stack away from the toolbox
        // on a workspace thinner than twice the margin, fallback to its midpoint
        x: getStackDropCoordinate(canvasBounds.width),
        y: getStackDropCoordinate(canvasBounds.height),
      },
    });

    const newTopBlockId = await topBlocks.evaluateAll(
      (blocks, existingIds) =>
        blocks
          .map((block) => block.getAttribute("data-id"))
          .find((id) => id !== null && !existingIds.includes(id)),
      existingTopBlockIds,
    );

    if (!newTopBlockId) {
      throw new Error(`Failed to create a new ${opcode} stack`);
    }

    return this.page.locator(getBlockSelector(newTopBlockId));
  }

  async copyStack(stack: Locator) {
    const blockPath = stack.locator(".blocklyPath").first();

    // blockly selects a block on mouse down. it is dispatched directly because an SVG
    // stack can be outside of the mobile viewport even though it is present in the workspace
    await blockPath.dispatchEvent("mousedown", { button: 0, buttons: 1 });
    await this.page.locator("body").dispatchEvent("mouseup", {
      button: 0,
      buttons: 0,
    });

    await expect(stack).toHaveClass(/blocklySelected/);
    await this.page.keyboard.press("ControlOrMeta+C");
  }

  async pasteStack() {
    await this.page.keyboard.press("ControlOrMeta+V");
  }

  async appendNewBlockTo(opcode: string, block: Locator) {
    await this.scrollBlockIntoView(block);

    await this.getBlockInToolbox(opcode).dragTo(block, {
      force: true,
      targetPosition: {
        x: 50,
        y: 50,
      },
    });
  }

  async prependNewBlockTo(opcode: string, block: Locator) {
    await this.scrollBlockIntoView(block);

    await this.getBlockInToolbox(opcode).dragTo(block, {
      force: true,
      targetPosition: {
        x: 50,
        y: 0,
      },
    });
  }

  async countBlocksInSubStack(stack: Locator) {
    return stack.evaluate(
      (el, isScratchBlock) => el.querySelectorAll(isScratchBlock).length,
      isScratchBlock,
    );
  }

  async countBlocksInParentStack(stack: Locator) {
    return stack.evaluate(
      (el, { isScratchBlock, isVisualTopOfStack }) =>
        // find the closest parent block in the same block stack
        // which itself is not a child of another block, i.e.
        // the visual top of the stack.
        // next, query all children and count the number of draggable blocks.
        // note that we first do .parentElement because querySelectorAll
        // does not consider the element it is executed on
        el
          .closest(isVisualTopOfStack)
          ?.parentElement?.querySelectorAll(isScratchBlock).length ?? 0,
      { isVisualTopOfStack, isScratchBlock },
    );
  }

  resetZoom() {
    return this.zoomResetButton.click();
  }
}
