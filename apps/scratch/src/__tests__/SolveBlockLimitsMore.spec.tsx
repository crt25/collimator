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

// The test task allows 7 motion_movesteps, 2 motion_turnright and any number of motion_goto, and does not
// list the blocks of its appendable stack (pointindirection, glidesecstoxy, repeat, gotoxy).
test.describe("/solve block limits scenarios", () => {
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

  test("does not copy a block to another sprite when its limit is used up", async ({
    page: pwPage,
  }) => {
    const { page } = await TestTaskPage.load(pwPage);
    const turnRight = page.enabledBlockConfigButtons.turnRight;

    await expect(turnRight).toHaveText("2");
    await page.appendNewBlockTo(
      "motion_turnright",
      page.taskBlocks.catActor.editableBlock,
    );
    await expect(turnRight).toHaveText("1");

    // one block is left: the copy to Sprite2 is accepted
    const added = page.blocksOfCurrentTarget.last();
    await page.dragBlockToSprite(added, "Sprite2");
    await expect(turnRight).toHaveText("0");

    // none is left: a second copy is refused
    await page.dragBlockToSprite(page.blocksOfCurrentTarget.last(), "Sprite2");
    await expect(turnRight).toHaveText("0");

    // Sprite2 holds the one copy and not two
    await page.getSpriteSelectorItem("Sprite2").click();
    await expect(page.blocksOfCurrentTarget).toHaveCount(1);
  });

  test("rejects a pasted stack with blocks the task does not list, and accepts one it does", async ({
    page: pwPage,
  }) => {
    const { page, task } = await TestTaskPage.load(pwPage);
    const { visualTopOfEditableStack, visualTopOfAppendableStack } =
      page.taskBlocks.catActor;

    // a stack of listed blocks (movesteps, turnright) can be pasted
    await page.copyStack(visualTopOfEditableStack);
    await page.pasteStack();
    await expect(page.blocksOfCurrentTarget).toHaveCount(
      task.blocksOfMainTarget + 2,
    );

    // the appendable stack holds blocks the task does not list: its copy is refused
    await page.copyStack(visualTopOfAppendableStack);
    await page.pasteStack();
    await expect(page.blocksOfCurrentTarget).toHaveCount(
      task.blocksOfMainTarget + 2,
    );
  });

  test("counts a block dragged from the toolbox onto another sprite once", async ({
    page: pwPage,
  }) => {
    const { page } = await TestTaskPage.load(pwPage);
    const moveSteps = page.enabledBlockConfigButtons.moveSteps;

    await expect(moveSteps).toHaveText("7");

    // the block goes straight to the sprite in the sprite pane, without being dropped in the workspace
    const block = page.getBlockInToolbox("motion_movesteps");
    const sprite = page.getSpriteSelectorItem("Sprite2");
    const box = (await block.boundingBox())!;

    await pwPage.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await pwPage.mouse.down();
    await pwPage.mouse.move(box.x + 100, box.y + 100, { steps: 5 });
    await sprite.hover({ force: true });
    await pwPage.mouse.up();

    await expect(moveSteps).toHaveText("6");
  });

  test("does not open the block config for students", async ({
    page: pwPage,
  }) => {
    const { page } = await TestTaskPage.load(pwPage);

    await page.openBlockConfig("motion_movesteps", { force: true });

    await expect(page.blockConfigForm).toHaveCount(0);
  });
});
