import { test, expect } from "playwright-test-coverage";
import {
  defineCustomMessageEvent,
  MockMessageEvent,
} from "./mock-message-event";
import { TestTaskPage } from "./page-objects/test-task";
import { ScratchEditorPage } from "./page-objects/scratch-editor";

declare global {
  interface Window {
    // we store posted messages on the window object instead of actually posting so we can assert on them
    postedMessages: { message: unknown; options: unknown }[];
    MockMessageEvent: typeof MockMessageEvent;
  }
}

// The test task allows 7 motion_movesteps, 2 motion_turnright and any number of motion_goto,
// and does not list motion_turnleft. Its task blocks are not counted.
test.describe("/solve block limits", () => {
  test.beforeEach(async ({ page, baseURL }) => {
    await defineCustomMessageEvent(page);

    await page.addInitScript(() => {
      window.postedMessages = [];

      // @ts-expect-error - we mock the parent window
      window.parent = {
        postMessage: (message, options) => {
          window.postedMessages.push({ message, options });
        },
      };
    });

    await page.goto(`${baseURL!}/solve`);

    await page.waitForSelector(ScratchEditorPage.zoomResetButtonSelector);

    // Hide nextjs portal elements that interfere with visual tests that are shown in development mode
    await page.addStyleTag({ content: "nextjs-portal { display: none; }" });
  });

  test("disables the block of a type whose limit is used up", async ({
    page: pwPage,
  }) => {
    const { page } = await TestTaskPage.load(pwPage);

    const { turnRight } = page.enabledBlockConfigButtons;
    const turnRightInToolbox = page.getBlockInToolbox("motion_turnright");

    await expect(turnRight).toHaveText("2");
    await expect(turnRight).toHaveClass(/enabled-block-button/);
    await expect(turnRightInToolbox).not.toHaveClass(/non-interactive/);

    for (let i = 0; i < 2; i++) {
      await page.appendNewBlockTo(
        "motion_turnright",
        page.taskBlocks.catActor.editableBlock,
      );
    }

    await expect(turnRight).toHaveText("0");
    await expect(turnRight).toHaveClass(/disabled-block-button/);
    await expect(turnRightInToolbox).toHaveClass(/non-interactive/);
  });

  test("gives back every block of a deleted stack", async ({
    page: pwPage,
  }) => {
    const { page, task } = await TestTaskPage.load(pwPage);

    const { moveSteps } = page.enabledBlockConfigButtons;

    // a stack of three movesteps
    const stack = await page.createNewStack("motion_movesteps");
    await page.appendNewBlockToBottomOfStack("motion_movesteps", stack);
    await page.appendNewBlockToBottomOfStack("motion_movesteps", stack);

    await expect(page.blocksOfCurrentTarget).toHaveCount(
      task.blocksOfMainTarget + 3,
    );
    await expect(moveSteps).toHaveText("4");

    // grab the top block by its own outline: the centre of the whole stack is on its middle block
    await page.removeBlock(stack.locator(".blocklyPath").first());

    await expect(page.blocksOfCurrentTarget).toHaveCount(
      task.blocksOfMainTarget,
    );
    await expect(moveSteps).toHaveText("7");
  });

  test("rejects a pasted stack with two blocks of a type that has one left", async ({
    page: pwPage,
  }) => {
    const { page } = await TestTaskPage.load(pwPage);

    const { moveSteps } = page.enabledBlockConfigButtons;

    // a stack of two movesteps, and four more, which leaves one of seven
    const stack = await page.createNewStack("motion_movesteps");
    await page.appendNewBlockToBottomOfStack("motion_movesteps", stack);

    for (let i = 0; i < 4; i++) {
      await page.appendNewBlockTo(
        "motion_movesteps",
        page.taskBlocks.catActor.editableBlock,
      );
    }

    await expect(moveSteps).toHaveText("1");

    const blockCountBeforePaste = await page.blocksOfCurrentTarget.count();

    await page.copyStack(stack);
    await page.pasteStack();

    // the stack is refused as a whole, not one block of it
    await expect(page.blocksOfCurrentTarget).toHaveCount(blockCountBeforePaste);
    await expect(moveSteps).toHaveText("1");
  });

  test("counts the blocks of all sprites when another sprite is selected", async ({
    page: pwPage,
  }) => {
    const { page } = await TestTaskPage.load(pwPage);

    const { moveSteps } = page.enabledBlockConfigButtons;

    await page.appendNewBlockTo(
      "motion_movesteps",
      page.taskBlocks.catActor.editableBlock,
    );
    await expect(moveSteps).toHaveText("6");

    await page.getSpriteSelectorItem("Sprite2").click();

    // Sprite2 has no blocks (its empty workspace is shown now), but the limit is for the whole task
    await expect(page.blocksOfCurrentTarget).toHaveCount(0);
    await expect(moveSteps).toHaveText("6");
  });

  test("keeps the number of blocks left when the language changes", async ({
    page: pwPage,
  }) => {
    const { page } = await TestTaskPage.load(pwPage);

    const { moveSteps } = page.enabledBlockConfigButtons;

    await page.appendNewBlockTo(
      "motion_movesteps",
      page.taskBlocks.catActor.editableBlock,
    );
    await expect(moveSteps).toHaveText("6");

    await pwPage.evaluate(() => {
      const event = new window.MockMessageEvent(window.parent, {
        id: 51,
        method: "setLocale",
        params: "fr",
      });

      window.dispatchEvent(event);
    });

    // the locale switch applied to the UI...
    await expect(page.stage).toContainText("Scène");

    // ...and the added block is still counted
    await expect(moveSteps).toHaveText("6");
  });

  test("gives a block back when its addition is undone and takes it again when redone", async ({
    page: pwPage,
  }) => {
    const { page, task } = await TestTaskPage.load(pwPage);

    const { moveSteps } = page.enabledBlockConfigButtons;

    await page.appendNewBlockTo(
      "motion_movesteps",
      page.taskBlocks.catActor.editableBlock,
    );
    await expect(page.blocksOfCurrentTarget).toHaveCount(
      task.blocksOfMainTarget + 1,
    );
    await expect(moveSteps).toHaveText("6");

    await pwPage.keyboard.press("ControlOrMeta+Z");
    await expect(page.blocksOfCurrentTarget).toHaveCount(
      task.blocksOfMainTarget,
    );
    await expect(moveSteps).toHaveText("7");

    // redo only once the undo has been applied to the workspace
    await pwPage.keyboard.press("ControlOrMeta+Shift+Z");
    await expect(page.blocksOfCurrentTarget).toHaveCount(
      task.blocksOfMainTarget + 1,
    );
    await expect(moveSteps).toHaveText("6");
  });
});
