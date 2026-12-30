import { test, expect } from "playwright-test-coverage";
import {
  defineCustomMessageEvent,
  MockMessageEvent,
} from "./mock-message-event";
import { ScratchEditorPage } from "./page-objects/scratch-editor";
import { sendRpc, submittedProject } from "./rpc-helpers";
import { loadTask } from "./helpers";
import {
  blockIds,
  drag,
  dragIntoBody,
  dragToToolbox,
  inWorkspace,
  leftEdgeOf,
  newBlockOf,
  SolvePage,
  waitForTheRefusal,
  waitUntilStill,
  workspaceBlocks,
  zoomOutTwice,
} from "./workspace-helpers";
import tasks from "./tasks";
import { changedTask } from "./tasks/task-builders";
import type { ScratchCrtConfig } from "../types/scratch-vm-custom";
import type { Page } from "playwright/test";

declare global {
  interface Window {
    // we store posted messages on the window object instead of actually posting so we can assert on them
    postedMessages: { message: unknown; options: unknown }[];
    MockMessageEvent: typeof MockMessageEvent;
  }
}

// the two blocks of the editable stack of the test task: move 10 steps with turn right below it
const topId = "DMA4vbfmH7Ag=.YTb639";
const turnId = "@Z24?:3gFhIy;D;=NXM*";

const undo = async (pwPage: Page): Promise<void> => {
  await pwPage.keyboard.press("ControlOrMeta+Z");
  await waitForTheRefusal(pwPage);
};

/** Shorter than the usual wait. */
const bugTimeout = { timeout: 5 * 1000 };

/** Loads the test task with other block limits. On the small screen the workspace needs the zoom. */
const loadWithLimits = async (
  pwPage: Page,
  limits: (allowed: ScratchCrtConfig["allowedBlocks"]) => void,
): Promise<SolvePage> => {
  await loadTask(
    pwPage,
    changedTask(tasks.testTask, {
      crt: (crt) => limits(crt.allowedBlocks),
    }),
  );
  const page = new SolvePage(pwPage);
  await page.resetZoom();

  await zoomOutTwice(pwPage);

  return page;
};

/** The ids of the blocks of the first sprite in the submission. Asking for it redraws the workspace. */
const submittedIds = async (pwPage: Page): Promise<string[]> => {
  const response = await sendRpc(pwPage, { id: 71, method: "getSubmission" });
  expect(response.error).toBeUndefined();
  const project = await submittedProject(pwPage, 71);

  return Object.keys(
    project.targets.find((target) => target.name === "Sprite1")!.blocks,
  );
};

