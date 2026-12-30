import { test, expect } from "playwright-test-coverage";
import {
  defineCustomMessageEvent,
  MockMessageEvent,
} from "./mock-message-event";
import { ActivityPage } from "./page-objects/activity-page";
import { ScratchEditorPage } from "./page-objects/scratch-editor";
import {
  activitiesAfter,
  activitiesUntilStop,
  blockIdsWithOpcode,
  postedActions,
} from "./activity-helpers";
import { loadTask } from "./helpers";
import tasks from "./tasks";
import { changedTask } from "./tasks/task-builders";

declare global {
  interface Window {
    // we store posted messages on the window object instead of actually posting so we can assert on them
    postedMessages: { message: unknown; options: unknown }[];
    MockMessageEvent: typeof MockMessageEvent;
  }
}

// What a student does with the blocks is reported to the platform as activities: created, moved, deleted
// and changed blocks, each with a snapshot of the project. The test task has an editable stack of two
// blocks (move steps, turn right) and allows 7 move steps, 2 turn right and any number of go to blocks.
test.describe("/solve block activity", () => {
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

  test("reports a new block on the empty canvas as created", async ({
    page: pwPage,
  }) => {
    const { page } = await ActivityPage.load(pwPage);

    const block = await page.createNewStack("motion_movesteps");

    const activities = await activitiesAfter(pwPage, "create");

    expect(activities).toHaveLength(1);
    expect(activities[0].action).toBe("create");
    expect(activities[0].data).toEqual({
      blockId: await page.idOf(block),
      blockType: "motion_movesteps",
      parentId: null,
    });
  });

  test("does not report a lone new block as moved", async ({
    page: pwPage,
  }) => {
    const { page } = await ActivityPage.load(pwPage);

    await page.createNewStack("motion_movesteps");

    // the drop of the block is a move for the editor, but not one that is reported
    const activities = await activitiesUntilStop(pwPage, page);

    expect(activities.map((activity) => activity.action)).toEqual([
      "create",
      "stopAll",
    ]);
  });

  test("sends the project with the new block when a block is created", async ({
    page: pwPage,
  }) => {
    const { page } = await ActivityPage.load(pwPage);

    const block = await page.createNewStack("motion_movesteps");

    const [created] = await activitiesAfter(pwPage, "create");
    const blocks = created.solution.targets[1].blocks;

    expect(created.solutionType).toBe("application/json");
    expect(blocks[await page.idOf(block)]).toMatchObject({
      opcode: "motion_movesteps",
      parent: null,
      topLevel: true,
    });
  });

  test("reports a new block attached to a stack as created and then as moved", async ({
    page: pwPage,
  }) => {
    const { page, task, taskBlocks } = await ActivityPage.load(pwPage);

    await page.appendNewBlockToBottomOfStack(
      "motion_movesteps",
      taskBlocks.visualTopOfEditableStack,
    );
    await expect(page.blocksOfCurrentTarget).toHaveCount(
      task.blocksOfMainTarget + 1,
    );

    const activities = await activitiesUntilStop(pwPage, page);

    expect(activities.map((activity) => activity.action)).toEqual([
      "create",
      "move",
      "stopAll",
    ]);

    // the block is created before it is connected: the creation has no parent, the move has the new one
    const newBlockId = activities[0].data.blockId;

    expect(activities[0].data).toEqual({
      blockId: expect.any(String),
      blockType: "motion_movesteps",
      parentId: null,
    });
    expect(activities[1].data).toEqual({
      blockId: newBlockId,
      blockType: "motion_movesteps",
      oldParentId: null,
      newParentId: await page.idOf(taskBlocks.editableBlock),
    });
  });

  test("reports a pasted stack as one created block", async ({
    page: pwPage,
  }) => {
    const { page, task, taskBlocks } = await ActivityPage.load(pwPage);
    const taskBlockIds = await page.blocksOfCurrentTarget.evaluateAll(
      (blocks) => blocks.map((block) => block.getAttribute("data-id")),
    );

    // the editable stack has two blocks: move steps and turn right
    await page.copyStack(taskBlocks.visualTopOfEditableStack);
    await page.pasteStack();
    await expect(page.blocksOfCurrentTarget).toHaveCount(
      task.blocksOfMainTarget + 2,
    );

    const activities = await activitiesUntilStop(pwPage, page);

    expect(activities.map((activity) => activity.action)).toEqual([
      "create",
      "stopAll",
    ]);

    // only the top block of the copy is named, and it is a new block
    expect(activities[0].data).toEqual({
      blockId: expect.any(String),
      blockType: "motion_movesteps",
      parentId: null,
    });
    expect(taskBlockIds).not.toContain(activities[0].data.blockId);

    // the second block of the copy is only in the snapshot
    const snapshot = activities[0].solution;
    expect(blockIdsWithOpcode(snapshot, 1, "motion_movesteps")).toHaveLength(2);
    expect(blockIdsWithOpcode(snapshot, 1, "motion_turnright")).toHaveLength(2);
  });

  test("does not report a pasted block that the block limit rejects", async ({
    page: pwPage,
  }) => {
    const { page, task } = await ActivityPage.load(pwPage);
    const turnRightLimit = page.getBlockConfigButton("motion_turnright");

    // two turn right blocks are left: the new block takes one, its copy the other
    const block = await page.createNewStack("motion_turnright");
    await page.copyStack(block);
    await page.pasteStack();
    await expect(turnRightLimit).toHaveText("0");
    await expect(page.blocksOfCurrentTarget).toHaveCount(
      task.blocksOfMainTarget + 2,
    );

    // none is left: the second copy is refused
    await page.pasteStack();

    const activities = await activitiesUntilStop(pwPage, page);

    expect(activities.map((activity) => activity.action)).toEqual([
      "create",
      "create",
      "stopAll",
    ]);
    await expect(page.blocksOfCurrentTarget).toHaveCount(
      task.blocksOfMainTarget + 2,
    );
  });

  test("reports a block pulled out of a stack as moved, with its old parent", async ({
    page: pwPage,
  }) => {
    const { page, taskBlocks } = await ActivityPage.load(pwPage);

    await page.dragToFreePlace(taskBlocks.editableBlock);

    const activities = await activitiesUntilStop(pwPage, page);

    expect(activities.map((activity) => activity.action)).toEqual([
      "move",
      "stopAll",
    ]);
    expect(activities[0].data).toEqual({
      blockId: await page.idOf(taskBlocks.editableBlock),
      blockType: "motion_turnright",
      oldParentId: await page.idOf(taskBlocks.visualTopOfEditableStack),
      newParentId: null,
    });
  });

  test("reports a dragged stack of two blocks as moved, without parents", async ({
    page: pwPage,
  }) => {
    const { page, taskBlocks } = await ActivityPage.load(pwPage);

    await page.dragToFreePlace(taskBlocks.visualTopOfEditableStack);

    const activities = await activitiesUntilStop(pwPage, page);

    expect(activities.map((activity) => activity.action)).toEqual([
      "move",
      "stopAll",
    ]);
    expect(activities[0].data).toEqual({
      blockId: await page.idOf(taskBlocks.visualTopOfEditableStack),
      blockType: "motion_movesteps",
      oldParentId: null,
      newParentId: null,
    });
  });

  test("does not report a lone block that is dragged to another place", async ({
    page: pwPage,
  }) => {
    const { page } = await ActivityPage.load(pwPage);

    const block = await page.createNewStack("motion_movesteps");
    const before = (await block.boundingBox())!;

    await page.dragToFreePlace(block, { x: 120, y: 60 });

    // the block is somewhere else now
    await expect
      .poll(async () => (await block.boundingBox())!.y)
      .toBeGreaterThan(before.y + 50);

    const activities = await activitiesUntilStop(pwPage, page);

    expect(activities.map((activity) => activity.action)).toEqual([
      "create",
      "stopAll",
    ]);
  });

  test("reports a block moved from one stack into another as two moves", async ({
    page: pwPage,
  }) => {
    const { page, taskBlocks } = await ActivityPage.load(pwPage);
    const blockId = await page.idOf(taskBlocks.editableBlock);

    await page.dragBelow(
      taskBlocks.editableBlock,
      taskBlocks.visualBottomOfAppendableStack,
    );

    const activities = await activitiesUntilStop(pwPage, page);

    expect(activities.map((activity) => activity.action)).toEqual([
      "move",
      "move",
      "stopAll",
    ]);

    // no activity has both parents: the first one is the block leaving its stack, the second one its arrival
    expect(activities[0].data).toEqual({
      blockId,
      blockType: "motion_turnright",
      oldParentId: await page.idOf(taskBlocks.visualTopOfEditableStack),
      newParentId: null,
    });
    expect(activities[1].data).toEqual({
      blockId,
      blockType: "motion_turnright",
      oldParentId: null,
      newParentId: await page.idOf(taskBlocks.visualBottomOfAppendableStack),
    });
  });

  test("reports the block below an inserted block as moved to its new parent", async ({
    page: pwPage,
  }) => {
    const { page, task, taskBlocks } = await ActivityPage.load(pwPage);
    const topId = await page.idOf(taskBlocks.visualTopOfEditableStack);
    const secondId = await page.idOf(taskBlocks.editableBlock);

    // the new block goes between the two blocks of the editable stack
    await page.appendNewBlockTo(
      "motion_movesteps",
      taskBlocks.visualTopOfEditableStack,
    );
    await expect(page.blocksOfCurrentTarget).toHaveCount(
      task.blocksOfMainTarget + 1,
    );

    const activities = await activitiesUntilStop(pwPage, page);
    const newBlockId = activities[0].data.blockId;
    const moveOfNewBlock = {
      blockId: newBlockId,
      blockType: "motion_movesteps",
      oldParentId: null,
      newParentId: topId,
    };

    expect(activities.map((activity) => activity.action)).toEqual([
      "create",
      "move",
      "move",
      "move",
      "stopAll",
    ]);

    // the move of the new block is reported twice, around the move of the block that is now below it
    expect(activities[1].data).toEqual(moveOfNewBlock);
    expect(activities[2].data).toEqual({
      blockId: secondId,
      blockType: "motion_turnright",
      oldParentId: topId,
      newParentId: newBlockId,
    });
    expect(activities[3].data).toEqual(moveOfNewBlock);
  });

  test("reports a new block dropped into the body of a lone repeat block as moved", async ({
    page: pwPage,
  }) => {
    await loadTask(
      pwPage,
      changedTask(tasks.testTask, {
        crt: (crt) => {
          crt.allowedBlocks.control_repeat = -1;
        },
      }),
    );

    const page = ActivityPage.attach(pwPage);
    await page.resetZoom();

    // taken by its left side, because its center is empty, and dropped above the stacks of the task
    const repeat = await page.createNewStack("control_repeat", {
      grab: { x: 8, y: 50 },
      drop: { x: 400, y: 80 },
    });
    const repeatId = await page.idOf(repeat);
    await page.dropNewBlockIntoBodyOf("motion_movesteps", repeat);

    const activities = await activitiesUntilStop(pwPage, page);
    const stop = activities[activities.length - 1];
    const innerId = blockIdsWithOpcode(
      stop.solution,
      1,
      "motion_movesteps",
    ).find((id) => stop.solution.targets[1].blocks[id].parent === repeatId);

    // the block is in the body of the repeat block
    expect(innerId).toBeDefined();
    expect(stop.solution.targets[1].blocks[repeatId].inputs.SUBSTACK).toEqual([
      2,
      innerId,
    ]);

    // today: create (repeat), create (move steps), stopAll
    expect(
      activities.filter((activity) => activity.action === "move"),
    ).toMatchObject([{ data: { blockId: innerId, newParentId: repeatId } }]);
  });

  test("does not report the number that comes back into a lone block when a variable or reporter is taken out", async ({
    page: pwPage,
  }) => {
    await loadTask(
      pwPage,
      changedTask(tasks.testTask, {
        project: (project) => {
          Object.assign(project.targets[1].blocks as object, {
            loneSteps: {
              opcode: "motion_movesteps",
              next: null,
              parent: null,
              inputs: { STEPS: [3, "innerReporter", [4, "10"]] },
              fields: {},
              shadow: false,
              topLevel: true,
              x: 400,
              y: -150,
            },
            innerReporter: {
              opcode: "motion_xposition",
              next: null,
              parent: "loneSteps",
              inputs: {},
              fields: {},
              shadow: false,
              topLevel: false,
            },
          });
        },
      }),
    );

    const page = ActivityPage.attach(pwPage);
    await page.resetZoom();

    const reporter = pwPage.locator(
      "g.blocklyDraggable[data-id='innerReporter']",
    );
    await page.dragToFreePlace(reporter);

    const activities = await activitiesUntilStop(pwPage, page);

    // the number is back in the field, which is a move for the editor
    expect(
      activities.filter((activity) => activity.action === "move"),
    ).toMatchObject([
      { data: { blockId: "innerReporter", oldParentId: "loneSteps" } },
    ]);
  });

  test("sends the new structure of the stacks when a block is moved", async ({
    page: pwPage,
  }) => {
    const { page, taskBlocks } = await ActivityPage.load(pwPage);

    await page.dragToFreePlace(taskBlocks.editableBlock);

    const [moved] = await activitiesAfter(pwPage, "move");
    const blocks = moved.solution.targets[1].blocks;

    expect(blocks[await page.idOf(taskBlocks.editableBlock)]).toMatchObject({
      parent: null,
      topLevel: true,
    });
    expect(
      blocks[await page.idOf(taskBlocks.visualTopOfEditableStack)].next,
    ).toBeNull();
  });

  test("reports only the move out when the other number field of a lone task block does not take a reporter", async ({
    page: pwPage,
  }) => {
    await loadTask(
      pwPage,
      changedTask(tasks.testTask, {
        project: (project) => {
          Object.assign(project.targets[1].blocks as object, {
            loneAdder: {
              opcode: "operator_add",
              next: null,
              parent: null,
              inputs: {
                // no number below: one would not survive taking the drop back
                NUM1: [2, "innerReporter"],
                NUM2: [1, [4, "2"]],
              },
              fields: {},
              shadow: false,
              topLevel: true,
              x: 400,
              y: -150,
            },
            innerReporter: {
              opcode: "motion_xposition",
              next: null,
              parent: "loneAdder",
              inputs: {},
              fields: {},
              shadow: false,
              topLevel: false,
            },
          });
        },
      }),
    );

    const page = ActivityPage.attach(pwPage);
    await page.resetZoom();

    const host = pwPage.locator("g.blocklyDraggable[data-id='loneAdder']");
    const reporter = pwPage.locator(
      "g.blocklyDraggable[data-id='innerReporter']",
    );
    await page.scrollBlockIntoView(host);

    const from = (await page.outlineOf(reporter).boundingBox())!;
    await pwPage.mouse.move(from.x + 6, from.y + from.height / 2);
    await pwPage.mouse.down();
    await pwPage.mouse.move(from.x + 40, from.y + 60, { steps: 5 });

    // the number of the second field, which the reporter is let go on at its left edge
    const field = (await host
      .locator("g[data-shapes='argument round']")
      .boundingBox())!;
    await pwPage.mouse.move(field.x + 6, field.y + field.height / 2, {
      steps: 10,
    });
    await expect
      .poll(async () =>
        Math.abs((await page.outlineOf(reporter).boundingBox())!.x - field.x),
      )
      .toBeLessThan(5);
    await pwPage.mouse.up();

    const activities = await activitiesUntilStop(pwPage, page);
    const stop = activities[activities.length - 1];

    // the number of the task stays, and the reporter is back in its first field
    expect(stop.solution.targets[1].blocks.loneAdder.inputs).toEqual({
      NUM1: [2, "innerReporter"],
      NUM2: [1, [4, "2"]],
    });
    expect(
      activities.filter((activity) => activity.action === "move"),
    ).toMatchObject([
      { data: { blockId: "innerReporter", newParentId: null } },
    ]);
  });

  test("reports a block dragged to the toolbox as deleted", async ({
    page: pwPage,
  }) => {
    const { page, task } = await ActivityPage.load(pwPage);

    const block = await page.createNewStack("motion_movesteps");
    const blockId = await page.idOf(block);
    await page.dragToToolbox(block);
    await expect(page.blocksOfCurrentTarget).toHaveCount(
      task.blocksOfMainTarget,
    );

    const activities = await activitiesUntilStop(pwPage, page);

    expect(activities.map((activity) => activity.action)).toEqual([
      "create",
      "delete",
      "stopAll",
    ]);

    // the number inside the block is not listed as a deleted block
    expect(activities[1].data).toEqual({
      blockId,
      blockType: "motion_movesteps",
      deletedBlocks: [],
    });
  });

  test("reports no move for a block that is let go over the stage while it snaps into a lone repeat block", async ({
    page: pwPage,
  }) => {
    await loadTask(
      pwPage,
      changedTask(tasks.testTask, {
        crt: (crt) => {
          crt.allowedBlocks.control_repeat = -1;
        },
      }),
    );

    const page = ActivityPage.attach(pwPage);
    await page.resetZoom();

    // the repeat block stands at the right edge of the workspace, next to the stage
    const stage = (await pwPage.locator("canvas").first().boundingBox())!;
    const canvas = (await page.blockCanvas.boundingBox())!;
    const repeat = await page.createNewStack("control_repeat", {
      grab: { x: 8, y: 50 },
      drop: { x: stage.x - 60 - canvas.x, y: stage.y + 80 - canvas.y },
    });
    const body = (await page.outlineOf(repeat).boundingBox())!;
    const blocksBefore = await page.blocksOfCurrentTarget.count();

    // a new block is taken by its right end, which is over the stage when its left end is in the body
    const block = (await page
      .getBlockInToolbox("motion_movesteps")
      .boundingBox())!;
    const grab = { x: block.width - 6, y: 10 };
    await pwPage.mouse.move(block.x + grab.x, block.y + grab.y);
    await pwPage.mouse.down();
    await pwPage.mouse.move(body.x + 12 + grab.x, body.y + 34 + grab.y, {
      steps: 15,
    });
    expect(body.x + 12 + grab.x).toBeGreaterThan(stage.x);
    await expect(pwPage.locator("g.blocklyInsertionMarker")).not.toHaveCount(0);
    await pwPage.mouse.up();

    // the editor takes the drop back
    await expect(page.blocksOfCurrentTarget).toHaveCount(blocksBefore);

    const activities = await activitiesUntilStop(pwPage, page);

    expect(activities.filter((activity) => activity.action === "move")).toEqual(
      [],
    );
  });

  test("lists the blocks below the top one when a stack is deleted", async ({
    page: pwPage,
  }) => {
    const { page, task } = await ActivityPage.load(pwPage);

    const top = await page.createNewStack("motion_movesteps");
    await page.appendNewBlockToBottomOfStack("motion_turnright", top);
    await page.appendNewBlockToBottomOfStack("motion_movesteps", top);
    await expect(page.blocksOfCurrentTarget).toHaveCount(
      task.blocksOfMainTarget + 3,
    );

    const topId = await page.idOf(top);
    const [secondId, thirdId] = await top
      .locator("g.blocklyDraggable[data-id]")
      .evaluateAll((blocks) =>
        blocks.map((block) => block.getAttribute("data-id")),
      );

    await page.dragToToolbox(top);
    await expect(page.blocksOfCurrentTarget).toHaveCount(
      task.blocksOfMainTarget,
    );

    const activities = await activitiesUntilStop(pwPage, page);
    const deletions = activities.filter(
      (activity) => activity.action === "delete",
    );

    expect(deletions).toHaveLength(1);
    expect(deletions[0].data).toEqual({
      blockId: topId,
      blockType: "motion_movesteps",
      deletedBlocks: [
        { id: secondId, type: "motion_turnright" },
        { id: thirdId, type: "motion_movesteps" },
      ],
    });
  });

  test("sends the project without the block when a block is deleted", async ({
    page: pwPage,
  }) => {
    const { page } = await ActivityPage.load(pwPage);

    const block = await page.createNewStack("motion_movesteps");
    const blockId = await page.idOf(block);
    await page.dragToToolbox(block);

    const activities = await activitiesAfter(pwPage, "delete");
    const [created, deleted] = activities;

    expect(Object.keys(created.solution.targets[1].blocks)).toContain(blockId);

    for (const target of deleted.solution.targets) {
      expect(Object.keys(target.blocks)).not.toContain(blockId);
    }
  });

  test("does not report a stack of the task that is dragged to the toolbox and put back", async ({
    page: pwPage,
  }) => {
    const { page, task, taskBlocks } = await ActivityPage.load(pwPage);
    // only in the block canvas: a copy of a deleted block, with its id, fades out beside the canvas
    const stack = page.blockCanvas
      .locator(".blocklyBlockCanvas")
      .locator(taskBlocks.visualTopOfEditableStack);

    // where the stack is, seen from the frozen stack: the workspace is scrolled on the way
    const place = async (): Promise<{ x: number; y: number }> => {
      const box = (await stack.boundingBox())!;
      const reference = (await taskBlocks.topOfFrozenStack.boundingBox())!;

      return {
        x: Math.round(box.x - reference.x),
        y: Math.round(box.y - reference.y),
      };
    };
    const before = await place();

    // a student cannot delete the blocks of the task: the stack is back where it was
    await page.dragToToolbox(stack);
    await expect(page.blocksOfCurrentTarget).toHaveCount(
      task.blocksOfMainTarget,
    );
    await expect.poll(place).toEqual(before);

    // neither the deletion that was taken back nor the drag is reported
    const activities = await activitiesUntilStop(pwPage, page);

    expect(activities.map((activity) => activity.action)).toEqual(["stopAll"]);
  });

  test("reports a block deleted from the middle of a stack with the keyboard, after the move of the block below it", async ({
    page: pwPage,
  }) => {
    const { page, task } = await ActivityPage.load(pwPage);

    const top = await page.createNewStack("motion_movesteps");
    await page.appendNewBlockToBottomOfStack("motion_turnright", top);
    await page.appendNewBlockToBottomOfStack("motion_movesteps", top);
    await expect(page.blocksOfCurrentTarget).toHaveCount(
      task.blocksOfMainTarget + 3,
    );

    const topId = await page.idOf(top);
    const middle = top.locator("g.blocklyDraggable[data-id]").first();
    const middleId = await page.idOf(middle);
    const bottomId = await page.idOf(
      top.locator("g.blocklyDraggable[data-id]").nth(1),
    );

    await page.selectBlock(middle);
    await page.pressDelete();

    // the stack closes: the top block and the former bottom block are left
    await expect(page.blocksOfCurrentTarget).toHaveCount(
      task.blocksOfMainTarget + 2,
    );
    await expect(top.locator("g.blocklyDraggable[data-id]")).toHaveCount(1);

    const activities = await activitiesUntilStop(pwPage, page);

    // three blocks were created and two of them attached, then:
    expect(
      activities.slice(5).map(({ action, data }) => ({ action, data })),
    ).toEqual([
      {
        action: "move",
        data: {
          blockId: bottomId,
          blockType: "motion_movesteps",
          oldParentId: middleId,
          newParentId: topId,
        },
      },
      {
        action: "delete",
        data: {
          blockId: middleId,
          blockType: "motion_turnright",
          deletedBlocks: [],
        },
      },
      { action: "stopAll", data: {} },
    ]);
  });

  test("reports a choice in a dropdown as a change of the block that holds the dropdown", async ({
    page: pwPage,
  }) => {
    const { page } = await ActivityPage.load(pwPage);

    const block = await page.createNewStack("motion_goto");
    await page.chooseInDropdown(block, "mouse-pointer");

    const activities = await activitiesAfter(pwPage, "blockChange");

    expect(activities.map((activity) => activity.action)).toEqual([
      "create",
      "blockChange",
    ]);

    // the change names the menu block inside the go to block, not the go to block the student sees
    expect(activities[1].data).toEqual({
      blockId: await page.dropdownIdOf(block),
      blockType: "motion_goto_menu",
      group: "",
      element: "field",
      name: "TO",
      oldValue: "_random_",
      newValue: "_mouse_",
    });
    expect(activities[1].data.blockId).not.toBe(await page.idOf(block));
  });

  test("reports a changed field only after a second", async ({
    page: pwPage,
  }) => {
    // The page needs 10 to 25 s to load when the other tests of the run keep every worker busy, and this
    // test then needs about as long again for its steps: the default 30 s timed out in 1 of 10 runs of
    // the filter run, with the app answering correctly (20/20 alone). More time, not a longer wait.
    test.slow();

    const { page } = await ActivityPage.load(pwPage);

    const block = await page.createNewStack("motion_goto");
    await activitiesAfter(pwPage, "create");

    await page.stopTime();
    await page.chooseInDropdown(block, "mouse-pointer");

    await page.letTimePass(900);
    expect(await postedActions(pwPage)).toEqual(["create"]);

    await page.letTimePass(200);
    expect(await postedActions(pwPage)).toEqual(["create", "blockChange"]);
  });

  test("reports a typed number once, not once for every key", async ({
    page: pwPage,
  }) => {
    const { page, taskBlocks } = await ActivityPage.load(pwPage);
    const block = taskBlocks.visualTopOfEditableStack;

    await page.typeNumber(block, "25");
    await activitiesAfter(pwPage, "blockChange");

    const activities = await activitiesUntilStop(pwPage, page);

    expect(activities.map((activity) => activity.action)).toEqual([
      "blockChange",
      "stopAll",
    ]);
    expect(activities[0].data).toEqual({
      // the number is a block of its own inside the move steps block
      blockId: expect.any(String),
      blockType: "math_number",
      group: "",
      element: "field",
      name: "NUM",
      // see the next test
      oldValue: expect.any(String),
      newValue: "25",
    });
    expect(activities[0].data.blockId).not.toBe(await page.idOf(block));
    expect(
      activities[0].solution.targets[1].blocks[await page.idOf(block)].inputs
        .STEPS,
    ).toEqual([1, [4, "25"]]);
  });

  // The app keeps the last change of a field and sends it after a second. The editor fires a change for
  // every key, so the change that is sent is the one of the last key: for 25 typed over 10 it says that
  // the value was 2 before (10 only when both keys arrive in the same tick, which no person does). The
  // platform cannot tell what the student replaced. The expectation below is the correct behavior, so the
  // test is expected to fail until this is fixed (test.fail turns an unexpected pass into a failure).
  test("reports a typed number with the value the field had before the edit", async ({
    page: pwPage,
  }) => {
    test.fail();

    const { page, taskBlocks } = await ActivityPage.load(pwPage);

    // the block moves 10 steps
    await page.typeNumber(taskBlocks.visualTopOfEditableStack, "25");

    const [changed] = await activitiesAfter(pwPage, "blockChange");

    // today: oldValue "2"
    expect(changed.data).toMatchObject({ oldValue: "10", newValue: "25" });
  });

  test("reports the changes of two different fields one after the other", async ({
    page: pwPage,
  }) => {
    const { page, taskBlocks } = await ActivityPage.load(pwPage);

    await page.typeNumber(taskBlocks.visualTopOfEditableStack, "25");
    await page.typeNumber(taskBlocks.editableBlock, "30");

    const activities = await activitiesAfter(pwPage, "blockChange", 2);

    expect(activities.map(({ action, data }) => ({ action, data }))).toEqual([
      {
        action: "blockChange",
        data: expect.objectContaining({ name: "NUM", newValue: "25" }),
      },
      {
        action: "blockChange",
        data: expect.objectContaining({ name: "NUM", newValue: "30" }),
      },
    ]);
    expect(activities[0].data.blockId).not.toBe(activities[1].data.blockId);
  });

  test("reports a changed field at once, and first, when another block action follows", async ({
    page: pwPage,
  }) => {
    const { page } = await ActivityPage.load(pwPage);

    const block = await page.createNewStack("motion_goto");
    await activitiesAfter(pwPage, "create");

    await page.stopTime();
    await page.chooseInDropdown(block, "mouse-pointer");
    await page.letTimePass(100);
    await page.createNewStack("motion_movesteps");
    await page.letTimePass(100);

    // the second of the wait is not over: the change was sent because of the new block, and before it
    const activities = await activitiesAfter(pwPage, "create", 2);

    expect(
      activities.map(({ action, data }) => `${action} ${data.blockType}`),
    ).toEqual([
      "create motion_goto",
      "blockChange motion_goto_menu",
      "create motion_movesteps",
    ]);
    expect(activities[1].id).toBeLessThan(activities[2].id);
  });

  test("reports a field that was changed and changed back within a second as one change", async ({
    page: pwPage,
  }) => {
    const { page } = await ActivityPage.load(pwPage);

    const block = await page.createNewStack("motion_goto");
    await activitiesAfter(pwPage, "create");

    await page.stopTime();
    await page.chooseInDropdown(block, "mouse-pointer");
    await page.letTimePass(300);
    await page.chooseInDropdown(block, "random position");
    await page.letTimePass(300);
    expect(await postedActions(pwPage)).toEqual(["create"]);

    await page.letTimePass(1000);

    // the field has the value it had before, and the platform is told of a change from a value it never saw
    const activities = await activitiesUntilStop(pwPage, page);

    expect(activities.map((activity) => activity.action)).toEqual([
      "create",
      "blockChange",
      "stopAll",
    ]);
    expect(activities[1].data).toMatchObject({
      name: "TO",
      oldValue: "_mouse_",
      newValue: "_random_",
    });
  });

  test("sends the project with the new value when a field is changed", async ({
    page: pwPage,
  }) => {
    const { page } = await ActivityPage.load(pwPage);

    const block = await page.createNewStack("motion_goto");
    await page.chooseInDropdown(block, "mouse-pointer");

    const activities = await activitiesAfter(pwPage, "blockChange");
    const menuId = await page.dropdownIdOf(block);

    expect(activities[0].solution.targets[1].blocks[menuId].fields.TO[0]).toBe(
      "_random_",
    );
    expect(activities[1].solution.targets[1].blocks[menuId].fields.TO[0]).toBe(
      "_mouse_",
    );
  });

  test("reports a changed field at once when the student selects another sprite", async ({
    page: pwPage,
  }) => {
    const { page } = await ActivityPage.load(pwPage);

    const block = await page.createNewStack("motion_goto");
    const menuId = await page.dropdownIdOf(block);
    await activitiesAfter(pwPage, "create");

    await page.stopTime();
    await page.chooseInDropdown(block, "mouse-pointer");
    await page.letTimePass(100);
    await page.selectSprite("Sprite2");
    await page.letTimePass(100);

    // the second of the wait is not over
    const activities = await activitiesAfter(pwPage, "blockChange");

    expect(activities.map((activity) => activity.action)).toEqual([
      "create",
      "blockChange",
    ]);
    expect(activities[1].data).toEqual({
      blockId: menuId,
      blockType: "motion_goto_menu",
      group: "",
      element: "field",
      name: "TO",
      oldValue: "_random_",
      newValue: "_mouse_",
    });
  });
});
