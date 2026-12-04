/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { expect, Locator, Page } from "playwright/test";
import { TestTask } from "../tasks";
import { ScratchEditorPage } from "./scratch-editor";
import { TestTaskPage } from "./test-task";

/**
 * The gestures of a student that the app reports to the platform as activities, on the test task.
 * The block ids of the task are those of `TestTaskPage`; tests read an id from the block
 * (`idOf`) when they need it in a payload.
 */
export class ActivityPage extends ScratchEditorPage {
  private constructor(page: Page) {
    super(page);
  }

  get comments() {
    return this.page.locator("textarea.scratchCommentTextarea");
  }

  get turboModeLabel() {
    return this.page.getByText("Turbo Mode");
  }

  private get menuItems() {
    return this.page.locator(".goog-menuitem");
  }

  /** The id of a block in the workspace. */
  async idOf(block: Locator) {
    return (await block.getAttribute("data-id"))!;
  }

  /** The outline of the block itself. The box of a block also covers the blocks below it. */
  outlineOf(block: Locator) {
    return block.locator(".blocklyPath").first();
  }

  /** The first field of a block: a number or a dropdown. */
  fieldOf(block: Locator) {
    return block.locator("g.blocklyEditableText").first();
  }

  /** The id of the block that holds the dropdown of a block (a shadow block inside it). */
  async dropdownIdOf(block: Locator) {
    return (await block
      .locator("g[data-argument-type='dropdown']")
      .first()
      .getAttribute("data-id"))!;
  }

  /** Drags a block, with the blocks below it, by its own outline to a free place of the workspace. */
  async dragToFreePlace(
    block: Locator,
    fromBottomRight: { x: number; y: number } = { x: 150, y: 150 },
  ) {
    await this.scrollBlockIntoView(block);

    const canvas = (await this.blockCanvas.boundingBox())!;

    await this.outlineOf(block).dragTo(this.blockCanvas, {
      force: true,
      targetPosition: {
        x: canvas.width - fromBottomRight.x,
        y: canvas.height - fromBottomRight.y,
      },
    });
  }

  /** Drags a block, with the blocks below it, by its own outline onto the toolbox, which deletes it. */
  async dragToToolbox(block: Locator) {
    await this.scrollBlockIntoView(block);

    await this.outlineOf(block).dragTo(this.toolbox, { force: true });
  }

  /** Drags a block onto the bottom of another one, so that it is connected below it. */
  async dragBelow(block: Locator, target: Locator) {
    await this.scrollBlockIntoView(block);

    await block.dragTo(target, {
      force: true,
      targetPosition: { x: 50, y: 50 },
    });
  }

  /** Drops a new block into the body of a C-shaped block (repeat) that has no block in it. */
  async dropNewBlockIntoBodyOf(opcode: string, cBlock: Locator) {
    await this.getBlockInToolbox(opcode).dragTo(cBlock, {
      force: true,
      // the body starts below the header of the C block and is indented
      targetPosition: { x: 68, y: 68 },
    });
  }

  /** Opens the dropdown of a block and chooses the entry with the given text. */
  async chooseInDropdown(block: Locator, entry: string) {
    await this.fieldOf(block).click({ force: true });
    await this.page
      .locator(".blocklyDropDownDiv .goog-menuitem", { hasText: entry })
      .click();
  }

  /**
   * Replaces the number in the first field of a block, one key after the other as a person types. The
   * editor reports keys that arrive in the same tick as one change, so the pause decides what is reported.
   */
  async typeNumber(block: Locator, value: string) {
    await this.scrollBlockIntoView(block);
    await this.fieldOf(block).click();
    await expect(this.page.locator("input.blocklyHtmlInput")).toHaveCount(1);
    await this.page.keyboard.type(value, { delay: 100 });
    await this.page.keyboard.press("Enter");
  }

  /** Selects a block as a press on it does, without dragging it. */
  async selectBlock(block: Locator) {
    await this.outlineOf(block).dispatchEvent("mousedown", {
      button: 0,
      buttons: 1,
    });
    await this.page.locator("body").dispatchEvent("mouseup", {
      button: 0,
      buttons: 0,
    });

    await expect(block).toHaveClass(/blocklySelected/);
  }

  pressDelete() {
    return this.page.keyboard.press("Delete");
  }

  undo() {
    return this.page.keyboard.press("ControlOrMeta+Z");
  }

  async addCommentToWorkspace() {
    const canvas = (await this.blockCanvas.boundingBox())!;

    // an empty place of the workspace
    await this.blockCanvas.click({
      button: "right",
      position: { x: canvas.width - 80, y: canvas.height - 80 },
    });
    await this.menuItems.filter({ hasText: "Add Comment" }).click();
  }

  async addCommentTo(block: Locator) {
    await this.scrollBlockIntoView(block);
    await this.outlineOf(block).click({ button: "right", force: true });
    await this.menuItems.filter({ hasText: "Add Comment" }).click();
  }

  selectSprite(name: string) {
    return this.getSpriteSelectorItem(name).click();
  }

  /** A shift-click on the green flag switches the turbo mode and does not start the project. */
  shiftClickGreenFlag() {
    return this.page
      .getByTestId("stage-controls")
      .locator("img:first-child")
      .click({ modifiers: ["Shift"] });
  }

  /**
   * Stops the timers of the page: from now on time only passes in `letTimePass`. The app waits a
   * second before it reports a changed field, so tests of that wait decide themselves when the
   * second is over.
   */
  async stopTime() {
    await this.page.clock.install({ time: new Date("2024-01-01T10:00:00") });
    await this.page.clock.pauseAt(new Date("2024-01-01T11:00:00"));
  }

  letTimePass(milliseconds: number) {
    return this.page.clock.runFor(milliseconds);
  }

  static attach(pwPage: Page) {
    return new ActivityPage(pwPage);
  }

  static async load(pwPage: Page): Promise<{
    page: ActivityPage;
    task: TestTask;
    taskBlocks: TestTaskPage["taskBlocks"]["catActor"];
  }> {
    const { page: testTaskPage, task } = await TestTaskPage.load(pwPage);

    return {
      page: new ActivityPage(pwPage),
      task,
      taskBlocks: testTaskPage.taskBlocks.catActor,
    };
  }
}
