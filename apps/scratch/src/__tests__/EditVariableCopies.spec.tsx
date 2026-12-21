import { test, expect } from "playwright-test-coverage";
import { defineCustomMessageEvent } from "./mock-message-event";
import {
  buildTask,
  getSavedCrtConfig,
  loadTaskFile,
  openRoute,
  setVariableBlock,
} from "./lock-state-helpers";
import { ScratchEditorPage } from "./page-objects/scratch-editor";
import type { Locator, Page } from "playwright/test";

// the VM names the copy of a sprite variable on the stage like this
const stageCopy = (id: string): string => `StageVarFromLocal_${id}`;
// ours for a copy on a sprite: the id of the sprite (20 characters) and the original id follow
const spriteCopy = (id: string, spriteId = "a".repeat(20)): string =>
  `SpriteVarFromLocal_${spriteId}${id}`;

const base = { "`jEk@4|i[#Fk?(8x)AV.-my variable": "free" } as const;

class EditPage extends ScratchEditorPage {
  constructor(page: Page) {
    super(page);
  }

  /** Like dragBlockToSprite, onto the stage selector. */
  async dragBlockToStage(block: Locator): Promise<void> {
    await this.scrollBlockIntoView(block);

    const box = (await block.boundingBox())!;

    await this.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await this.page.mouse.down();
    await this.page.mouse.move(box.x + 100, box.y + 100, { steps: 5 });
    await this.stage.hover({ force: true });
    await this.page.waitForTimeout(500);
    await this.page.mouse.up();
  }
}

/** The set-variable block that is dragged around. */
const setter = (page: Page): Locator =>
  page.locator("svg.blocklySvg g.blocklyDraggable[data-id='setter']");

test.describe("/edit lock states of copies of task variables", () => {
  test.beforeEach(async ({ page, baseURL }) => {
    await defineCustomMessageEvent(page);
    await openRoute(page, baseURL!, "edit");
  });

  test("gives a copy on the stage the lock state of its original when the task loads", async ({
    page,
  }) => {
    await loadTaskFile(
      page,
      await buildTask({
        variables: {
          Sprite1: { orig: ["secret", 1] },
          Stage: { [stageCopy("orig")]: ["secret", 1] },
        },
        crt: { lockStateByVariableId: { orig: "hidden" } },
      }),
    );

    expect((await getSavedCrtConfig(page)).lockStateByVariableId).toEqual({
      ...base,
      orig: "hidden",
      [stageCopy("orig")]: "hidden",
    });
  });

  test("gives a copy on a sprite the lock state of its original when the task loads", async ({
    page,
  }) => {
    await loadTaskFile(
      page,
      await buildTask({
        variables: {
          Sprite1: { orig: ["secret", 1] },
          Sprite2: { [spriteCopy("orig")]: ["secret", 1] },
        },
        crt: { lockStateByVariableId: { orig: "shared" } },
      }),
    );

    expect((await getSavedCrtConfig(page)).lockStateByVariableId).toEqual({
      ...base,
      orig: "shared",
      [spriteCopy("orig")]: "shared",
    });
  });

  test("follows a copy of a copy back to the original", async ({ page }) => {
    const copyOfCopy = stageCopy(spriteCopy("orig"));

    await loadTaskFile(
      page,
      await buildTask({
        variables: {
          Sprite1: { orig: ["secret", 1] },
          Stage: { [copyOfCopy]: ["secret", 1] },
        },
        crt: { lockStateByVariableId: { orig: "hidden" } },
      }),
    );

    expect(
      (await getSavedCrtConfig(page)).lockStateByVariableId[copyOfCopy],
    ).toBe("hidden");
  });

  test("leaves a copy whose original is unknown free", async ({ page }) => {
    await loadTaskFile(
      page,
      await buildTask({
        variables: { Stage: { [stageCopy("unknown")]: ["secret", 1] } },
        crt: { lockStateByVariableId: {} },
      }),
    );

    expect(
      (await getSavedCrtConfig(page)).lockStateByVariableId[
        stageCopy("unknown")
      ],
    ).toBe("free");
  });

  test("keeps the own lock state of a copy", async ({ page }) => {
    await loadTaskFile(
      page,
      await buildTask({
        variables: {
          Sprite1: { orig: ["secret", 1] },
          Stage: { [stageCopy("orig")]: ["secret", 1] },
        },
        crt: {
          lockStateByVariableId: {
            orig: "hidden",
            [stageCopy("orig")]: "shared",
          },
        },
      }),
    );

    expect(
      (await getSavedCrtConfig(page)).lockStateByVariableId[stageCopy("orig")],
    ).toBe("shared");
  });

  test("keeps the lock state of a variable when a sprite is duplicated", async ({
    page,
  }) => {
    const editor = new EditPage(page);

    await loadTaskFile(
      page,
      await buildTask({
        variables: { Sprite1: { orig: ["secret", 1] } },
        crt: { lockStateByVariableId: { orig: "hidden" } },
      }),
    );

    await editor.getSpriteSelectorItem("Sprite1").click({ button: "right" });
    await page.getByText("duplicate", { exact: true }).click();
    await expect(editor.getSpriteSelectorItem("Sprite3")).toHaveCount(1);

    const states = Object.values(
      (await getSavedCrtConfig(page)).lockStateByVariableId,
    );

    // the original and the copy of the variable
    expect(states.filter((state) => state === "hidden")).toHaveLength(2);
  });

  test("gives the copy of a variable the lock state when a script is dragged to another sprite", async ({
    page,
  }) => {
    const editor = new EditPage(page);

    await loadTaskFile(
      page,
      await buildTask({
        variables: { Sprite1: { orig: ["shared-var", 1] } },
        blocks: { Sprite1: { setter: setVariableBlock("shared-var", "orig") } },
        crt: { lockStateByVariableId: { orig: "shared" } },
      }),
    );

    await editor.getSpriteSelectorItem("Sprite2").click();
    const before = await editor.blocksOfCurrentTarget.count();
    await editor.getSpriteSelectorItem("Sprite1").click();

    await editor.dragBlockToSprite(setter(page), "Sprite2");

    await editor.getSpriteSelectorItem("Sprite2").click();
    await expect(editor.blocksOfCurrentTarget).toHaveCount(before + 1);

    expect(
      Object.entries(
        (await getSavedCrtConfig(page)).lockStateByVariableId,
      ).filter(([id]) => id.startsWith("SpriteVarFromLocal_")),
    ).toEqual([[expect.stringMatching(/orig$/), "shared"]]);
  });

  test("gives the copy of a variable the lock state when a script is dragged to the stage", async ({
    page,
  }) => {
    const editor = new EditPage(page);

    await loadTaskFile(
      page,
      await buildTask({
        variables: { Sprite1: { orig: ["shared-var", 1] } },
        blocks: { Sprite1: { setter: setVariableBlock("shared-var", "orig") } },
        crt: { lockStateByVariableId: { orig: "hidden" } },
      }),
    );

    await editor.selectStage();
    const before = await editor.blocksOfCurrentTarget.count();
    await editor.getSpriteSelectorItem("Sprite1").click();

    await editor.dragBlockToStage(setter(page));

    await editor.selectStage();
    await expect(editor.blocksOfCurrentTarget).toHaveCount(before + 1);

    expect(
      (await getSavedCrtConfig(page)).lockStateByVariableId[stageCopy("orig")],
    ).toBe("hidden");
  });
});
