import { Buffer } from "buffer";
import JSZip from "jszip";
import { test, expect } from "playwright-test-coverage";
import {
  defineCustomMessageEvent,
  MockMessageEvent,
} from "./mock-message-event";
import { ScratchEditorPage } from "./page-objects/scratch-editor";
import tasks from "./tasks";
import type { Page } from "playwright/test";

declare global {
  interface Window {
    MockMessageEvent: typeof MockMessageEvent;
  }
}

const HIDDEN = "hidden-score";
const OWN = "own-score";

/** A "(score) of (sprite)" block on the workspace. */
const sensingOf = (
  id: string,
  sprite: string,
  y: number,
): Record<string, unknown> => ({
  [id]: {
    opcode: "sensing_of",
    next: null,
    parent: null,
    inputs: { OBJECT: [1, `${id}-menu`] },
    fields: { PROPERTY: ["score", null] },
    shadow: false,
    topLevel: true,
    x: 150,
    y,
  },
  [`${id}-menu`]: {
    opcode: "sensing_of_object_menu",
    next: null,
    parent: id,
    inputs: {},
    fields: { OBJECT: [sprite, null] },
    shadow: true,
    topLevel: false,
  },
});

/**
 * The stage has a hidden "score", Sprite2 an unrestricted one. Sprite1's
 * workspace reads the one of Sprite2 once and, as a teacher block, the hidden one.
 */
const task = async (): Promise<Buffer> => {
  const zip = await JSZip.loadAsync(await tasks.testTask.file);
  const project = JSON.parse(await zip.file("project.json")!.async("string"));
  const sprite = (name: string) =>
    project.targets.find((t: { name: string }) => t.name === name);

  sprite("Stage").variables = { [HIDDEN]: ["score", 42] };
  sprite("Sprite2").variables = { [OWN]: ["score", 1] };
  sprite("Sprite1").blocks = {
    ...sensingOf("switched", "Sprite2", 100),
    ...sensingOf("untouched", "_stage_", 250),
    answer: {
      opcode: "sensing_answer",
      next: null,
      parent: null,
      inputs: {},
      fields: {},
      shadow: false,
      topLevel: true,
      x: 150,
      y: 400,
    },
  };
  zip.file("project.json", JSON.stringify(project));
  zip.file(
    "crt.json",
    JSON.stringify({
      allowedBlocks: {},
      freezeStateByBlockId: {
        switched: "editable",
        untouched: "editable",
        answer: "editable",
      },
      lockStateByVariableId: { [HIDDEN]: "hidden" },
    }),
  );

  return zip.generateAsync({ type: "nodebuffer" });
};

const loadTask = async (page: Page, file: Buffer): Promise<void> => {
  await page.route("https://example.com/of.sb3", (route) =>
    route.fulfill({ body: file, status: 200 }),
  );
  await page.evaluate(async () => {
    const task = await fetch("https://example.com/of.sb3").then((r) =>
      r.blob(),
    );

    window.dispatchEvent(
      new window.MockMessageEvent(window.parent, {
        id: 0,
        method: "loadTask",
        params: { task, language: "en" },
      }),
    );
  });
};

const workspaceBlock = (page: Page, id: string) =>
  page.locator(`svg.blocklySvg g.blocklyDraggable[data-id='${id}']`);

/** The texts of the two dropdowns of the block: property and sprite. */
const fieldsOf = (page: Page, id: string) =>
  workspaceBlock(page, id).locator("text.blocklyText");

test.describe("/solve (property) of (sprite) with a hidden variable", () => {
  test.beforeEach(async ({ page, baseURL }) => {
    await defineCustomMessageEvent(page);
    await page.addInitScript(() => {
      // @ts-expect-error - we mock the parent window
      window.parent = { postMessage: () => {} };
    });
    await page.goto(`${baseURL!}/solve`);
    await page.waitForSelector(ScratchEditorPage.zoomResetButtonSelector);
    await page.addStyleTag({ content: "nextjs-portal { display: none; }" });
    await loadTask(page, await task());
    await expect(workspaceBlock(page, "switched")).toHaveCount(1);
  });

  test("does not keep a hidden variable when a reporter is plugged in", async ({
    page,
  }) => {
    await expect(fieldsOf(page, "switched")).toContainText([
      "Sprite2",
      "score",
    ]);
    const reporter = (await workspaceBlock(page, "answer").boundingBox())!;
    const slot = (await fieldsOf(page, "switched")
      .filter({ hasText: "Sprite2" })
      .boundingBox())!;

    await page.mouse.move(reporter.x + 8, reporter.y + reporter.height / 2);
    await page.mouse.down();
    await page.mouse.move(slot.x, slot.y + slot.height / 2, { steps: 20 });
    await page.mouse.up();

    await expect(fieldsOf(page, "switched")).toContainText(["volume"]);
  });

  test("leaves a block of the teacher as it is", async ({ page }) => {
    await expect(fieldsOf(page, "untouched")).toContainText(["Stage", "score"]);
  });
});
