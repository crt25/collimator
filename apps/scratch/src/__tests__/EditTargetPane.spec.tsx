import { Buffer } from "buffer";
import * as fs from "fs";
import * as path from "path";
import JSZip from "jszip";
import { test, expect } from "playwright-test-coverage";
import {
  defineCustomMessageEvent,
  MockMessageEvent,
} from "./mock-message-event";
import { TestTaskPage } from "./page-objects/test-task";
import { ScratchEditorPage } from "./page-objects/scratch-editor";
import {
  TargetPanePage,
  tileStates,
  tinyWav,
} from "./page-objects/target-pane";

declare global {
  interface Window {
    // we store posted messages on the window object instead of actually posting so we can assert on them
    postedMessages: { message: unknown; options: unknown }[];
    MockMessageEvent: typeof MockMessageEvent;
  }
}

const TASK_DIR = path.resolve(__dirname, "tasks", "test-task");
// the first costume of Sprite1 in the test task
const COSTUME_FILE = "bcf454acf82e4504149f7ffe07081dbc.svg";
const SECOND_COSTUME_FILE = "0fb9be3e8397c983338cb71dc84d0b25.svg";

// The test task has Sprite1 (11 blocks, 2 costumes, x 0), Sprite2 (no blocks, 1 costume, x 150) and a stage
// with one backdrop. In edit mode the toolbox holds every block and nothing is limited.
test.describe("/edit target pane", () => {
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

  test("shows the full stage tile, the add menus and the delete button of the selected sprite only", async ({
    page: pwPage,
  }) => {
    await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);

    await expect(
      pwPage.getByRole("button", { name: "Choose a Backdrop" }).first(),
    ).toBeVisible();
    await expect(
      pwPage.getByRole("button", { name: "Choose a Sprite" }).first(),
    ).toBeVisible();

    await expect(pane.deleteButtons).toHaveCount(1);
    await expect(
      pane.getSpriteSelectorItem("Sprite1").locator(pane.deleteButtons),
    ).toHaveCount(1);
    await expect(
      pane.getSpriteSelectorItem("Sprite2").locator(pane.deleteButtons),
    ).toHaveCount(0);
  });

  test("selects the stage when the full stage tile is clicked", async ({
    page: pwPage,
  }) => {
    await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);

    await pane.stageTileHeader.click();

    await expect(pane.stageTile).toHaveClass(tileStates.stageSelected);
    await expect(pane.getSpriteSelectorItem("Sprite1")).not.toHaveClass(
      tileStates.selected,
    );
    // the stage has backdrops and no costumes
    await expect(pane.tab("Backdrops")).toHaveCount(1);
    await expect(pane.tab("Costumes")).toHaveCount(0);
  });

  test("shows an empty and disabled sprite info while the stage is selected", async ({
    page: pwPage,
  }) => {
    const { page } = await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);
    const info = pane.spriteInfoFields;

    await expect(info.name).toHaveValue("Sprite1");

    await page.selectStage();

    await expect(info.name).toHaveValue("");
    await expect(info.name).toBeDisabled();
    await expect(info.x).toHaveValue("");
  });

  test("shows the position of the selected sprite in the position blocks of the toolbox", async ({
    page: pwPage,
  }) => {
    const { page } = await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);
    const gotoXY = async (): Promise<string> =>
      (
        await page
          .getBlockInToolbox("motion_gotoxy")
          .locator("text")
          .allTextContents()
      ).join(" ");

    await expect.poll(gotoXY).toContain("0");
    expect(await gotoXY()).not.toContain("150");

    await pane.getSpriteSelectorItem("Sprite2").click();

    // the toolbox is refreshed after a short delay
    await expect.poll(gotoXY).toContain("150");

    await pane.getSpriteSelectorItem("Sprite1").click();
    await expect.poll(gotoXY).not.toContain("150");
  });

  test("moves the sprite to the x and y typed into the sprite info", async ({
    page: pwPage,
  }) => {
    await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);
    const info = pane.spriteInfoFields;

    await info.x.fill("25");
    await info.x.press("Enter");
    await info.y.fill("-40");
    await info.y.press("Enter");

    await expect(info.x).toHaveValue("25");
    await expect(info.y).toHaveValue("-40");
    const sprite1 = (await pane.exportedTargets()).find(
      (target) => target.name === "Sprite1",
    )!;
    expect({ x: sprite1.x, y: sprite1.y }).toEqual({ x: 25, y: -40 });
  });

  test("applies the size and direction typed into the sprite info", async ({
    page: pwPage,
  }) => {
    await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);
    const info = pane.spriteInfoFields;

    await info.size.fill("50");
    await info.size.press("Enter");
    await info.direction.fill("45");
    await info.direction.press("Enter");

    await expect(info.size).toHaveValue("50");
    await expect(info.direction).toHaveValue("45");
    const sprite1 = (await pane.exportedTargets()).find(
      (target) => target.name === "Sprite1",
    )!;
    expect({ size: sprite1.size, direction: sprite1.direction }).toEqual({
      size: 50,
      direction: 45,
    });
  });

  test("hides and shows the sprite with the buttons of the sprite info", async ({
    page: pwPage,
  }) => {
    await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);
    const visibleInExport = async (): Promise<boolean | undefined> =>
      (await pane.exportedTargets()).find(
        (target) => target.name === "Sprite1",
      )!.visible;

    await pane.hideSpriteButton.click();
    await expect(pane.hideSpriteButton).toHaveAttribute("aria-pressed", "true");
    expect(await visibleInExport()).toBe(false);

    await pane.showSpriteButton.click();
    await expect(pane.showSpriteButton).toHaveAttribute("aria-pressed", "true");
    expect(await visibleInExport()).toBe(true);
  });

  test("applies the rotation style chosen in the direction popover", async ({
    page: pwPage,
  }) => {
    await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);
    const rotationStyle = async (): Promise<string | undefined> =>
      (await pane.exportedTargets()).find(
        (target) => target.name === "Sprite1",
      )!.rotationStyle;

    await pane.spriteInfoFields.direction.click();
    await pane.rotationStyleButton("Left/Right").click();
    await expect(pane.rotationStyleButton("Left/Right")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(await rotationStyle()).toBe("left-right");

    await pane.rotationStyleButton("Do not rotate").click();
    expect(await rotationStyle()).toBe("don't rotate");
  });

  test("renames the selected sprite and its tile", async ({ page: pwPage }) => {
    await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);

    await pane.spriteInfoFields.name.fill("Cat");
    await pane.spriteInfoFields.name.press("Enter");

    await expect.poll(() => pane.spriteNames()).toEqual(["Cat", "Sprite2"]);
    expect((await pane.exportedTargets()).map((target) => target.name)).toEqual(
      ["Stage", "Cat", "Sprite2"],
    );
  });

  test("gives a sprite renamed to a name that is taken another name", async ({
    page: pwPage,
  }) => {
    await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);

    await pane.spriteInfoFields.name.fill("Sprite2");
    await pane.spriteInfoFields.name.press("Enter");

    // the VM makes the name unique
    await expect.poll(() => pane.spriteNames()).toEqual(["Sprite3", "Sprite2"]);
    await expect(pane.spriteInfoFields.name).toHaveValue("Sprite3");
  });

  test("deletes the selected sprite at once, without a confirmation", async ({
    page: pwPage,
  }) => {
    // Loading the page takes most of the default 30 s when every worker is busy: this test timed out in
    // 1 of 10 runs of the filter run (20/20 alone).
    test.slow();

    const { page } = await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);

    await pane.deleteButtons.click();

    await expect.poll(() => pane.spriteNames()).toEqual(["Sprite2"]);
    await expect(pwPage.getByRole("dialog")).toHaveCount(0);
    await expect(pane.getSpriteSelectorItem("Sprite2")).toHaveClass(
      tileStates.selected,
    );
    await expect(page.blocksOfCurrentTarget).toHaveCount(0);
    expect((await pane.exportedTargets()).map((target) => target.name)).toEqual(
      ["Stage", "Sprite2"],
    );
  });

  test("selects the stage after the last sprite was deleted", async ({
    page: pwPage,
  }) => {
    await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);

    await pane.deleteButtons.click();
    await expect.poll(() => pane.spriteNames()).toEqual(["Sprite2"]);
    await pane.deleteButtons.click();

    await expect(pane.spriteTiles).toHaveCount(0);
    await expect(pane.stageTile).toHaveClass(tileStates.stageSelected);
    await expect(pane.spriteInfoFields.name).toBeDisabled();
    await expect(pane.addSpriteMainButton).toBeVisible();
  });

  test("offers duplicate, export and delete in the context menu of a tile", async ({
    page: pwPage,
  }) => {
    await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);

    await pane.openContextMenu("Sprite2");

    await expect(pwPage.getByRole("menuitem")).toHaveText([
      "duplicate",
      "export",
      "delete",
    ]);
  });

  test("duplicates a sprite with its blocks and selects the copy", async ({
    page: pwPage,
  }) => {
    const { page, task } = await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);

    await pane.openContextMenu("Sprite1");
    await pane.contextMenuItem("duplicate").click();

    await expect
      .poll(() => pane.spriteNames())
      .toEqual(["Sprite1", "Sprite2", "Sprite3"]);
    await expect(pane.getSpriteSelectorItem("Sprite3")).toHaveClass(
      tileStates.selected,
    );
    await expect(page.blocksOfCurrentTarget).toHaveCount(
      task.blocksOfMainTarget,
    );
  });

  test("deletes a sprite that is not selected from its context menu", async ({
    page: pwPage,
  }) => {
    const { page, task } = await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);

    await pane.openContextMenu("Sprite2");
    await pane.contextMenuItem("delete").click();

    await expect.poll(() => pane.spriteNames()).toEqual(["Sprite1"]);
    await expect(pane.getSpriteSelectorItem("Sprite1")).toHaveClass(
      tileStates.selected,
    );
    await expect(page.blocksOfCurrentTarget).toHaveCount(
      task.blocksOfMainTarget,
    );
  });

  test("exports a sprite as a sprite3 file named after it", async ({
    page: pwPage,
  }) => {
    await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);

    const download = pwPage.waitForEvent("download");
    await pane.openContextMenu("Sprite1");
    await pane.contextMenuItem("export").click();
    const file = await download;

    expect(file.suggestedFilename()).toBe("Sprite1.sprite3");
    const zip = await JSZip.loadAsync(fs.readFileSync((await file.path())!));
    const sprite = JSON.parse(await zip.file("sprite.json")!.async("string"));
    expect(sprite.name).toBe("Sprite1");
  });

  test("opens the sprite library and closes it again", async ({
    page: pwPage,
  }) => {
    await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);
    await pane.serveLibraryAssets();

    await expect(pane.spriteLibrary.getByRole("dialog")).toHaveCount(0);
    await pane.addSpriteMainButton.click();
    await expect(
      pane.spriteLibrary.getByRole("dialog", { name: "Choose a Sprite" }),
    ).toBeVisible();

    await pane.spriteLibrary.getByText("Back", { exact: true }).click();

    await expect(pane.spriteLibrary.getByRole("dialog")).toHaveCount(0);
    expect(await pane.spriteNames()).toEqual(["Sprite1", "Sprite2"]);
  });

  test("adds the sprite chosen in the library and selects it", async ({
    page: pwPage,
  }) => {
    // the library with its hundreds of thumbnails is slow to open when every worker is busy
    test.slow();

    await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);
    await pane.serveLibraryAssets();

    await pane.addSpriteMainButton.click();
    await pane.spriteLibrary
      .locator('[class*="library-item_library-item_"]')
      .first()
      .click();

    await expect(pane.spriteTiles).toHaveCount(3);
    const names = await pane.spriteNames();
    expect(names.slice(0, 2)).toEqual(["Sprite1", "Sprite2"]);
    await expect(pane.getSpriteSelectorItem(names[2])).toHaveClass(
      tileStates.selected,
    );
    await expect(pane.spriteLibrary.getByRole("dialog")).toHaveCount(0);
  });

  // Known bug (B19): the tab that the app asks for after a sprite was added is not shown, because the tabs
  // are not told which one is selected. The expectation below is what the editor does in Scratch (it
  // returns to the code tab), so the test is expected to fail until this is fixed.
  test("returns to the code tab after a sprite from the library was added", async ({
    page: pwPage,
  }) => {
    test.fail();

    // as above: a timeout counts as a failure of the run even in a test that is expected to fail
    test.slow();

    await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);
    await pane.serveLibraryAssets();

    await pane.tab("Costumes").click();
    await expect(pane.selectedTab).toHaveText("Costumes");
    await pane.addSpriteMainButton.click();
    await pane.spriteLibrary
      .locator('[class*="library-item_library-item_"]')
      .first()
      .click();
    await expect(pane.spriteTiles).toHaveCount(3);

    await expect(pane.selectedTab).toHaveText("Code", { timeout: 3000 });
  });

  test("adds an empty sprite and selects it when Paint is chosen", async ({
    page: pwPage,
  }) => {
    await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);

    await (await pane.addMenuItem("Paint")).click();

    await expect
      .poll(() => pane.spriteNames())
      .toEqual(["Sprite1", "Sprite2", "Sprite3"]);
    await expect(pane.getSpriteSelectorItem("Sprite3")).toHaveClass(
      tileStates.selected,
    );
    const sprite3 = (await pane.exportedTargets()).find(
      (target) => target.name === "Sprite3",
    )!;
    expect(PaneBlocks(sprite3)).toBe(0);
  });

  // Known bug (B19): the tab that the app asks for after Paint is not shown, because the tabs are not
  // told which one is selected. The expectation below is what the editor does in Scratch, so the test is
  // expected to fail until this is fixed.
  test("opens the costumes tab after Paint", async ({ page: pwPage }) => {
    test.fail();

    await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);

    await (await pane.addMenuItem("Paint")).click();
    await expect(pane.getSpriteSelectorItem("Sprite3")).toHaveClass(
      tileStates.selected,
    );

    await expect(pane.selectedTab).toHaveText("Costumes", { timeout: 3000 });
  });

  test("adds one random sprite when Surprise is chosen", async ({
    page: pwPage,
  }) => {
    await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);
    await pane.serveLibraryAssets();

    await (await pane.addMenuItem("Surprise")).click();

    await expect(pane.spriteTiles).toHaveCount(3);
    const names = await pane.spriteNames();
    await expect(pane.getSpriteSelectorItem(names[2])).toHaveClass(
      tileStates.selected,
    );
  });

  test("adds a sprite named after an uploaded image file", async ({
    page: pwPage,
  }) => {
    await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);

    await pane.spriteFileInput.setInputFiles({
      name: "robot.svg",
      mimeType: "image/svg+xml",
      buffer: fs.readFileSync(path.join(TASK_DIR, COSTUME_FILE)),
    });

    await expect
      .poll(() => pane.spriteNames())
      .toEqual(["Sprite1", "Sprite2", "robot"]);
    await expect(pane.getSpriteSelectorItem("robot")).toHaveClass(
      tileStates.selected,
    );
    // the importing alert is gone again
    await expect(pwPage.getByText(/Importing/)).toHaveCount(0);
  });

  test("adds one sprite for every uploaded file", async ({ page: pwPage }) => {
    await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);

    await pane.spriteFileInput.setInputFiles([
      {
        name: "robot.svg",
        mimeType: "image/svg+xml",
        buffer: fs.readFileSync(path.join(TASK_DIR, COSTUME_FILE)),
      },
      {
        name: "ghost.svg",
        mimeType: "image/svg+xml",
        buffer: fs.readFileSync(path.join(TASK_DIR, SECOND_COSTUME_FILE)),
      },
    ]);

    await expect(pane.spriteTiles).toHaveCount(4);
    expect((await pane.spriteNames()).sort()).toEqual([
      "Sprite1",
      "Sprite2",
      "ghost",
      "robot",
    ]);
    await expect(pwPage.getByText(/Importing/)).toHaveCount(0);
  });

  // Known quirk (Q21): a file the editor cannot read is dropped without any message to the teacher.
  test("adds no sprite and shows no message for an upload that is not a sprite file", async ({
    page: pwPage,
  }) => {
    await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);

    await pane.spriteFileInput.setInputFiles({
      name: "broken.sprite3",
      mimeType: "application/octet-stream",
      buffer: Buffer.from("this is not a zip file"),
    });
    // a good file after the broken one shows that the broken one was handled (and gave nothing)
    await pane.spriteFileInput.setInputFiles({
      name: "robot.svg",
      mimeType: "image/svg+xml",
      buffer: fs.readFileSync(path.join(TASK_DIR, COSTUME_FILE)),
    });

    await expect
      .poll(() => pane.spriteNames())
      .toEqual(["Sprite1", "Sprite2", "robot"]);
    // the importing alert is gone and no error alert took its place
    await expect(pane.alerts).toHaveCount(0);
  });

  // Known quirk (Q22): every export leaves anchor elements in the body of the page.
  test("leaves anchor elements in the page for every sprite export", async ({
    page: pwPage,
  }) => {
    await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);
    const exportSprite1 = async (): Promise<void> => {
      const download = pwPage.waitForEvent("download");
      await pane.openContextMenu("Sprite1");
      await pane.contextMenuItem("export").click();
      await download;
    };

    await expect(pane.bodyAnchors).toHaveCount(0);

    await exportSprite1();
    await expect.poll(() => pane.bodyAnchors.count()).toBeGreaterThan(0);
    const afterOne = await pane.bodyAnchors.count();

    await exportSprite1();
    await expect.poll(() => pane.bodyAnchors.count()).toBeGreaterThan(afterOne);
  });

  test("reorders the sprites when a tile is dragged onto another", async ({
    page: pwPage,
  }) => {
    await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);

    await pane.drag(
      pane.getSpriteSelectorItem("Sprite2"),
      pane.getSpriteSelectorItem("Sprite1"),
    );

    await expect.poll(() => pane.spriteNames()).toEqual(["Sprite2", "Sprite1"]);
    expect((await pane.exportedTargets()).map((target) => target.name)).toEqual(
      ["Stage", "Sprite2", "Sprite1"],
    );
  });

  test("reorders the sprites after one of them was renamed", async ({
    page: pwPage,
  }) => {
    await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);

    await pane.spriteInfoFields.name.fill("Cat");
    await pane.spriteInfoFields.name.press("Enter");
    await expect.poll(() => pane.spriteNames()).toEqual(["Cat", "Sprite2"]);

    await pane.drag(
      pane.getSpriteSelectorItem("Sprite2"),
      pane.getSpriteSelectorItem("Cat"),
    );

    await expect.poll(() => pane.spriteNames()).toEqual(["Sprite2", "Cat"]);
    expect((await pane.exportedTargets()).map((target) => target.name)).toEqual(
      ["Stage", "Sprite2", "Cat"],
    );
  });

  test("copies a block dropped on another sprite without a limit", async ({
    page: pwPage,
  }) => {
    const { page, task } = await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);
    const stack = page.taskBlocks.catActor.visualTopOfEditableStack;
    const blocksInStack = (await page.countBlocksInSubStack(stack)) + 1;

    await pane.dragBlockOnto(
      stack,
      pane.getSpriteSelectorItem("Sprite2"),
      tileStates.raised,
    );
    await pane.getSpriteSelectorItem("Sprite2").click();

    await expect(page.blocksOfCurrentTarget).toHaveCount(blocksInStack);
    await pane.getSpriteSelectorItem("Sprite1").click();
    await expect(page.blocksOfCurrentTarget).toHaveCount(
      task.blocksOfMainTarget,
    );
  });

  test("copies a block dropped on the full stage tile to the stage", async ({
    page: pwPage,
  }) => {
    const { page } = await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);

    await pane.dragBlockOnto(
      page.taskBlocks.catActor.editableBlock,
      pane.stageTile,
    );
    await pane.stageTileHeader.click();

    await expect(page.blocksOfCurrentTarget).toHaveCount(1);
  });

  test("copies a costume dragged onto another sprite to it", async ({
    page: pwPage,
  }) => {
    await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);

    await pane.tab("Costumes").click();
    await expect(pane.assetItems).toHaveCount(2);
    await pane.drag(
      pane.assetItems.first(),
      pane.getSpriteSelectorItem("Sprite2"),
    );

    await expect
      .poll(async () => costumeCounts(await pane.exportedTargets()))
      .toEqual({ Sprite1: 2, Sprite2: 2 });
    // the edited sprite and the tab are the same
    await expect(pane.getSpriteSelectorItem("Sprite1")).toHaveClass(
      tileStates.selected,
    );
    await expect(pane.selectedTab).toHaveText("Costumes");
  });

  test("duplicates a costume dropped on its own sprite", async ({
    page: pwPage,
  }) => {
    await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);

    await pane.tab("Costumes").click();
    await expect(pane.assetItems).toHaveCount(2);
    await pane.drag(
      pane.assetItems.first(),
      pane.getSpriteSelectorItem("Sprite1"),
    );

    await expect(pane.assetItems).toHaveCount(3);
  });

  test("raises every tile, the edited one too, while a costume is dragged", async ({
    page: pwPage,
  }) => {
    await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);
    const sprite1 = pane.getSpriteSelectorItem("Sprite1");
    const sprite2 = pane.getSpriteSelectorItem("Sprite2");

    await pane.tab("Costumes").click();
    await expect(pane.assetItems).toHaveCount(2);
    await expect(sprite1).not.toHaveClass(tileStates.raised);

    await pane.startDrag(pane.assetItems.first(), sprite2);

    await expect(sprite1).toHaveClass(tileStates.raised);
    await expect(sprite2).toHaveClass(tileStates.raised);

    await pwPage.mouse.up();
  });

  test("copies a sound dragged onto another sprite to it", async ({
    page: pwPage,
  }) => {
    await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);

    // the test task has no sound: give Sprite1 one through the sounds tab
    await pane.tab("Sounds").click();
    await pane.soundFileInput.setInputFiles({
      name: "beep.wav",
      mimeType: "audio/wav",
      buffer: tinyWav(),
    });
    await expect(pane.assetItems).toHaveCount(1);

    await pane.drag(
      pane.assetItems.first(),
      pane.getSpriteSelectorItem("Sprite2"),
    );

    await expect
      .poll(async () => soundCounts(await pane.exportedTargets()))
      .toEqual({ Sprite1: 1, Sprite2: 1 });
  });

  test("copies a costume dropped on the full stage tile as a backdrop", async ({
    page: pwPage,
  }) => {
    await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);

    await pane.tab("Costumes").click();
    await expect(pane.assetItems).toHaveCount(2);
    await pane.drag(pane.assetItems.first(), pane.stageTile);

    await expect(pane.stageBackdropCount).toHaveText("2");
    expect(
      (await pane.exportedTargets()).find((target) => target.isStage)!.costumes,
    ).toHaveLength(2);
  });
});

const costumeCounts = (
  targets: { name: string; isStage: boolean; costumes: unknown[] }[],
): Record<string, number> =>
  Object.fromEntries(
    targets
      .filter((target) => !target.isStage)
      .map((target) => [target.name, target.costumes.length]),
  );

const soundCounts = (
  targets: { name: string; isStage: boolean; sounds: unknown[] }[],
): Record<string, number> =>
  Object.fromEntries(
    targets
      .filter((target) => !target.isStage)
      .map((target) => [target.name, target.sounds.length]),
  );

function PaneBlocks(
  target: Parameters<typeof TargetPanePage.blocksOf>[0],
): number {
  return TargetPanePage.blocksOf(target).length;
}
