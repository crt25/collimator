import { test, expect } from "playwright-test-coverage";
import {
  defineCustomMessageEvent,
  MockMessageEvent,
} from "./mock-message-event";
import { isTopOfItsStack } from "./freezing-helpers";
import { TestTaskPage } from "./page-objects/test-task";
import { ScratchEditorPage } from "./page-objects/scratch-editor";
import { sendRpc } from "./rpc-helpers";

declare global {
  interface Window {
    // we store posted messages on the window object instead of actually posting so we can assert on them
    postedMessages: { message: unknown; options: unknown }[];
    MockMessageEvent: typeof MockMessageEvent;
  }
}

// The test task has three stacks in Sprite1: an editable one, a frozen one and an appendable one.
// Sprite2 has no blocks. A block that cannot be added stays loose in the workspace, so the number
// of blocks in the workspace is no measure: a stack takes a block when the block is connected to it.
// A "cannot" test also does the same kind of drag on the editable stack, so it cannot pass just
// because the drag did nothing.
test.describe("/solve block freezing", () => {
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

  test("cannot add blocks to a frozen stack", async ({ page: pwPage }) => {
    const { page } = await TestTaskPage.load(pwPage);
    const { topOfFrozenStack, frozenBlock, editableBlock } =
      page.taskBlocks.catActor;

    const blocksInFrozenStack =
      await page.countBlocksInSubStack(topOfFrozenStack);

    await page.prependNewBlockTo("motion_movesteps", topOfFrozenStack);
    await page.appendNewBlockTo("motion_movesteps", topOfFrozenStack);
    await page.appendNewBlockTo("motion_movesteps", frozenBlock);

    // nothing is connected to the stack: it keeps its top and its blocks
    expect(await isTopOfItsStack(topOfFrozenStack)).toBe(true);
    await expect
      .poll(() => page.countBlocksInSubStack(topOfFrozenStack))
      .toBe(blocksInFrozenStack);

    // the same drag connects a block to the editable stack
    const blocksInEditableStack = await page.countBlocksInSubStack(
      page.taskBlocks.catActor.visualTopOfEditableStack,
    );

    await page.appendNewBlockTo("motion_movesteps", editableBlock);

    await expect
      .poll(() =>
        page.countBlocksInSubStack(
          page.taskBlocks.catActor.visualTopOfEditableStack,
        ),
      )
      .toBe(blocksInEditableStack + 1);
  });

  test("cannot prepend to an appendable stack", async ({ page: pwPage }) => {
    const { page } = await TestTaskPage.load(pwPage);
    const { visualTopOfAppendableStack, visualTopOfEditableStack } =
      page.taskBlocks.catActor;

    await page.prependNewBlockTo(
      "motion_movesteps",
      visualTopOfAppendableStack,
    );

    // no block was connected above it
    await expect
      .poll(() => isTopOfItsStack(visualTopOfAppendableStack))
      .toBe(true);

    // the same drag connects a block above the editable stack
    await page.prependNewBlockTo("motion_movesteps", visualTopOfEditableStack);

    await expect
      .poll(() => isTopOfItsStack(visualTopOfEditableStack))
      .toBe(false);
  });

  test("can prepend a block to an editable stack", async ({ page: pwPage }) => {
    const { page } = await TestTaskPage.load(pwPage);
    const { visualTopOfEditableStack } = page.taskBlocks.catActor;

    expect(await isTopOfItsStack(visualTopOfEditableStack)).toBe(true);

    await page.prependNewBlockTo("motion_movesteps", visualTopOfEditableStack);

    await expect
      .poll(() => isTopOfItsStack(visualTopOfEditableStack))
      .toBe(false);
  });

  test("shows the freeze button to students only on the appendable stack", async ({
    page: pwPage,
  }) => {
    const { page } = await TestTaskPage.load(pwPage);
    const {
      visualTopOfEditableStack,
      topOfFrozenStack,
      visualTopOfAppendableStack,
    } = page.taskBlocks.catActor;

    const appendableButton = page.getBlockFreezeButton(
      visualTopOfAppendableStack,
    );

    await expect(appendableButton).toBeVisible();
    await expect(appendableButton).toHaveText("+");
    await expect(
      page.getBlockFreezeButton(visualTopOfEditableStack),
    ).not.toBeVisible();
    await expect(page.getBlockFreezeButton(topOfFrozenStack)).not.toBeVisible();

    // students cannot change the state
    await appendableButton.click({ force: true });

    await expect(appendableButton).toHaveText("+");
  });

  test("cannot delete a block of an editable task stack", async ({
    page: pwPage,
  }) => {
    const { page, task } = await TestTaskPage.load(pwPage);
    const { editableBlock } = page.taskBlocks.catActor;

    // a block added by the student can be deleted
    await page.appendNewBlockTo("motion_movesteps", editableBlock);
    await expect(page.blocksOfCurrentTarget).toHaveCount(
      task.blocksOfMainTarget + 1,
    );

    await page.removeBlock(page.blocksOfCurrentTarget.last());
    await expect(page.blocksOfCurrentTarget).toHaveCount(
      task.blocksOfMainTarget,
    );

    // but a task block cannot, even in a stack the teacher left editable
    await page.removeBlock(editableBlock);

    await expect(editableBlock).toHaveCount(1);
    await expect(page.blocksOfCurrentTarget).toHaveCount(
      task.blocksOfMainTarget,
    );
  });

  test("keeps frozen and appendable stacks closed after another sprite was selected", async ({
    page: pwPage,
  }) => {
    const { page } = await TestTaskPage.load(pwPage);
    const {
      topOfFrozenStack,
      visualTopOfAppendableStack,
      visualTopOfEditableStack,
    } = page.taskBlocks.catActor;

    await page.getSpriteSelectorItem("Sprite2").click();
    await page.getSpriteSelectorItem("Sprite1").click();

    await expect(topOfFrozenStack).toHaveCount(1);

    await page.prependNewBlockTo("motion_movesteps", topOfFrozenStack);
    await page.prependNewBlockTo(
      "motion_movesteps",
      visualTopOfAppendableStack,
    );

    await expect.poll(() => isTopOfItsStack(topOfFrozenStack)).toBe(true);
    await expect
      .poll(() => isTopOfItsStack(visualTopOfAppendableStack))
      .toBe(true);

    // the same drag connects a block above the editable stack
    await page.prependNewBlockTo("motion_movesteps", visualTopOfEditableStack);

    await expect
      .poll(() => isTopOfItsStack(visualTopOfEditableStack))
      .toBe(false);
  });

  test("lets the student delete a block added to an appendable stack", async ({
    page: pwPage,
  }) => {
    const { page, task } = await TestTaskPage.load(pwPage);
    const { visualTopOfAppendableStack, visualBottomOfAppendableStack } =
      page.taskBlocks.catActor;

    await page.appendNewBlockTo(
      "motion_movesteps",
      visualBottomOfAppendableStack,
    );
    await expect(page.blocksOfCurrentTarget).toHaveCount(
      task.blocksOfMainTarget + 1,
    );

    // the added block is the last block of the appendable stack
    await page.removeBlock(
      visualTopOfAppendableStack.locator("g.blocklyDraggable[data-id]").last(),
    );

    await expect(page.blocksOfCurrentTarget).toHaveCount(
      task.blocksOfMainTarget,
    );
  });

  test("lets the student delete a block added to an appendable stack after the toolbox was refreshed", async ({
    page: pwPage,
  }) => {
    const { page, task } = await TestTaskPage.load(pwPage);
    const { visualTopOfAppendableStack, visualBottomOfAppendableStack } =
      page.taskBlocks.catActor;

    await page.appendNewBlockTo(
      "motion_movesteps",
      visualBottomOfAppendableStack,
    );
    await expect(page.blocksOfCurrentTarget).toHaveCount(
      task.blocksOfMainTarget + 1,
    );

    // the new block is part of the appendable stack
    await expect(
      visualTopOfAppendableStack.locator("g.blocklyDraggable[data-id]"),
    ).toHaveCount(4);

    // the editor tells the VM about the dropped block one tick later; a rebuild before that would
    // leave the block outside the stack
    await pwPage.evaluate(
      () => new Promise((resolve) => setTimeout(resolve, 0)),
    );

    // changing the language rebuilds the toolbox and marks the blocks of the stacks again
    await pwPage.evaluate(() => {
      const event = new window.MockMessageEvent(window.parent, {
        id: 52,
        method: "setLocale",
        params: "fr",
      });

      window.dispatchEvent(event);
    });
    await expect(page.stage).toContainText("Scène");
    await expect(page.blocksOfCurrentTarget).toHaveCount(
      task.blocksOfMainTarget + 1,
    );

    await page.removeBlock(
      visualTopOfAppendableStack.locator("g.blocklyDraggable[data-id]").last(),
    );

    await expect(page.blocksOfCurrentTarget).toHaveCount(
      task.blocksOfMainTarget,
    );
  });

  // The app loads the project again when the platform fetches the submission, and the blocks of
  // the stacks are marked again. After a language change the editor is mounted anew, so its
  // listeners for a loaded project run in another order than at the start.
  test("lets the student delete a block added to an appendable stack after a language change and a fetched submission", async ({
    page: pwPage,
  }) => {
    const { page, task } = await TestTaskPage.load(pwPage);
    const { visualTopOfAppendableStack, visualBottomOfAppendableStack } =
      page.taskBlocks.catActor;

    await pwPage.evaluate(() => {
      const event = new window.MockMessageEvent(window.parent, {
        id: 52,
        method: "setLocale",
        params: "fr",
      });

      window.dispatchEvent(event);
    });
    await expect(page.stage).toContainText("Scène");
    await expect(page.blocksOfCurrentTarget).toHaveCount(
      task.blocksOfMainTarget,
    );

    await page.appendNewBlockTo(
      "motion_movesteps",
      visualBottomOfAppendableStack,
    );
    await expect(
      visualTopOfAppendableStack.locator("g.blocklyDraggable[data-id]"),
    ).toHaveCount(4);

    // the editor tells the VM about the dropped block one tick later
    await pwPage.evaluate(
      () => new Promise((resolve) => setTimeout(resolve, 0)),
    );

    const response = await sendRpc(pwPage, { id: 53, method: "getSubmission" });
    expect(response.error).toBeUndefined();
    await expect(
      visualTopOfAppendableStack.locator("g.blocklyDraggable[data-id]"),
    ).toHaveCount(4);

    // the added block is the last block of the appendable stack
    await page.removeBlock(
      visualTopOfAppendableStack.locator("g.blocklyDraggable[data-id]").last(),
    );
    await expect(page.blocksOfCurrentTarget).toHaveCount(
      task.blocksOfMainTarget,
    );

    // the task blocks of the stack stay closed
    await page.removeBlock(
      visualTopOfAppendableStack.locator("g.blocklyDraggable[data-id]").last(),
    );
    await expect(page.blocksOfCurrentTarget).toHaveCount(
      task.blocksOfMainTarget,
    );
  });
});
