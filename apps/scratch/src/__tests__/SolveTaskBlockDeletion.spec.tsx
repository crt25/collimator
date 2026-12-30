import { test, expect } from "playwright-test-coverage";
import {
  defineCustomMessageEvent,
  MockMessageEvent,
} from "./mock-message-event";
import { dragStackBelow } from "./freezing-helpers";
import { TestTaskPage } from "./page-objects/test-task";
import { ScratchEditorPage } from "./page-objects/scratch-editor";
import { sendRpc, submittedProject } from "./rpc-helpers";
import { loadTask } from "./helpers";
import {
  SolvePage,
  bringIntoView,
  dragIntoBody,
  dragToToolbox,
  waitForTheEditor,
  zoomOutTwice,
} from "./workspace-helpers";
import tasks from "./tasks";
import { changedTask } from "./tasks/task-builders";
import type { Locator, Page } from "playwright/test";

declare global {
  interface Window {
    // we store posted messages on the window object instead of actually posting so we can assert on them
    postedMessages: { message: unknown; options: unknown }[];
    MockMessageEvent: typeof MockMessageEvent;
  }
}

const bugTimeout = { timeout: 5 * 1000 };

/**
 * The block where it lies in the workspace. A deleted block is also drawn fading outside the canvas
 * for a moment, with the same id, so an assertion that a block is still there must not count that.
 */
const inWorkspace = (pwPage: Page, block: Locator): Locator =>
  pwPage.locator("svg.blocklySvg .blocklyBlockCanvas").locator(block);

const blockIds = (page: ScratchEditorPage): Promise<(string | null)[]> =>
  page.blocksOfCurrentTarget.evaluateAll((blocks) =>
    blocks.map((block) => block.getAttribute("data-id")),
  );

/** Runs the action that makes one new block, and returns that block. */
const newBlockOf = async (
  pwPage: Page,
  page: ScratchEditorPage,
  action: () => Promise<unknown>,
): Promise<Locator> => {
  const before = await blockIds(page);

  await action();
  await expect(page.blocksOfCurrentTarget).toHaveCount(before.length + 1);
  await waitForTheEditor(pwPage);

  const id = (await blockIds(page)).find((id) => !before.includes(id));

  return pwPage.locator(`svg.blocklySvg g.blocklyDraggable[data-id='${id!}']`);
};

/** Changing the language rebuilds the toolbox and marks the blocks of the stacks again. */
const rebuildToolbox = async (
  pwPage: Page,
  page: ScratchEditorPage,
): Promise<void> => {
  const response = await sendRpc(pwPage, {
    id: 70,
    method: "setLocale",
    params: "fr",
  });
  expect(response.error).toBeUndefined();
  await expect(page.stage).toContainText("Scène");
};

/** Selects a block the way a click does: scratch-blocks selects on mouse down. */
const select = async (pwPage: Page, block: Locator): Promise<void> => {
  await block
    .locator(".blocklyPath")
    .first()
    .dispatchEvent("mousedown", { button: 0, buttons: 1 });
  await pwPage
    .locator("body")
    .dispatchEvent("mouseup", { button: 0, buttons: 0 });
  await expect(block).toHaveClass(/blocklySelected/);
};

/** The four ways a student has to delete a block. */
const waysToDelete: {
  name: string;
  remove: (
    pwPage: Page,
    page: ScratchEditorPage,
    block: Locator,
  ) => Promise<void>;
}[] = [
  {
    name: "the block menu",
    remove: async (pwPage, page, block): Promise<void> => {
      await bringIntoView(page, block);
      await block
        .locator(".blocklyPath")
        .first()
        .click({ button: "right", position: { x: 6, y: 12 }, force: true });
      await pwPage
        .locator(".goog-menuitem", { hasText: /Delete/ })
        .first()
        .click();
      await waitForTheEditor(pwPage);
    },
  },
  {
    name: "the Delete key",
    remove: async (pwPage, _page, block): Promise<void> => {
      await select(pwPage, block);
      await pwPage.keyboard.press("Delete");
      await waitForTheEditor(pwPage);
    },
  },
  {
    name: "cut",
    remove: async (pwPage, _page, block): Promise<void> => {
      await select(pwPage, block);
      await pwPage.keyboard.press("ControlOrMeta+X");
      await waitForTheEditor(pwPage);
    },
  },
  { name: "a drag to the toolbox", remove: dragToToolbox },
];

