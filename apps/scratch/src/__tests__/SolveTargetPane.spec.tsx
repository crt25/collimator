import { test, expect } from "playwright-test-coverage";
import {
  defineCustomMessageEvent,
  MockMessageEvent,
} from "./mock-message-event";
import { TestTaskPage } from "./page-objects/test-task";
import { ScratchEditorPage } from "./page-objects/scratch-editor";
import { TargetPanePage, tileStates } from "./page-objects/target-pane";
import { loadTask } from "./helpers";
import { getBlockSelector } from "./locators";
import { sendTask } from "./rpc-helpers";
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

// The test task has Sprite1 (11 blocks, x 0) and Sprite2 (no blocks, x 150) and a stage with one backdrop.
// It allows 7 motion_movesteps, 2 motion_turnright and any number of motion_goto.
test.describe("/solve target pane", () => {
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

  test("lists one tile per sprite in task order and leaves the stage out", async ({
    page: pwPage,
  }) => {
    await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);

    await expect(pane.spriteTiles).toHaveCount(2);
    expect(await pane.spriteNames()).toEqual(["Sprite1", "Sprite2"]);
  });

  test("selects the first sprite after the load", async ({ page: pwPage }) => {
    await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);

    await expect(pane.getSpriteSelectorItem("Sprite1")).toHaveClass(
      tileStates.selected,
    );
    await expect(pane.getSpriteSelectorItem("Sprite2")).not.toHaveClass(
      tileStates.selected,
    );
    await expect(pane.stageTile).not.toHaveClass(tileStates.stageSelected);
  });

  test("shows the costume of a sprite on its tile", async ({
    page: pwPage,
  }) => {
    // in the test task both sprites wear the same costume: give Sprite2 the second costume of Sprite1
    await loadTask(
      pwPage,
      changedTask(tasks.testTask, {
        project: (project) => {
          project.targets[2].costumes[0] = {
            ...project.targets[1].costumes[1],
          };
        },
      }),
    );
    const pane = TargetPanePage.attach(pwPage);
    const imageOf = (name: string): Promise<string | null> =>
      pane
        .getSpriteSelectorItem(name)
        .locator("img")
        .first()
        .getAttribute("src");

    // the thumbnails are drawn asynchronously: wait until both are there
    await expect
      .poll(async () => ((await imageOf("Sprite1")) ?? "").length)
      .toBeGreaterThan(0);
    await expect
      .poll(async () => ((await imageOf("Sprite2")) ?? "").length)
      .toBeGreaterThan(0);

    // Sprite1 and Sprite2 have different costumes
    expect(await imageOf("Sprite1")).not.toEqual(await imageOf("Sprite2"));
  });

  test("shows the minimal stage tile with the backdrop count and no add button", async ({
    page: pwPage,
  }) => {
    await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);

    await expect(pane.stage).toContainText("Stage");
    await expect(pane.stage).toContainText("Backdrops");
    await expect(pane.stageBackdropCount).toHaveText("1");
    await expect(
      pwPage.getByRole("button", { name: "Choose a Backdrop" }),
    ).toHaveCount(0);
  });

  test("selects another sprite when its tile is clicked", async ({
    page: pwPage,
  }) => {
    const { page } = await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);
    const info = pane.spriteInfoFields;

    await pane.getSpriteSelectorItem("Sprite2").click();

    await expect(pane.getSpriteSelectorItem("Sprite2")).toHaveClass(
      tileStates.selected,
    );
    await expect(pane.getSpriteSelectorItem("Sprite1")).not.toHaveClass(
      tileStates.selected,
    );
    // Sprite2 has no blocks, and the sprite info shows its values
    await expect(page.blocksOfCurrentTarget).toHaveCount(0);
    await expect(info.name).toHaveValue("Sprite2");
    await expect(info.x).toHaveValue("150");
  });

  test("shows the blocks of the first sprite again when its tile is clicked again", async ({
    page: pwPage,
  }) => {
    const { page, task } = await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);
    const info = pane.spriteInfoFields;

    await pane.getSpriteSelectorItem("Sprite2").click();
    await expect(page.blocksOfCurrentTarget).toHaveCount(0);

    await pane.getSpriteSelectorItem("Sprite1").click();

    await expect(page.blocksOfCurrentTarget).toHaveCount(
      task.blocksOfMainTarget,
    );
    await expect(info.name).toHaveValue("Sprite1");
    await expect(info.x).toHaveValue("0");
  });

  test("highlights a sprite on the stage when its tile is clicked", async ({
    page: pwPage,
  }) => {
    await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);

    await expect(pane.stageHighlight).toHaveCount(0);

    await pane.getSpriteSelectorItem("Sprite2").click();

    await expect(pane.stageHighlight).toHaveCount(1);
  });

  test("does not highlight anything when the stage tile is clicked", async ({
    page: pwPage,
  }) => {
    await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);

    await pane.selectStage();

    // wait for the stage to be the editing target, then look for the highlight
    await expect(pane.stageTile).toHaveClass(tileStates.stageSelected);
    await expect(pane.stageHighlight).toHaveCount(0);
  });

  test("selects the stage when the minimal stage tile is clicked", async ({
    page: pwPage,
  }) => {
    const { page } = await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);

    await page.selectStage();

    await expect(pane.stageTile).toHaveClass(tileStates.stageSelected);
    await expect(pane.getSpriteSelectorItem("Sprite1")).not.toHaveClass(
      tileStates.selected,
    );
    await expect(pane.getSpriteSelectorItem("Sprite2")).not.toHaveClass(
      tileStates.selected,
    );
    // the stage has no motion blocks and no blocks of its own
    await expect(page.getBlockInToolbox("motion_movesteps")).toHaveCount(0);
    await expect(page.blocksOfCurrentTarget).toHaveCount(0);
  });

  test("shows an empty and disabled sprite info while the stage is selected", async ({
    page: pwPage,
  }) => {
    await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);
    const info = pane.spriteInfoFields;

    await expect(info.name).toHaveValue("Sprite1");

    await pane.selectStage();

    await expect(info.name).toHaveValue("");
    await expect(info.name).toBeDisabled();
    await expect(info.x).toHaveValue("");
  });

  test("keeps the scroll and zoom of the workspace of a sprite while another is selected", async ({
    page: pwPage,
  }) => {
    const { page } = await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);
    const block = page.taskBlocks.catActor.editableBlock;
    const widthOf = async (): Promise<number> =>
      (await block.boundingBox())!.width;

    const defaultWidth = await widthOf();

    await pane.zoomInButton.click();
    await pane.zoomInButton.click();
    await expect.poll(widthOf).toBeGreaterThan(defaultWidth * 1.2);
    const zoomedWidth = await widthOf();

    await pane.getSpriteSelectorItem("Sprite2").click();
    await expect(page.blocksOfCurrentTarget).toHaveCount(0);
    await pane.getSpriteSelectorItem("Sprite1").click();

    // the zoom of Sprite1 comes back and is not reset to the default
    await expect(block).toBeVisible();
    await expect.poll(widthOf).toBeCloseTo(zoomedWidth, 0);
  });

  test("does not undo into the history of another sprite after a sprite switch", async ({
    page: pwPage,
  }) => {
    const { page, task } = await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);

    await page.appendNewBlockTo(
      "motion_movesteps",
      page.taskBlocks.catActor.editableBlock,
    );
    await expect(page.blocksOfCurrentTarget).toHaveCount(
      task.blocksOfMainTarget + 1,
    );

    await pane.getSpriteSelectorItem("Sprite2").click();
    await expect(page.blocksOfCurrentTarget).toHaveCount(0);
    await pane.getSpriteSelectorItem("Sprite1").click();
    await expect(page.blocksOfCurrentTarget).toHaveCount(
      task.blocksOfMainTarget + 1,
    );

    // the undo stack was cleared by the switch: the appended block stays
    await pwPage.keyboard.press("ControlOrMeta+Z");
    await expect(page.blocksOfCurrentTarget).toHaveCount(
      task.blocksOfMainTarget + 1,
    );
  });

  test("shows the values of a sprite to students without letting them change them", async ({
    page: pwPage,
  }) => {
    await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);
    const info = pane.spriteInfoFields;

    await expect(info.name).toHaveValue("Sprite1");
    await expect(info.x).toHaveValue("0");
    await expect(info.y).toHaveValue("0");
    await expect(info.size).toHaveValue("100");
    await expect(info.direction).toHaveValue("90");

    for (const field of Object.values(info)) {
      await expect(field).toHaveCSS("pointer-events", "none");
    }
  });

  test("lets students reorder the sprites by dragging a tile", async ({
    page: pwPage,
  }) => {
    await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);

    expect((await pane.submittedTargets()).map((t) => t.name)).toEqual([
      "Stage",
      "Sprite1",
      "Sprite2",
    ]);

    await pane.drag(
      pane.getSpriteSelectorItem("Sprite2"),
      pane.getSpriteSelectorItem("Sprite1"),
    );

    // no mode check guards the reorder: it is applied in solve as well and ends up in the submission
    await expect.poll(() => pane.spriteNames()).toEqual(["Sprite2", "Sprite1"]);
    expect((await pane.submittedTargets()).map((t) => t.name)).toEqual([
      "Stage",
      "Sprite2",
      "Sprite1",
    ]);
  });

  test("copies a block dropped on another sprite into it", async ({
    page: pwPage,
  }) => {
    const { page } = await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);

    await page.appendNewBlockTo(
      "motion_movesteps",
      page.taskBlocks.catActor.editableBlock,
    );
    await pane.dragBlockOnto(
      page.blocksOfCurrentTarget.last(),
      pane.getSpriteSelectorItem("Sprite2"),
      tileStates.raised,
    );
    await pane.getSpriteSelectorItem("Sprite2").click();

    await expect(page.blocksOfCurrentTarget).toHaveCount(1);
    const sprite2 = (await pane.submittedTargets()).find(
      (target) => target.name === "Sprite2",
    )!;
    expect(TargetPanePage.blocksOf(sprite2).map((b) => b.opcode)).toEqual([
      "motion_movesteps",
    ]);
  });

  test("keeps the block in the source sprite and leaves it the editing target", async ({
    page: pwPage,
  }) => {
    const { page, task } = await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);
    const stack = page.taskBlocks.catActor.visualTopOfEditableStack;
    const blocksInStack = await page.countBlocksInSubStack(stack);

    await page.appendNewBlockTo(
      "motion_movesteps",
      page.taskBlocks.catActor.editableBlock,
    );
    await pane.dragBlockOnto(
      page.blocksOfCurrentTarget.last(),
      pane.getSpriteSelectorItem("Sprite2"),
      tileStates.raised,
    );
    await expect(pane.getSpriteSelectorItem("Sprite2")).toHaveClass(
      tileStates.receivedBlocks,
    );

    await expect(pane.getSpriteSelectorItem("Sprite1")).toHaveClass(
      tileStates.selected,
    );
    await expect(page.blocksOfCurrentTarget).toHaveCount(
      task.blocksOfMainTarget + 1,
    );
    // the dragged block is back in its stack
    await expect
      .poll(() => page.countBlocksInSubStack(stack))
      .toBe(blocksInStack + 1);
  });

  test("copies the whole stack when its top block is dropped on another sprite", async ({
    page: pwPage,
  }) => {
    const { page } = await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);

    const stack = await page.createNewStack("motion_goto");
    await page.appendNewBlockTo("motion_movesteps", stack);
    // countBlocksInSubStack counts the blocks below the top block: one is attached
    await expect.poll(() => page.countBlocksInSubStack(stack)).toBe(1);

    await pane.dragBlockOnto(
      stack,
      pane.getSpriteSelectorItem("Sprite2"),
      tileStates.raised,
    );
    await pane.getSpriteSelectorItem("Sprite2").click();

    await expect(page.blocksOfCurrentTarget).toHaveCount(2);
    const sprite2 = (await pane.submittedTargets()).find(
      (target) => target.name === "Sprite2",
    )!;
    const blocks = TargetPanePage.blocksOf(sprite2);
    expect(blocks.map((b) => b.opcode).sort()).toEqual([
      "motion_goto",
      "motion_movesteps",
    ]);
    // one stack: only the top block is a top level block
    expect(blocks.filter((b) => b.topLevel)).toHaveLength(1);
  });

  test("places a copy at the top left of a sprite that was never opened", async ({
    page: pwPage,
  }) => {
    const { page } = await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);

    await page.appendNewBlockTo(
      "motion_movesteps",
      page.taskBlocks.catActor.editableBlock,
    );
    await pane.dragBlockOnto(
      page.blocksOfCurrentTarget.last(),
      pane.getSpriteSelectorItem("Sprite2"),
      tileStates.raised,
    );
    // look at Sprite2 first: a request for the submission while the copy is made can disturb it
    await pane.getSpriteSelectorItem("Sprite2").click();
    await expect(page.blocksOfCurrentTarget).toHaveCount(1);

    const sprite2 = (await pane.submittedTargets()).find(
      (target) => target.name === "Sprite2",
    )!;
    const copy = TargetPanePage.blocksOf(sprite2)[0];

    // 30 px from the origin of the workspace at the default scale of 0.675, as the serializer rounds it
    expect({ x: copy.x, y: copy.y }).toEqual({ x: 44, y: 44 });
  });

  test("places a copy by the zoom stored for a sprite that was opened", async ({
    page: pwPage,
  }) => {
    const { page } = await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);

    // open Sprite2 and zoom its workspace in, then go back to Sprite1
    await pane.getSpriteSelectorItem("Sprite2").click();
    await expect(page.blocksOfCurrentTarget).toHaveCount(0);
    await pane.zoomInButton.click();
    await pane.zoomInButton.click();
    await pane.getSpriteSelectorItem("Sprite1").click();
    await expect(page.blocksOfCurrentTarget).not.toHaveCount(0);

    await page.appendNewBlockTo(
      "motion_movesteps",
      page.taskBlocks.catActor.editableBlock,
    );
    await pane.dragBlockOnto(
      page.blocksOfCurrentTarget.last(),
      pane.getSpriteSelectorItem("Sprite2"),
      tileStates.raised,
    );
    await pane.getSpriteSelectorItem("Sprite2").click();
    await expect(page.blocksOfCurrentTarget).toHaveCount(1);

    const sprite2 = (await pane.submittedTargets()).find(
      (target) => target.name === "Sprite2",
    )!;
    const copy = TargetPanePage.blocksOf(sprite2)[0];

    // the copy sits 30 px from the corner of the zoomed workspace: not at (44, 44), which is the
    // corner of a workspace at the default zoom (see the test of a sprite that was never opened)
    expect(copy.x).toEqual(expect.any(Number));
    expect(copy.y).toEqual(expect.any(Number));
    expect({ x: copy.x, y: copy.y }).not.toEqual({ x: 44, y: 44 });
  });

  test("lets the receiving tile glow until the pointer leaves it", async ({
    page: pwPage,
  }) => {
    const { page } = await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);
    const sprite2 = pane.getSpriteSelectorItem("Sprite2");

    await page.appendNewBlockTo(
      "motion_movesteps",
      page.taskBlocks.catActor.editableBlock,
    );
    await expect(sprite2).not.toHaveClass(tileStates.receivedBlocks);

    await pane.dragBlockOnto(
      page.blocksOfCurrentTarget.last(),
      pane.getSpriteSelectorItem("Sprite2"),
      tileStates.raised,
    );
    await expect(sprite2).toHaveClass(tileStates.receivedBlocks);

    // the pointer leaves the tile: the glow goes
    const canvas = (await page.blockCanvas.boundingBox())!;
    await pwPage.mouse.move(canvas.x + canvas.width / 2, canvas.y + 100);
    await expect(sprite2).not.toHaveClass(tileStates.receivedBlocks);
  });

  test("raises the other sprites and not the edited one during a block drag", async ({
    page: pwPage,
  }) => {
    const { page } = await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);
    const sprite1 = pane.getSpriteSelectorItem("Sprite1");
    const sprite2 = pane.getSpriteSelectorItem("Sprite2");

    await page.appendNewBlockTo(
      "motion_movesteps",
      page.taskBlocks.catActor.editableBlock,
    );
    await expect(sprite2).not.toHaveClass(tileStates.raised);

    await pane.startBlockDragOver(
      page.blocksOfCurrentTarget.last(),
      sprite2,
      tileStates.raised,
    );
    // hold the pointer on the edited tile, which is not raised, to see both
    await expect(sprite2).toHaveClass(tileStates.raised);
    await expect(sprite1).not.toHaveClass(tileStates.raised);

    await pane.dropBlock();

    // the drop makes the receiving tile glow instead; once the pointer left it no tile is raised
    const canvas = (await page.blockCanvas.boundingBox())!;
    await pwPage.mouse.move(canvas.x + canvas.width / 2, canvas.y + 100);
    await expect(sprite2).not.toHaveClass(tileStates.receivedBlocks);
    await expect(sprite2).not.toHaveClass(tileStates.raised);
    await expect(sprite1).not.toHaveClass(tileStates.raised);
  });

  test("does not copy a block dropped on the tile of the edited sprite", async ({
    page: pwPage,
  }) => {
    const { page, task } = await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);
    const moveSteps = page.enabledBlockConfigButtons.moveSteps;

    await page.appendNewBlockTo(
      "motion_movesteps",
      page.taskBlocks.catActor.editableBlock,
    );
    await expect(moveSteps).toHaveText("6");

    await pane.dragBlockOnto(
      page.blocksOfCurrentTarget.last(),
      pane.getSpriteSelectorItem("Sprite1"),
    );

    // the copy would be made by the drag end handler: read what the app holds after it
    const sprite1 = (await pane.submittedTargets()).find(
      (target) => target.name === "Sprite1",
    )!;
    expect(TargetPanePage.blocksOf(sprite1)).toHaveLength(
      task.blocksOfMainTarget + 1,
    );
    await expect(page.blocksOfCurrentTarget).toHaveCount(
      task.blocksOfMainTarget + 1,
    );
    await expect(moveSteps).toHaveText("6");
    await expect(pane.getSpriteSelectorItem("Sprite1")).not.toHaveClass(
      tileStates.receivedBlocks,
    );
  });

  test("does not copy a block dropped on the minimal stage tile", async ({
    page: pwPage,
  }) => {
    const { page } = await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);
    const moveSteps = page.enabledBlockConfigButtons.moveSteps;

    await page.appendNewBlockTo(
      "motion_movesteps",
      page.taskBlocks.catActor.editableBlock,
    );
    await expect(moveSteps).toHaveText("6");

    await pane.dragBlockOnto(page.blocksOfCurrentTarget.last(), pane.stageTile);

    const targets = await pane.submittedTargets();
    for (const name of ["Stage", "Sprite2"]) {
      expect(
        TargetPanePage.blocksOf(
          targets.find((target) => target.name === name)!,
        ),
      ).toHaveLength(0);
    }
    await expect(moveSteps).toHaveText("6");
  });

  test("moves a block dragged from the toolbox onto another sprite there without keeping it", async ({
    page: pwPage,
  }) => {
    const { page, task } = await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);
    const moveSteps = page.enabledBlockConfigButtons.moveSteps;

    await pane.dragBlockOnto(
      page.getBlockInToolbox("motion_movesteps"),
      pane.getSpriteSelectorItem("Sprite2"),
      tileStates.raised,
    );
    await expect(moveSteps).toHaveText("6");

    await pane.getSpriteSelectorItem("Sprite2").click();
    await expect(page.blocksOfCurrentTarget).toHaveCount(1);

    // the block that was made in the workspace of Sprite1 for the drag is taken back after the drop
    await pane.getSpriteSelectorItem("Sprite1").click();
    await expect(page.blocksOfCurrentTarget).toHaveCount(
      task.blocksOfMainTarget,
    );
  });

  // The copies of turnright (limit 2): one block in Sprite1 and its copy in Sprite2 use the limit up.
  const useUpTurnRightLimit = async (
    pwPage: Page,
    page: TestTaskPage,
  ): Promise<Locator> => {
    const pane = TargetPanePage.attach(pwPage);

    await page.appendNewBlockTo(
      "motion_turnright",
      page.taskBlocks.catActor.editableBlock,
    );
    // keep the block by its id: its place in the document changes when it is taken back
    const id = await page.blocksOfCurrentTarget.last().getAttribute("data-id");
    const added = pwPage.locator(getBlockSelector(id!));
    await pane.dragBlockOnto(
      added,
      pane.getSpriteSelectorItem("Sprite2"),
      tileStates.raised,
    );
    await expect(page.enabledBlockConfigButtons.turnRight).toHaveText("0");

    // leave the tile, so the next drop starts from the pointer outside of it
    const canvas = (await page.blockCanvas.boundingBox())!;
    await pwPage.mouse.move(canvas.x + canvas.width / 2, canvas.y + 100);

    return added;
  };

  test("does not copy a block that the limit refuses and does not make the tile glow", async ({
    page: pwPage,
  }) => {
    const { page } = await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);
    const sprite2 = pane.getSpriteSelectorItem("Sprite2");

    const added = await useUpTurnRightLimit(pwPage, page);
    await expect(sprite2).not.toHaveClass(tileStates.receivedBlocks);

    await pane.dragBlockOnto(
      added,
      pane.getSpriteSelectorItem("Sprite2"),
      tileStates.raised,
    );

    // Sprite2 has the one copy and not two; the submission is read after the drop was handled
    const copies = (await pane.submittedTargets()).find(
      (target) => target.name === "Sprite2",
    )!;
    expect(TargetPanePage.blocksOf(copies)).toHaveLength(1);
    // nothing was received, so the tile does not glow
    await expect(sprite2).not.toHaveClass(tileStates.receivedBlocks);
  });

  // Known bug (B18): when the limit refuses a copy the drag end never reaches the editor, so the
  // sprites stay raised, as if a block were still being dragged. The expectation below is the correct
  // behavior, so the test is expected to fail until this is fixed.
  test("takes the raised look off the tiles after a copy that the limit refuses", async ({
    page: pwPage,
  }) => {
    test.fail();

    // using up the limit and dragging is long when every worker is busy, and a timeout counts as a
    // failure of the run even in a test that is expected to fail
    test.slow();

    const { page } = await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);
    const sprite2 = pane.getSpriteSelectorItem("Sprite2");

    const added = await useUpTurnRightLimit(pwPage, page);
    await pane.dragBlockOnto(
      added,
      pane.getSpriteSelectorItem("Sprite2"),
      tileStates.raised,
    );
    await pane.submittedTargets();

    const canvas = (await page.blockCanvas.boundingBox())!;
    await pwPage.mouse.move(canvas.x + canvas.width / 2, canvas.y + 100);

    // the drag has ended long ago, so the failure does not need the long default wait
    await expect(sprite2).not.toHaveClass(tileStates.raised, { timeout: 3000 });
  });

  test("does not select a tile that was dragged a little and keeps the order of the sprites", async ({
    page: pwPage,
  }) => {
    await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);
    const sprite2 = pane.getSpriteSelectorItem("Sprite2");
    const box = (await sprite2.boundingBox())!;

    await pwPage.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await pwPage.mouse.down();
    await pwPage.mouse.move(
      box.x + box.width / 2 + 4,
      box.y + box.height / 2 + 4,
      {
        steps: 3,
      },
    );
    await pwPage.mouse.up();

    // the order is untouched
    expect(await pane.spriteNames()).toEqual(["Sprite1", "Sprite2"]);
    await expect(pane.getSpriteSelectorItem("Sprite1")).toHaveClass(
      tileStates.selected,
    );
    await expect(sprite2).not.toHaveClass(tileStates.selected);
  });

  test("works with a single sprite", async ({ page: pwPage }) => {
    await loadTask(pwPage, tasks.assertionTask);
    const pane = TargetPanePage.attach(pwPage);

    await expect(pane.spriteTiles).toHaveCount(1);
    await expect(pane.getSpriteSelectorItem("Sprite1")).toHaveClass(
      tileStates.selected,
    );
  });

  test("shows the sprites of a task that is loaded into a page that already has one", async ({
    page: pwPage,
  }) => {
    const { page } = await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);

    await pane.getSpriteSelectorItem("Sprite2").click();
    await expect(pane.getSpriteSelectorItem("Sprite2")).toHaveClass(
      tileStates.selected,
    );

    await sendTask(pwPage, tasks.assertionTask.file, { id: 5 });

    await expect(pane.spriteTiles).toHaveCount(1);
    expect(await pane.spriteNames()).toEqual(["Sprite1"]);
    await expect(pane.getSpriteSelectorItem("Sprite1")).toHaveClass(
      tileStates.selected,
    );
    await expect(pane.spriteInfoFields.name).toHaveValue("Sprite1");
    // the blocks of the new task are shown
    await expect(page.blocksOfCurrentTarget).not.toHaveCount(0);
  });

  test("offers students no context menu on a tile", async ({
    page: pwPage,
  }) => {
    await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);

    await pane.openContextMenu("Sprite2");

    await expect(pwPage.getByRole("menuitem")).toHaveCount(0);
    await expect(pwPage.getByRole("menu")).toHaveCount(0);
  });

  test("covers the sprite pane with the stage in full screen", async ({
    page: pwPage,
  }) => {
    const { page } = await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);
    const isTopmost = (): Promise<boolean> =>
      pane.getSpriteSelectorItem("Sprite1").evaluate((tile) => {
        const box = tile.getBoundingClientRect();
        const top = document.elementFromPoint(
          box.x + box.width / 2,
          box.y + box.height / 2,
        );

        return top !== null && tile.contains(top);
      });

    expect(await isTopmost()).toBe(true);

    await page.enableFullScreen();
    await expect(page.unFullscreenButton).toHaveCount(1);

    // the pane is still in the page, but the full screen stage lies over it
    expect(await isTopmost()).toBe(false);

    await page.disableFullScreen();
    await expect.poll(isTopmost).toBe(true);
  });
});