// The test task allows 7 motion_movesteps and 2 motion_turnright. Its editable stack is a move block
// with a turn block below it.
//
// The setups do not ask what happens to a block of the task that lies below or inside a block the
// student deletes.
test.describe("/solve undo and the block limits with blocks of the task", () => {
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

  test("keeps the block added before when the deletion of a task block the student may not add is refused", async ({
    page: pwPage,
  }) => {
    const page = await loadWithLimits(pwPage, (allowed) => {
      delete allowed.motion_turnright;
    });
    const moveSteps = page.getBlockConfigButton("motion_movesteps");

    const added = await newBlockOf(pwPage, () =>
      page.createNewStack("motion_movesteps"),
    );
    await expect(moveSteps).toHaveText("6");

    await dragToToolbox(pwPage, page, inWorkspace(pwPage, turnId), {
      leavesTheWorkspace: true,
    });
    await waitForTheRefusal(pwPage);
    await expect(inWorkspace(pwPage, turnId)).toHaveCount(1);

    await expect(inWorkspace(pwPage, added)).toHaveCount(1, bugTimeout);
    await expect(moveSteps).toHaveText("6", bugTimeout);
    const ids = await submittedIds(pwPage);
    expect(ids).toEqual(expect.arrayContaining([topId, turnId, added]));
  });

  test("keeps the block added before when the student drags a task block they may add to the toolbox", async ({
    page: pwPage,
  }) => {
    const page = await loadWithLimits(pwPage, () => {});
    const moveSteps = page.getBlockConfigButton("motion_movesteps");

    const added = await newBlockOf(pwPage, () =>
      page.createNewStack("motion_movesteps"),
    );

    await dragToToolbox(pwPage, page, inWorkspace(pwPage, turnId), {
      leavesTheWorkspace: true,
    });
    await waitForTheRefusal(pwPage);

    await expect(inWorkspace(pwPage, added)).toHaveCount(1);
    await expect(moveSteps).toHaveText("6");
    await expect(
      inWorkspace(pwPage, topId).locator(`[data-id='${turnId}']`),
    ).toHaveCount(1);

    const ids = await submittedIds(pwPage);
    expect(ids).toEqual(expect.arrayContaining([topId, turnId, added]));
  });

  test("keeps the block added before a deletion when the student undoes it, with a task block they may not add below the deleted block", async ({
    page: pwPage,
  }) => {
    const page = await loadWithLimits(pwPage, (allowed) => {
      delete allowed.motion_turnright;
    });

    const own = await newBlockOf(pwPage, () =>
      page.prependNewBlockTo("motion_movesteps", inWorkspace(pwPage, topId)),
    );
    const other = await newBlockOf(pwPage, () =>
      page.createNewStack("motion_movesteps"),
    );
    await expect(
      inWorkspace(pwPage, own).locator(`[data-id='${turnId}']`),
    ).toHaveCount(1);
    await dragToToolbox(pwPage, page, inWorkspace(pwPage, own), {
      leavesTheWorkspace: true,
    });
    await expect(inWorkspace(pwPage, own)).toHaveCount(0);
    await expect(inWorkspace(pwPage, other)).toHaveCount(1);

    await undo(pwPage);
    await expect(inWorkspace(pwPage, own)).toHaveCount(1);
    await expect(inWorkspace(pwPage, turnId)).toHaveCount(1);

    await expect(inWorkspace(pwPage, other)).toHaveCount(1, bugTimeout);
    expect(await submittedIds(pwPage)).toContain(other);
  });

  test("brings a deleted block back on undo when it was the last one the student added, with a task block they may not add below it", async ({
    page: pwPage,
  }) => {
    const page = await loadWithLimits(pwPage, (allowed) => {
      delete allowed.motion_turnright;
    });

    const own = await newBlockOf(pwPage, () =>
      page.prependNewBlockTo("motion_movesteps", inWorkspace(pwPage, topId)),
    );
    await expect(
      inWorkspace(pwPage, own).locator(`[data-id='${turnId}']`),
    ).toHaveCount(1);
    await dragToToolbox(pwPage, page, inWorkspace(pwPage, own), {
      leavesTheWorkspace: true,
    });
    await expect(inWorkspace(pwPage, own)).toHaveCount(0);

    await undo(pwPage);
    await expect(inWorkspace(pwPage, turnId)).toHaveCount(1);

    await expect(inWorkspace(pwPage, own)).toHaveCount(1, bugTimeout);
  });

  test("brings a deleted block back on undo when the limit of the task block below it is used up", async ({
    page: pwPage,
  }) => {
    const page = await loadWithLimits(pwPage, () => {});
    const turnRight = page.getBlockConfigButton("motion_turnright");

    const firstTurn = await newBlockOf(pwPage, () =>
      page.createNewStack("motion_turnright"),
    );
    const secondTurn = await newBlockOf(pwPage, () =>
      page.createNewStack("motion_turnright", { drop: { x: 450, y: 60 } }),
    );
    await expect(turnRight).toHaveText("0");

    const own = await newBlockOf(pwPage, () =>
      page.prependNewBlockTo("motion_movesteps", inWorkspace(pwPage, topId)),
    );
    await expect(
      inWorkspace(pwPage, own).locator(`[data-id='${turnId}']`),
    ).toHaveCount(1);
    await dragToToolbox(pwPage, page, inWorkspace(pwPage, own), {
      leavesTheWorkspace: true,
    });
    await expect(inWorkspace(pwPage, own)).toHaveCount(0);

    await undo(pwPage);
    for (const id of [turnId, firstTurn, secondTurn]) {
      await expect(inWorkspace(pwPage, id)).toHaveCount(1);
    }

    await expect(inWorkspace(pwPage, own)).toHaveCount(1, bugTimeout);
  });

  test("keeps the block added before a deletion when the student undoes the deletion of a repeat block with a task block inside", async ({
    page: pwPage,
  }) => {
    // the test task allows no block with a body
    const page = await loadWithLimits(pwPage, (allowed) => {
      delete allowed.motion_turnright;
      allowed.control_repeat = -1;
    });

    // taken right of its number: the middle of a repeat block is empty, and the limit label covers
    // its top left corner
    const repeat = await newBlockOf(pwPage, () =>
      page.createNewStack("control_repeat", { grab: { x: 90, y: 20 } }),
    );
    await dragIntoBody(
      pwPage,
      page,
      inWorkspace(pwPage, turnId),
      inWorkspace(pwPage, repeat),
    );
    const other = await newBlockOf(pwPage, () =>
      page.createNewStack("motion_movesteps", { drop: { x: 450, y: 60 } }),
    );
    await dragToToolbox(pwPage, page, inWorkspace(pwPage, repeat), {
      leavesTheWorkspace: true,
    });
    await expect(inWorkspace(pwPage, repeat)).toHaveCount(0);
    await expect(inWorkspace(pwPage, other)).toHaveCount(1);

    await undo(pwPage);
    await expect(inWorkspace(pwPage, repeat)).toHaveCount(1);
    await expect(inWorkspace(pwPage, turnId)).toHaveCount(1);

    await expect(inWorkspace(pwPage, other)).toHaveCount(1, bugTimeout);
    expect(await submittedIds(pwPage)).toContain(other);
  });

  test("submits the blocks that undo shows again after the deletion of a block with a task block they may not add below it", async ({
    page: pwPage,
  }) => {
    const page = await loadWithLimits(pwPage, (allowed) => {
      delete allowed.motion_turnright;
    });

    const own = await newBlockOf(pwPage, () =>
      page.prependNewBlockTo("motion_movesteps", inWorkspace(pwPage, topId)),
    );
    await newBlockOf(pwPage, () => page.createNewStack("motion_movesteps"));
    await expect(
      inWorkspace(pwPage, own).locator(`[data-id='${turnId}']`),
    ).toHaveCount(1);
    await dragToToolbox(pwPage, page, inWorkspace(pwPage, own), {
      leavesTheWorkspace: true,
    });
    await expect(inWorkspace(pwPage, own)).toHaveCount(0);

    await undo(pwPage);
    for (const id of [own, topId, turnId]) {
      await expect(inWorkspace(pwPage, id)).toHaveCount(1);
    }

    expect(await submittedIds(pwPage)).toEqual(
      expect.arrayContaining([own, topId, turnId]),
    );
    // the workspace is drawn again with the submission
    for (const id of [own, topId, turnId]) {
      await expect(inWorkspace(pwPage, id)).toHaveCount(1, bugTimeout);
    }
  });

  test("brings a deleted block and its task blocks back on undo when the student may add their kinds", async ({
    page: pwPage,
  }) => {
    const page = await loadWithLimits(pwPage, () => {});
    const moveSteps = page.getBlockConfigButton("motion_movesteps");

    const own = await newBlockOf(pwPage, () =>
      page.prependNewBlockTo("motion_movesteps", inWorkspace(pwPage, topId)),
    );
    const other = await newBlockOf(pwPage, () =>
      page.createNewStack("motion_movesteps"),
    );
    await expect(
      inWorkspace(pwPage, own).locator(`[data-id='${turnId}']`),
    ).toHaveCount(1);
    await dragToToolbox(pwPage, page, inWorkspace(pwPage, own), {
      leavesTheWorkspace: true,
    });
    await expect(inWorkspace(pwPage, own)).toHaveCount(0);
    await expect(moveSteps).toHaveText("6");

    await undo(pwPage);

    for (const id of [own, topId, turnId, other]) {
      await expect(inWorkspace(pwPage, id)).toHaveCount(1);
    }
    // the number changes once the VM has the block again
    await expect(moveSteps).not.toHaveText("6");

    const ids = await submittedIds(pwPage);
    expect(ids).toEqual(expect.arrayContaining([own, topId, turnId, other]));
    for (const id of [own, turnId]) {
      await expect(inWorkspace(pwPage, id)).toHaveCount(1);
    }
  });

  test("does not bring a refused paste in on redo", async ({
    page: pwPage,
  }) => {
    const page = await loadWithLimits(pwPage, () => {});
    const turnRight = page.getBlockConfigButton("motion_turnright");

    const first = await newBlockOf(pwPage, () =>
      page.createNewStack("motion_turnright"),
    );
    await newBlockOf(pwPage, () =>
      page.createNewStack("motion_turnright", { drop: { x: 450, y: 60 } }),
    );
    await expect(turnRight).toHaveText("0");
    const count = (await blockIds(pwPage)).length;

    await page.copyStack(inWorkspace(pwPage, first));
    await page.pasteStack();
    await waitForTheRefusal(pwPage);
    await expect(pwPage.locator(workspaceBlocks)).toHaveCount(count);

    await pwPage.keyboard.press("ControlOrMeta+Shift+Z");
    await waitForTheRefusal(pwPage);

    await expect(pwPage.locator(workspaceBlocks)).toHaveCount(count);
    await expect(turnRight).toHaveText("0");
  });

  test("does not add the block to the shown sprite on redo after it was dragged from the toolbox onto another sprite", async ({
    page: pwPage,
  }) => {
    const page = await loadWithLimits(pwPage, () => {});
    const turnRight = page.getBlockConfigButton("motion_turnright");

    await newBlockOf(pwPage, () => page.createNewStack("motion_turnright"));
    await expect(turnRight).toHaveText("1");
    const count = (await blockIds(pwPage)).length;

    // the block goes straight to the sprite in the sprite pane, without being dropped in the workspace
    const box = (await page
      .getBlockInToolbox("motion_turnright")
      .boundingBox())!;
    await pwPage.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await pwPage.mouse.down();
    await pwPage.mouse.move(box.x + 100, box.y + 100, { steps: 5 });
    await page.getSpriteSelectorItem("Sprite2").hover({ force: true });
    await pwPage.mouse.up();
    await expect(turnRight).toHaveText("0");
    await waitForTheRefusal(pwPage);

    await pwPage.keyboard.press("ControlOrMeta+Shift+Z");
    await waitForTheRefusal(pwPage);

    await expect(pwPage.locator(workspaceBlocks)).toHaveCount(count);
    await expect(turnRight).toHaveText("0");
  });

  test("does not copy a pasted block over the limit after another sprite was shown", async ({
    page: pwPage,
  }) => {
    const page = await loadWithLimits(pwPage, () => {});
    const turnRight = page.getBlockConfigButton("motion_turnright");

    const own = await newBlockOf(pwPage, () =>
      page.createNewStack("motion_turnright"),
    );
    await page.copyStack(inWorkspace(pwPage, own));
    const pasted = await newBlockOf(pwPage, () => page.pasteStack());
    await expect(turnRight).toHaveText("0");

    await page.getSpriteSelectorItem("Sprite2").click();
    await expect(pwPage.locator(workspaceBlocks)).toHaveCount(0);
    await page.getSpriteSelectorItem("Sprite1").click();
    await expect(inWorkspace(pwPage, pasted)).toHaveCount(1);
    await waitForTheRefusal(pwPage);

    await page.dragBlockToSprite(inWorkspace(pwPage, pasted), "Sprite2");
    await waitForTheRefusal(pwPage);

    await expect(turnRight).toHaveText("0");
    await page.getSpriteSelectorItem("Sprite2").click();
    await expect(pwPage.locator(workspaceBlocks)).toHaveCount(0);
  });

  test("takes back only the last step when a reporter is put into an input out of which one was dragged before", async ({
    page: pwPage,
  }) => {
    const page = await loadWithLimits(pwPage, (allowed) => {
      allowed.operator_add = -1;
    });
    const own = await newBlockOf(pwPage, () =>
      page.createNewStack("motion_movesteps"),
    );
    const input = await leftEdgeOf(
      inWorkspace(pwPage, own).locator("g[data-shapes='argument round']"),
    );
    await pwPage
      .locator(".scratchCategoryMenuItem", { hasText: "Operators" })
      .click();
    // the toolbox scrolls to the category
    await waitUntilStill(page.getBlockInToolbox("operator_add"));
    const reporter = await newBlockOf(pwPage, async () =>
      drag(
        pwPage,
        await leftEdgeOf(page.getBlockInToolbox("operator_add")),
        input,
      ),
    );
    const inOwn = inWorkspace(pwPage, own).locator(`[data-id='${reporter}']`);
    await expect(inOwn).toHaveCount(1);

    // out of the input, which shows its default value again, and back into it
    await drag(pwPage, await leftEdgeOf(inWorkspace(pwPage, reporter)), {
      x: input.x,
      y: input.y - 100,
    });
    await expect(inOwn).toHaveCount(0);
    await drag(pwPage, await leftEdgeOf(inWorkspace(pwPage, reporter)), input);
    await expect(inOwn).toHaveCount(1);

    await undo(pwPage);

    await expect(inOwn).toHaveCount(0);
    await expect(inWorkspace(pwPage, reporter)).toHaveCount(1);
  });
});