/**
 * After the undo of the deletion: the block of the student and the block of the task are both there.
 * Whether the undo brought the block of the task back, or it never left, is not asked.
 */
const expectBothBlocks = async (
  pwPage: Page,
  page: ScratchEditorPage,
  task: { blocksOfMainTarget: number },
  own: Locator,
  taskBlock: Locator,
): Promise<void> => {
  await expect(own).toHaveCount(1);
  await expect(inWorkspace(pwPage, taskBlock)).toHaveCount(1);
  await expect(page.blocksOfCurrentTarget).toHaveCount(
    task.blocksOfMainTarget + 1,
  );
  await waitForTheEditor(pwPage);
};

// The test task has three stacks in Sprite1: an editable one, a frozen one and an appendable one.
// The editable stack is a move block with a turn block below it.
//
// A student cannot delete a block that came with the task, also not in a stack the teacher left
// editable. The known bugs below assert that and are expected to fail until they are fixed. The
// marker comes after the steps that set the test up, so a broken setup is still reported. The
// assertions after it wait less than usual: a test that runs out of time fails despite the marker.
test.describe("/solve deleting blocks of the task with blocks of the student", () => {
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

  // Known bug: the blocks of the task that hang below a block of the student are deleted with it.
  test("keeps the blocks of an editable task stack when the student drags away the block they put on top of it", async ({
    page: pwPage,
  }) => {
    const { page, task } = await TestTaskPage.load(pwPage);
    const { visualTopOfEditableStack, editableBlock } =
      page.taskBlocks.catActor;

    // a block of the task alone stays
    await page.removeBlock(editableBlock);
    await waitForTheEditor(pwPage);
    await expect(inWorkspace(pwPage, editableBlock)).toHaveCount(1);
    await expect(page.blocksOfCurrentTarget).toHaveCount(
      task.blocksOfMainTarget,
    );

    const own = await newBlockOf(pwPage, page, () =>
      page.prependNewBlockTo("motion_movesteps", visualTopOfEditableStack),
    );
    await expect(own.locator(editableBlock)).toHaveCount(1);

    const idOf = (block: Locator): Promise<string> =>
      block.getAttribute("data-id").then((id) => id!);
    const taskBlockIds = [
      await idOf(visualTopOfEditableStack),
      await idOf(editableBlock),
    ];
    const ownId = await idOf(own);

    await dragToToolbox(pwPage, page, own);

    await expect(own).toHaveCount(0);

    test.fail();
    await expect(inWorkspace(pwPage, editableBlock)).toHaveCount(1, bugTimeout);
    await expect(page.blocksOfCurrentTarget).toHaveCount(
      task.blocksOfMainTarget,
      bugTimeout,
    );

    // the submitted project has the blocks of the task, and not the block of the student
    const response = await sendRpc(pwPage, { id: 71, method: "getSubmission" });
    expect(response.error).toBeUndefined();
    const project = await submittedProject(pwPage, 71);
    const submittedIds = Object.keys(
      project.targets.find((target) => target.name === "Sprite1")!.blocks,
    );
    expect(submittedIds).toEqual(expect.arrayContaining(taskBlockIds));
    expect(submittedIds).not.toContain(ownId);
  });

  // Known bug: "delete all blocks" takes the blocks of the task below a block of the student.
  test("keeps the blocks of a task stack when the student deletes all blocks with their own block on top of it", async ({
    page: pwPage,
  }) => {
    pwPage.on("dialog", (dialog) => void dialog.accept());
    const { page, task } = await TestTaskPage.load(pwPage);
    const { visualTopOfEditableStack, editableBlock } =
      page.taskBlocks.catActor;

    // from the menu of the workspace, which is opened on a free place of it
    const deleteAllBlocks = async (): Promise<void> => {
      const drawn = (await inWorkspace(pwPage, editableBlock).elementHandle())!;

      await pwPage
        .locator("svg.blocklySvg .blocklyMainBackground")
        .click({ button: "right", position: { x: 500, y: 60 }, force: true });
      await pwPage
        .locator(".goog-menuitem", { hasText: /Delete/ })
        .first()
        .click();

      // the editor has taken the block of the task out, also when it puts it back afterwards
      await expect
        .poll(() => drawn.evaluate((element) => element.isConnected))
        .toBe(false);
      await waitForTheEditor(pwPage);
    };

    // without a block of the student, the blocks of the task stay
    await deleteAllBlocks();
    await expect(inWorkspace(pwPage, editableBlock)).toHaveCount(1);
    await expect(page.blocksOfCurrentTarget).toHaveCount(
      task.blocksOfMainTarget,
    );

    const own = await newBlockOf(pwPage, page, () =>
      page.prependNewBlockTo("motion_movesteps", visualTopOfEditableStack),
    );
    await expect(own.locator(editableBlock)).toHaveCount(1);
    await deleteAllBlocks();

    test.fail();
    await expect(inWorkspace(pwPage, editableBlock)).toHaveCount(1, bugTimeout);
  });

  // Known bug: a block of the task in the body of a block of the student is deleted with it.
  for (const way of waysToDelete) {
    test(`keeps a task block in the body of the student's own repeat block when the student deletes that block by ${way.name}`, async ({
      page: pwPage,
    }) => {
      // the test task allows no block with a body
      const task = changedTask(tasks.testTask, {
        crt: (crt) => {
          crt.allowedBlocks.control_repeat = -1;
        },
      });
      await loadTask(pwPage, task);
      const page = new SolvePage(pwPage);
      await page.resetZoom();
      await zoomOutTwice(pwPage);

      // the last block of the editable stack of the test task
      const editableBlock = pwPage.locator("[data-id='@Z24?:3gFhIy;D;=NXM*']");

      // taken right of its number: the middle of a repeat block is empty, and the limit label covers
      // its top left corner
      const repeat = await newBlockOf(pwPage, page, () =>
        page.createNewStack("control_repeat", { grab: { x: 90, y: 20 } }),
      );

      await dragIntoBody(pwPage, page, editableBlock, repeat);

      // the block of the task alone stays
      await way.remove(pwPage, page, editableBlock);
      await expect(repeat.locator(editableBlock)).toHaveCount(1);
      await expect(page.blocksOfCurrentTarget).toHaveCount(
        task.blocksOfMainTarget + 1,
      );

      await way.remove(pwPage, page, repeat);

      await expect(repeat).toHaveCount(0);

      test.fail();
      await expect(inWorkspace(pwPage, editableBlock)).toHaveCount(
        1,
        bugTimeout,
      );
      await expect(page.blocksOfCurrentTarget).toHaveCount(
        task.blocksOfMainTarget,
        bugTimeout,
      );
    });
  }

  // Known bug: a block of the task that was deleted and brought back by undo is no longer treated
  // as a block of the task, so the student can delete it.
  test("keeps a task block closed that was deleted with the student's block and brought back by undo, after the toolbox was rebuilt", async ({
    page: pwPage,
  }) => {
    const { page, task } = await TestTaskPage.load(pwPage);
    const { visualTopOfEditableStack, editableBlock } =
      page.taskBlocks.catActor;

    // before anything was deleted, the block of the task stays
    await page.removeBlock(editableBlock);
    await waitForTheEditor(pwPage);
    await expect(inWorkspace(pwPage, editableBlock)).toHaveCount(1);
    // this also waits for the fading copy of the block to be gone
    await expect(page.blocksOfCurrentTarget).toHaveCount(
      task.blocksOfMainTarget,
    );

    const own = await newBlockOf(pwPage, page, () =>
      page.prependNewBlockTo("motion_movesteps", visualTopOfEditableStack),
    );
    await dragToToolbox(pwPage, page, own);
    await expect(own).toHaveCount(0);

    await pwPage.keyboard.press("ControlOrMeta+Z");
    await expectBothBlocks(pwPage, page, task, own, editableBlock);

    await rebuildToolbox(pwPage, page);

    await page.removeBlock(editableBlock);
    await waitForTheEditor(pwPage);

    test.fail();
    await expect(inWorkspace(pwPage, editableBlock)).toHaveCount(1, bugTimeout);
    await expect(page.blocksOfCurrentTarget).toHaveCount(
      task.blocksOfMainTarget + 1,
      bugTimeout,
    );
  });

  // Known bug: the same right after the undo.
  test("keeps a task block closed that was brought back by undo without a toolbox rebuild", async ({
    page: pwPage,
  }) => {
    const { page, task } = await TestTaskPage.load(pwPage);
    const { visualTopOfEditableStack, editableBlock } =
      page.taskBlocks.catActor;

    // before anything was deleted, the block of the task stays
    await page.removeBlock(editableBlock);
    await waitForTheEditor(pwPage);
    await expect(inWorkspace(pwPage, editableBlock)).toHaveCount(1);
    // this also waits for the fading copy of the block to be gone
    await expect(page.blocksOfCurrentTarget).toHaveCount(
      task.blocksOfMainTarget,
    );

    const own = await newBlockOf(pwPage, page, () =>
      page.prependNewBlockTo("motion_movesteps", visualTopOfEditableStack),
    );
    await dragToToolbox(pwPage, page, own);
    await expect(own).toHaveCount(0);

    await pwPage.keyboard.press("ControlOrMeta+Z");
    await expectBothBlocks(pwPage, page, task, own, editableBlock);

    await page.removeBlock(editableBlock);
    await waitForTheEditor(pwPage);

    test.fail();
    await expect(inWorkspace(pwPage, editableBlock)).toHaveCount(1, bugTimeout);
    await expect(page.blocksOfCurrentTarget).toHaveCount(
      task.blocksOfMainTarget + 1,
      bugTimeout,
    );
  });

  // Known bug: blocks of the task that are brought back by undo count as blocks the student used.
  test("does not count task blocks brought back by undo against the block limits of the student", async ({
    page: pwPage,
  }) => {
    const { page, task } = await TestTaskPage.load(pwPage);
    const { visualTopOfEditableStack, editableBlock } =
      page.taskBlocks.catActor;
    const { moveSteps, turnRight } = page.enabledBlockConfigButtons;

    await expect(moveSteps).toHaveText("7");
    await expect(turnRight).toHaveText("2");

    const own = await newBlockOf(pwPage, page, () =>
      page.prependNewBlockTo("motion_movesteps", visualTopOfEditableStack),
    );
    await expect(moveSteps).toHaveText("6");

    await dragToToolbox(pwPage, page, own);
    await expect(own).toHaveCount(0);

    await pwPage.keyboard.press("ControlOrMeta+Z");
    await expectBothBlocks(pwPage, page, task, own, editableBlock);
    await rebuildToolbox(pwPage, page);

    // as before the deletion: only the block the student added is counted
    test.fail();
    await expect(moveSteps).toHaveText("6", bugTimeout);
    await expect(turnRight).toHaveText("2", bugTimeout);
  });

  test("keeps a task block moved below a block added to an appendable stack closed after the toolbox was rebuilt", async ({
    page: pwPage,
  }) => {
    const { page, task } = await TestTaskPage.load(pwPage);
    const { editableBlock, visualBottomOfAppendableStack } =
      page.taskBlocks.catActor;

    const own = await newBlockOf(pwPage, page, () =>
      page.appendNewBlockTo("motion_movesteps", visualBottomOfAppendableStack),
    );
    await zoomOutTwice(pwPage);
    await dragStackBelow(pwPage, page, editableBlock, own);
    await expect(own.locator(editableBlock)).toHaveCount(1);
    await waitForTheEditor(pwPage);

    await rebuildToolbox(pwPage, page);
    await expect(editableBlock).toHaveClass(/frozen-block-appendable/);

    await dragToToolbox(pwPage, page, editableBlock);

    await expect(own.locator(editableBlock)).toHaveCount(1);
    await expect(page.blocksOfCurrentTarget).toHaveCount(
      task.blocksOfMainTarget + 1,
    );
  });

  // Known bug: a block of the task that hangs below a block of the student is deleted with it, also
  // in an appendable stack after the toolbox was rebuilt.
  test("keeps a task block moved below a block added to an appendable stack when the student drags that block away, after the toolbox was rebuilt", async ({
    page: pwPage,
  }) => {
    const { page, task } = await TestTaskPage.load(pwPage);
    const { editableBlock, visualBottomOfAppendableStack } =
      page.taskBlocks.catActor;

    const own = await newBlockOf(pwPage, page, () =>
      page.appendNewBlockTo("motion_movesteps", visualBottomOfAppendableStack),
    );

    await rebuildToolbox(pwPage, page);
    await zoomOutTwice(pwPage);

    await dragStackBelow(pwPage, page, editableBlock, own);
    await expect(own.locator(editableBlock)).toHaveCount(1);
    await waitForTheEditor(pwPage);

    // the block of the task alone stays
    await dragToToolbox(pwPage, page, editableBlock);
    await expect(own.locator(editableBlock)).toHaveCount(1);
    await expect(page.blocksOfCurrentTarget).toHaveCount(
      task.blocksOfMainTarget + 1,
    );

    await dragToToolbox(pwPage, page, own);

    await expect(own).toHaveCount(0);

    test.fail();
    await expect(inWorkspace(pwPage, editableBlock)).toHaveCount(1, bugTimeout);
    await expect(page.blocksOfCurrentTarget).toHaveCount(
      task.blocksOfMainTarget,
      bugTimeout,
    );
  });

  // Known bug: a block of the task that was brought back by undo is no longer treated as one, also
  // in an appendable stack, where it is also no longer grey.
  test("keeps a task block brought back by undo closed in an appendable stack after the toolbox was rebuilt", async ({
    page: pwPage,
  }) => {
    const { page, task } = await TestTaskPage.load(pwPage);
    const { editableBlock, visualBottomOfAppendableStack } =
      page.taskBlocks.catActor;

    const own = await newBlockOf(pwPage, page, () =>
      page.appendNewBlockTo("motion_movesteps", visualBottomOfAppendableStack),
    );
    await zoomOutTwice(pwPage);
    await dragStackBelow(pwPage, page, editableBlock, own);
    await expect(own.locator(editableBlock)).toHaveCount(1);
    await waitForTheEditor(pwPage);

    await dragToToolbox(pwPage, page, own);
    await expect(own).toHaveCount(0);

    await pwPage.keyboard.press("ControlOrMeta+Z");
    await expectBothBlocks(pwPage, page, task, own, editableBlock);
    await dragStackBelow(
      pwPage,
      page,
      editableBlock,
      own.locator("> .blocklyPath").first(),
    );
    await expect(own.locator(editableBlock)).toHaveCount(1);
    await waitForTheEditor(pwPage);

    await rebuildToolbox(pwPage, page);
    test.fail();
    await expect(editableBlock).toHaveClass(
      /frozen-block-appendable/,
      bugTimeout,
    );

    await dragToToolbox(pwPage, page, editableBlock);

    await expect(inWorkspace(pwPage, editableBlock)).toHaveCount(1, bugTimeout);
    await expect(page.blocksOfCurrentTarget).toHaveCount(
      task.blocksOfMainTarget + 1,
      bugTimeout,
    );
  });
});
