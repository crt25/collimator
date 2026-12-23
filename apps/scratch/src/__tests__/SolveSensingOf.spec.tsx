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
const HIDDEN_ON_SPRITE = "hidden-secret";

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
 * The stage has a hidden "score", Sprite2 an unrestricted one and a hidden
 * "secret". On Sprite1, "untouched" and "dynamic" are blocks of the teacher that
 * read the hidden ones, "switched" and "answer" were added by the student.
 */
const createProject = async (): Promise<{
  task: Buffer;
  submission: string;
}> => {
  const zip = await JSZip.loadAsync(await tasks.testTask.file);
  const project = JSON.parse(await zip.file("project.json")!.async("string"));
  const sprite = (name: string) =>
    project.targets.find((t: { name: string }) => t.name === name);

  const dynamic = sensingOf("dynamic", "_stage_", 325);
  Object.assign(dynamic.dynamic as object, {
    inputs: { OBJECT: [3, "dynamic-answer", "dynamic-menu"] },
    fields: { PROPERTY: ["secret", null] },
  });

  sprite("Stage").variables = { [HIDDEN]: ["score", 42] };
  sprite("Sprite2").variables = {
    [OWN]: ["score", 1],
    [HIDDEN_ON_SPRITE]: ["secret", 7],
  };
  sprite("Sprite1").blocks = {
    ...sensingOf("untouched", "_stage_", 250),
    ...dynamic,
    "dynamic-answer": {
      opcode: "sensing_answer",
      next: null,
      parent: "dynamic",
      inputs: {},
      fields: {},
      shadow: false,
      topLevel: false,
    },
  };
  zip.file("project.json", JSON.stringify(project));
  zip.file(
    "crt.json",
    JSON.stringify({
      allowedBlocks: { sensing_of: 10 },
      freezeStateByBlockId: {
        untouched: "editable",
        dynamic: "editable",
      },
      lockStateByVariableId: {
        [HIDDEN]: "hidden",
        [HIDDEN_ON_SPRITE]: "hidden",
      },
    }),
  );

  const task = await zip.generateAsync({ type: "nodebuffer" });

  Object.assign(
    sprite("Sprite1").blocks,
    sensingOf("switched", "Sprite2", 100),
    {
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
    },
  );

  return { task, submission: JSON.stringify(project) };
};

const loadProject = async (page: Page): Promise<void> => {
  const { task, submission } = await createProject();

  await page.route("https://example.com/of.sb3", (route) =>
    route.fulfill({ body: task, status: 200 }),
  );
  await page.evaluate(async (submission) => {
    const task = await fetch("https://example.com/of.sb3").then((r) =>
      r.blob(),
    );

    window.dispatchEvent(
      new window.MockMessageEvent(window.parent, {
        id: 0,
        method: "loadSubmission",
        params: { task, submission: new Blob([submission]), language: "en" },
      }),
    );
  }, submission);
};

const workspaceBlock = (page: Page, id: string) =>
  page.locator(`svg.blocklySvg g.blocklyDraggable[data-id='${id}']`);

/** The texts of the two dropdowns of the block: property and sprite. */
const fieldsOf = (page: Page, id: string) =>
  workspaceBlock(page, id).locator("text.blocklyText");

/** The blocks on the workspace that read a variable called "score". */
const scoreFields = (page: Page) =>
  page
    .locator("svg.blocklySvg g.blocklyDraggable text.blocklyText")
    .filter({ hasText: /^score$/ });

class SolvePage extends ScratchEditorPage {
  constructor(page: Page) {
    super(page);
  }
}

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
    await loadProject(page);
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

    // the reporter stays in the slot and the property is reset
    await expect(fieldsOf(page, "switched")).toHaveText([
      "volume",
      "of",
      "answer",
    ]);

    // coming back from another sprite rebuilds the blocks from what the VM has
    const editor = new SolvePage(page);

    await editor.getSpriteSelectorItem("Sprite2").click();
    await expect(workspaceBlock(page, "switched")).toHaveCount(0);
    await editor.getSpriteSelectorItem("Sprite1").click();

    // the rebuilt block has the same texts, in another order
    await expect
      .poll(async () =>
        (await fieldsOf(page, "switched").allTextContents()).sort(),
      )
      .toEqual(["answer", "of", "volume"]);
  });

  test("leaves a block of the teacher as it is", async ({ page }) => {
    await expect(fieldsOf(page, "untouched")).toContainText(["Stage", "score"]);
  });

  test("cannot copy or cut a block that reads a hidden variable", async ({
    page,
  }) => {
    const editor = new SolvePage(page);
    await expect(scoreFields(page)).toHaveCount(2);

    await editor.copyStack(workspaceBlock(page, "untouched"));
    await editor.pasteStack();
    await page.keyboard.press("ControlOrMeta+X");
    await editor.pasteStack();
    await editor.copyStack(workspaceBlock(page, "switched"));
    await editor.pasteStack();

    // only the block with the unrestricted variable was pasted
    await expect(scoreFields(page)).toHaveCount(3);
    await expect(
      page
        .locator("svg.blocklySvg g.blocklyDraggable text.blocklyText")
        .filter({ hasText: /^Stage$/ }),
    ).toHaveCount(1);
  });

  test("cannot drag a copy of such a block to another sprite", async ({
    page,
  }) => {
    const editor = new SolvePage(page);

    await editor.dragBlockToSprite(
      workspaceBlock(page, "untouched"),
      "Sprite2",
    );
    await editor.dragBlockToSprite(workspaceBlock(page, "switched"), "Sprite2");
    await editor.getSpriteSelectorItem("Sprite2").click();

    // only the block with the unrestricted variable was copied
    await expect(workspaceBlock(page, "switched")).toHaveCount(0);
    await expect(scoreFields(page)).toHaveCount(1);
  });

  test("cannot switch a teacher block with a reporter away from its hidden variable", async ({
    page,
  }) => {
    await fieldsOf(page, "dynamic").filter({ hasText: "secret" }).click();

    await expect(page.locator(".blocklyDropDownDiv .goog-menuitem")).toHaveText(
      [/secret/],
    );
  });
});
