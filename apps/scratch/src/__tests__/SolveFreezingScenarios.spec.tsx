import { test, expect } from "playwright-test-coverage";
import {
  defineCustomMessageEvent,
  MockMessageEvent,
} from "./mock-message-event";
import { AssertionVariantTaskPage } from "./page-objects/assertion-variant-task";
import { RpcPage } from "./page-objects/rpc-page";
import { TestTaskPage } from "./page-objects/test-task";
import { ScratchEditorPage } from "./page-objects/scratch-editor";
import { sendRpc, sendSubmission, sendTask } from "./rpc-helpers";
import tasks from "./tasks";
import assertionVariants from "./tasks/assertion-variants";
import { changedTask } from "./tasks/task-builders";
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

  // A project file stores the reporter of a variable without an id, so it gets a new one at every
  // load. Only the block that holds it tells that it came with the task.
  test("keeps a variable of the task in a slot of a frozen and of an appendable stack closed", async ({
    page: pwPage,
  }) => {
    const topOfFrozenStack = "*t~VMcxLD[(lt8Ja;s#-";
    const topOfAppendableStack = "iY}I[=PNCjG}GzJS1G/X";
    const variable = [12, "my variable", "`jEk@4|i[#Fk?(8x)AV.-my variable"];
    let projectJson = "";

    const task = changedTask(tasks.testTask, {
      project: (project) => {
        const sprite = project.targets.find(
          (target) => target.name === "Sprite1",
        )!;
        const blocks = sprite.blocks as Record<
          string,
          { inputs: Record<string, unknown> }
        >;

        blocks[topOfFrozenStack].inputs.SECS = [3, variable, [4, "1"]];
        blocks[topOfAppendableStack].inputs.DIRECTION = [
          3,
          variable,
          [8, "90"],
        ];
        projectJson = JSON.stringify(project);
      },
    });
    const page = RpcPage.attach(pwPage);

    const expectVariablesToBeClosed = async (when: string): Promise<void> => {
      for (const [top, state] of [
        [topOfFrozenStack, "frozen"],
        [topOfAppendableStack, "appendable"],
      ]) {
        const reporter = pwPage
          .locator(`[data-id='${top}']`)
          .locator("g.blocklyDraggable[data-id]", { hasText: /my\svariable/ });

        await expect(reporter, when).toHaveClass(
          new RegExp(`frozen-block-${state}`),
        );

        const blocks = await page.blocksOfCurrentTarget.count();
        await page.removeBlock(reporter);

        await expect(reporter, when).toHaveCount(1);
        await expect(page.blocksOfCurrentTarget, when).toHaveCount(blocks);
      }
    };

    const loaded = await sendTask(pwPage, task.file, { id: 60 });
    expect(loaded.error).toBeUndefined();
    await page.resetZoom();
    await expectVariablesToBeClosed("when the task is loaded");

    const reopened = await sendSubmission(pwPage, task.file, projectJson, {
      id: 61,
    });
    expect(reopened.error).toBeUndefined();
    await expectVariablesToBeClosed("when the submission is opened again");

    const fetched = await sendRpc(pwPage, { id: 62, method: "getSubmission" });
    expect(fetched.error).toBeUndefined();
    await expectVariablesToBeClosed("after the submission was fetched");
  });
});
