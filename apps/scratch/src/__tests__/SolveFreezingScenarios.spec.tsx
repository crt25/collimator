import { test, expect } from "playwright-test-coverage";
import {
  defineCustomMessageEvent,
  MockMessageEvent,
} from "./mock-message-event";
import { AssertionVariantTaskPage } from "./page-objects/assertion-variant-task";
import { TestTaskPage } from "./page-objects/test-task";
import { ScratchEditorPage } from "./page-objects/scratch-editor";
import assertionVariants from "./tasks/assertion-variants";
import type { Locator } from "playwright/test";

declare global {
  interface Window {
    // we store posted messages on the window object instead of actually posting so we can assert on them
    postedMessages: { message: unknown; options: unknown }[];
    MockMessageEvent: typeof MockMessageEvent;
  }
}

test.describe("/solve block freezing scenarios", () => {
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

  test("cannot insert a block between two blocks of an appendable stack", async ({
    page: pwPage,
  }) => {
    const { page } = await TestTaskPage.load(pwPage);
    const { visualTopOfAppendableStack, visualTopOfEditableStack } =
      page.taskBlocks.catActor;

    const blocksInStack = await page.countBlocksInSubStack(
      visualTopOfAppendableStack,
    );

    // the second block of the stack: dropping on it connects the new block below it, between two blocks
    const secondBlock = visualTopOfAppendableStack
      .locator("g.blocklyDraggable[data-id]")
      .first();
    await page.appendNewBlockTo("motion_movesteps", secondBlock);

    await expect
      .poll(() => page.countBlocksInSubStack(visualTopOfAppendableStack))
      .toBe(blocksInStack);

    // the same drag connects a block to the editable stack
    const blocksInEditableStack = await page.countBlocksInSubStack(
      visualTopOfEditableStack,
    );

    await page.appendNewBlockTo(
      "motion_movesteps",
      page.taskBlocks.catActor.editableBlock,
    );

    await expect
      .poll(() => page.countBlocksInSubStack(visualTopOfEditableStack))
      .toBe(blocksInEditableStack + 1);
  });

  // Known quirk: the docs of the scratch app say a student may add blocks to a C block of an appendable
  // stack, also one that already has blocks in its body. The patched scratch-blocks only allows an
  // empty connection, so a block dropped in front of the block in the body is not connected.
  test("cannot insert a block in front of the block in the body of a repeat of an appendable stack", async ({
    page: pwPage,
  }) => {
    const page = await AssertionVariantTaskPage.load(
      pwPage,
      assertionVariants.cBody,
    );
    const repeat = pwPage.locator("[data-id='repeatBlock']");
    const inner = pwPage.locator("[data-id='innerBlock']");

    const blocksInRepeat = await page.countBlocksInSubStack(repeat);

    await page.prependNewBlockTo("motion_movesteps", inner);

    await expect
      .poll(() => page.countBlocksInSubStack(repeat))
      .toBe(blocksInRepeat);
  });

  test("cannot change the number in a block of a frozen or an appendable stack, but can in an editable one", async ({
    page: pwPage,
  }) => {
    const { page } = await TestTaskPage.load(pwPage);
    const {
      visualTopOfEditableStack,
      topOfFrozenStack,
      visualTopOfAppendableStack,
    } = page.taskBlocks.catActor;

    // the first number field of each stack; the editor opens as an html input when one can be edited
    const fieldOf = (stack: Locator): Locator =>
      stack.locator("g.blocklyEditableText").first();
    const editor = pwPage.locator("input.blocklyHtmlInput");

    for (const stack of [topOfFrozenStack, visualTopOfAppendableStack]) {
      await page.scrollBlockIntoView(stack);
      await fieldOf(stack).click({ force: true });
      await expect(editor).toHaveCount(0);
    }

    await page.scrollBlockIntoView(visualTopOfEditableStack);
    await fieldOf(visualTopOfEditableStack).click();
    await expect(editor).toHaveCount(1);
  });

  test("shows the duplicate menu item of a block as disabled for students", async ({
    page: pwPage,
  }) => {
    const { page } = await TestTaskPage.load(pwPage);
    const items = pwPage.locator(".goog-menuitem");

    await page.scrollBlockIntoView(
      page.taskBlocks.catActor.visualTopOfEditableStack,
    );
    await page.taskBlocks.catActor.visualTopOfEditableStack
      .locator(".blocklyPath")
      .first()
      .click({ button: "right", force: true });

    // the menu of the block is open, and the item to duplicate it cannot be used
    await expect(items.filter({ hasText: "Delete" }).first()).toBeVisible();
    await expect(items.filter({ hasText: "Duplicate" }).first()).toHaveClass(
      /goog-menuitem-disabled/,
    );
  });

  test("keeps the task blocks when a student deletes every block from the workspace menu", async ({
    page: pwPage,
  }) => {
    const { page, task } = await TestTaskPage.load(pwPage);
    pwPage.on("dialog", (dialog) => dialog.accept());

    // an empty place of the workspace
    const canvas = (await page.blockCanvas.boundingBox())!;
    await page.blockCanvas.click({
      button: "right",
      position: { x: canvas.width - 80, y: canvas.height - 80 },
    });
    await pwPage
      .locator(".goog-menuitem", { hasText: /Delete \d+ Blocks/ })
      .click();

    await expect(page.blocksOfCurrentTarget).toHaveCount(
      task.blocksOfMainTarget,
    );
  });
});
