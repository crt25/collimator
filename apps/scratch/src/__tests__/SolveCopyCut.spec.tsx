import { test, expect } from "playwright-test-coverage";
import { defineCustomMessageEvent } from "./mock-message-event";
import {
  buildTask,
  loadSubmissionFile,
  openRoute,
  setVariableBlock,
  submissionWithBlocks,
} from "./lock-state-helpers";
import { ScratchEditorPage } from "./page-objects/scratch-editor";
import type { Page } from "playwright/test";

/*
 * Copy, cut and paste of blocks that use a hidden variable. The student's workspace has two
 * blocks: "forbidden" sets a hidden variable, "allowed" sets a free one.
 */

class SolvePage extends ScratchEditorPage {
  constructor(page: Page) {
    super(page);
  }
}

const block = (page: Page, id: string) =>
  page.locator(`svg.blocklySvg g.blocklyDraggable[data-id='${id}']`);

const loadBlocks = async (page: Page): Promise<void> => {
  const task = await buildTask({
    variables: { Sprite1: { hid: ["secret", 1], fre: ["note", 2] } },
    emptyTargets: ["Sprite1"],
    crt: {
      allowedBlocks: { variables: true },
      lockStateByVariableId: { hid: "hidden", fre: "free" },
    },
  });

  const answer = await loadSubmissionFile(
    page,
    task,
    await submissionWithBlocks(task, "Sprite1", {
      forbidden: setVariableBlock("secret", "hid", 100),
      allowed: setVariableBlock("note", "fre", 300),
    }),
  );

  expect(answer.error).toBeUndefined();
  await expect(block(page, "forbidden")).toHaveCount(1);
  await expect(block(page, "allowed")).toHaveCount(1);
};

/** Selects a stack the way a click does: scratch-blocks selects on mouse down. */
const select = async (page: Page, id: string): Promise<void> => {
  await block(page, id)
    .locator(".blocklyPath")
    .first()
    .dispatchEvent("mousedown", { button: 0, buttons: 1 });
  await page
    .locator("body")
    .dispatchEvent("mouseup", { button: 0, buttons: 0 });

  await expect(block(page, id)).toHaveClass(/blocklySelected/);
};

interface CutKeyPress {
  /** the character that the layout makes of the key */
  key: string;
  /** the physical key, named after what it is on a US keyboard */
  code: string;
  modifier: "ctrlKey" | "altKey" | "metaKey";
}

/**
 * Presses the key that Scratch takes for a cut, with a modifier. Scratch decides on the
 * key code (88), which the browser gives to all of the layouts below.
 */
const pressCut = (page: Page, keyPress: CutKeyPress): Promise<void> =>
  page.evaluate(({ key, code, modifier }) => {
    document.body.dispatchEvent(
      new KeyboardEvent("keydown", {
        key,
        code,
        keyCode: 88,
        [modifier]: true,
        bubbles: true,
        cancelable: true,
      }),
    );
  }, keyPress);

const layouts: (CutKeyPress & { name: string })[] = [
  {
    name: "Ctrl+X on a US layout",
    key: "x",
    code: "KeyX",
    modifier: "ctrlKey",
  },
  {
    name: "Ctrl+X on a Cyrillic layout",
    key: "ч",
    code: "KeyX",
    modifier: "ctrlKey",
  },
  {
    name: "Option+X on a Mac",
    key: "≈",
    code: "KeyX",
    modifier: "altKey",
  },
  {
    // the X of a Dvorak layout is where the B is on a US keyboard
    name: "Ctrl+X on a Dvorak layout",
    key: "x",
    code: "KeyB",
    modifier: "ctrlKey",
  },
];

test.describe("/solve copy, cut and paste of blocks with a hidden variable", () => {
  test.beforeEach(async ({ page, baseURL }) => {
    await defineCustomMessageEvent(page);
    await openRoute(page, baseURL!, "solve");
    await loadBlocks(page);
  });

  for (const { name, ...keyPress } of layouts) {
    test(`keeps a block that uses a hidden variable when it is cut with ${name}`, async ({
      page,
    }) => {
      await select(page, "forbidden");
      await pressCut(page, keyPress);

      // a control that shows the key press reaches Scratch: the allowed block goes
      await select(page, "allowed");
      await pressCut(page, keyPress);
      await expect(block(page, "allowed")).toHaveCount(0);

      await expect(block(page, "forbidden")).toHaveCount(1);
    });
  }

  test("pastes a copy of a block that may be copied", async ({ page }) => {
    const editor = new SolvePage(page);
    const before = await editor.blocksOfCurrentTarget.count();

    await select(page, "allowed");
    await page.keyboard.press("ControlOrMeta+C");
    await editor.pasteStack();

    await expect(editor.blocksOfCurrentTarget).toHaveCount(before + 1);
  });

  test("does not paste an earlier copy after a copy was refused", async ({
    page,
  }) => {
    const editor = new SolvePage(page);
    const before = await editor.blocksOfCurrentTarget.count();

    await select(page, "allowed");
    await page.keyboard.press("ControlOrMeta+C");

    await select(page, "forbidden");
    await page.keyboard.press("ControlOrMeta+C");
    await editor.pasteStack();

    // a paste that does happen comes after it: with the earlier copy there would be two more blocks
    await select(page, "allowed");
    await page.keyboard.press("ControlOrMeta+C");
    await editor.pasteStack();

    await expect(editor.blocksOfCurrentTarget).toHaveCount(before + 1);
  });
});
