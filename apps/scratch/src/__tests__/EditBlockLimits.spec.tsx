import { test, expect } from "playwright-test-coverage";
import {
  defineCustomMessageEvent,
  MockMessageEvent,
} from "./mock-message-event";
import { TestTaskPage } from "./page-objects/test-task";
import { EditTaskPage } from "./page-objects/edit-task";
import { ScratchEditorPage } from "./page-objects/scratch-editor";

declare global {
  interface Window {
    // we store posted messages on the window object instead of actually posting so we can assert on them
    postedMessages: { message: unknown; options: unknown }[];
    MockMessageEvent: typeof MockMessageEvent;
  }
}

// The test task allows 7 motion_movesteps, 2 motion_turnright and any number of motion_goto,
// and does not list motion_turnleft.
test.describe("/edit block limits", () => {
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

    await page.goto(`${baseURL!}/edit`);

    await page.waitForSelector(ScratchEditorPage.zoomResetButtonSelector);

    // Hide nextjs portal elements that interfere with visual tests that are shown in development mode
    await page.addStyleTag({ content: "nextjs-portal { display: none; }" });
  });

  test("keeps the label of a limited block when the editor adds it", async ({
    page: pwPage,
  }) => {
    const { page, task } = await TestTaskPage.load(pwPage);

    const { moveSteps } = page.enabledBlockConfigButtons;

    await expect(moveSteps).toHaveText("7");

    await page.appendNewBlockTo(
      "motion_movesteps",
      page.taskBlocks.catActor.editableBlock,
    );

    await expect(page.blocksOfCurrentTarget).toHaveCount(
      task.blocksOfMainTarget + 1,
    );

    // the editor sets the limit, so adding blocks does not use it up
    await expect(moveSteps).toHaveText("7");
  });

  test("lets the editor use a block that students may not use", async ({
    page: pwPage,
  }) => {
    const { page, task } = await TestTaskPage.load(pwPage);

    const { turnLeft } = page.disabledBlockConfigButtons;

    await expect(turnLeft).toHaveText("0");
    await expect(page.getBlockInToolbox("motion_turnleft")).not.toHaveClass(
      /non-interactive/,
    );

    await page.appendNewBlockTo(
      "motion_turnleft",
      page.taskBlocks.catActor.editableBlock,
    );

    await expect(page.blocksOfCurrentTarget).toHaveCount(
      task.blocksOfMainTarget + 1,
    );
  });

  test("shows the limit of the loaded task when the block config is opened", async ({
    page: pwPage,
  }) => {
    const editPage = await EditTaskPage.load(pwPage);
    const { page } = await TestTaskPage.load(pwPage);

    const { canBeUsedCheckbox, hasBlockLimitCheckbox, blockLimitInput } =
      editPage.blockConfigFormElements;

    // a limited block
    await page.openBlockConfig("motion_movesteps");

    await expect(canBeUsedCheckbox).toBeChecked();
    await expect(hasBlockLimitCheckbox).toBeChecked();
    await expect(blockLimitInput).toHaveValue("7");

    await editPage.blockConfigFormElements.submit();

    // an unlimited block
    await page.openBlockConfig("motion_goto");

    await expect(canBeUsedCheckbox).toBeChecked();
    await expect(hasBlockLimitCheckbox).not.toBeChecked();
  });
});
