import { test, expect } from "playwright-test-coverage";
import {
  defineCustomMessageEvent,
  MockMessageEvent,
} from "./mock-message-event";
import { RpcPage } from "./page-objects/rpc-page";
import { ScratchEditorPage } from "./page-objects/scratch-editor";
import { sendRpc, sendTask, submittedProject } from "./rpc-helpers";
import tasks from "./tasks";
import { changedTask } from "./tasks/task-builders";
import { drag, leftEdgeOf } from "./workspace-helpers";
import type { Page } from "playwright/test";

declare global {
  interface Window {
    // we store posted messages on the window object instead of actually posting so we can assert on them
    postedMessages: { message: unknown; options: unknown }[];
    MockMessageEvent: typeof MockMessageEvent;
  }
}

const open = async (pwPage: Page, url: string): Promise<void> => {
  await defineCustomMessageEvent(pwPage);

  await pwPage.addInitScript(() => {
    window.postedMessages = [];

    // @ts-expect-error - we mock the parent window
    window.parent = {
      postMessage: (message, options) => {
        window.postedMessages.push({ message, options });
      },
    };
  });

  await pwPage.goto(url);
  await pwPage.waitForSelector(ScratchEditorPage.zoomResetButtonSelector);

  // Hide nextjs portal elements that interfere with visual tests that are shown in development mode
  await pwPage.addStyleTag({ content: "nextjs-portal { display: none; }" });
};

/** The number of blocks in the workspace, without the ones in the toolbox. */
const blocksInWorkspace = (pwPage: Page): Promise<number> =>
  RpcPage.attach(pwPage).blocksOfCurrentTarget.count();

/** The copies of the input of the custom block that are loose in the workspace. */
const copiesOfInput = (pwPage: Page): Promise<number> =>
  pwPage
    .locator("g[data-shapes='reporter round']")
    .filter({ hasText: "number or text" })
    .count();

/** Makes a custom block called "jump" with one input of type number or text, as a student does. */
const makeCustomBlock = async (pwPage: Page): Promise<void> => {
  await pwPage
    .locator(".scratchCategoryMenuItem", { hasText: "My Blocks" })
    .click();
  await pwPage.getByText("Make a Block", { exact: true }).click();
  await pwPage.keyboard.type("jump");
  await pwPage.getByText("number or text", { exact: false }).first().click();
  await pwPage.getByRole("button", { name: "OK" }).click();
};

/**
 * The number of copies of the input once the workspace has stopped changing. A copy that is not
 * allowed is still shown for a few milliseconds after the drop and is only then taken back, so the
 * number is read until it has stayed the same for half a second.
 */
const settledCopiesOfInput = async (pwPage: Page): Promise<number> => {
  let last = -1;
  let unchangedSince = Date.now();

  await expect
    .poll(
      async () => {
        const count = await copiesOfInput(pwPage);
        if (count !== last) {
          last = count;
          unchangedSince = Date.now();
        }

        return Date.now() - unchangedSince;
      },
      { intervals: [50] },
    )
    .toBeGreaterThanOrEqual(500);

  return last;
};

/**
 * The copies of the input in the submission: the argument reporters of Sprite1 without the one
 * that belongs to the definition itself.
 */
const copiesOfInputInSubmission = async (
  pwPage: Page,
  id: number,
): Promise<number> => {
  await sendRpc(pwPage, { id, method: "getSubmission" });
  const project = await submittedProject(pwPage, id);
  const sprite = project.targets.find((target) => target.name === "Sprite1")!;

  return (
    Object.values(sprite.blocks).filter(
      (block) => block.opcode === "argument_reporter_string_number",
    ).length - 1
  );
};

/**
 * Drags the input of the custom block out of its definition, either into an empty place of the
 * workspace or onto the stage. The empty place is just below the definition: further away the copy
 * lands in an input of a task block (Desktop) or on the stage (the narrower iPad screen).
 */
const dragReporterOut = async (
  pwPage: Page,
  to: "workspace" | "stage",
): Promise<void> => {
  const hat = pwPage
    .locator("g.blocklyDraggable[data-shapes='c-block c-1 hat']")
    .last();
  const reporter = hat.locator("g[data-shapes='argument round']").first();
  await expect(reporter).toBeVisible();
  const box = (await reporter.boundingBox())!;

  let drop = { x: box.x + 40, y: box.y + 80 };
  if (to === "stage") {
    const stage = (await pwPage.locator("canvas").first().boundingBox())!;
    drop = { x: stage.x + stage.width / 2, y: stage.y + stage.height / 2 };
  }

  await pwPage.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await pwPage.mouse.down();
  await pwPage.mouse.move(drop.x, drop.y, { steps: 10 });
  await pwPage.mouse.up();
};

const allowingCustomBlocks = (): ReturnType<typeof changedTask> =>
  changedTask(tasks.testTask, {
    crt: (crt) => {
      (crt.allowedBlocks as Record<string, unknown>).variables = true;
      (crt.allowedBlocks as Record<string, unknown>).customBlocks = true;
    },
  });

/**
 * A task that has a custom block with one input of its own, but does not allow custom blocks: every
 * copy of the input is refused, as it should be.
 */
const refusingCustomBlocks = (): ReturnType<typeof changedTask> =>
  changedTask(tasks.testTask, {
    project: (project) => {
      const blocks = project.targets[1].blocks as Record<string, unknown>;

      blocks.definition = {
        opcode: "procedures_definition",
        next: null,
        parent: null,
        inputs: { custom_block: [1, "prototype"] },
        fields: {},
        shadow: false,
        topLevel: true,
        x: 187,
        y: -90,
      };
      blocks.prototype = {
        opcode: "procedures_prototype",
        next: null,
        parent: "definition",
        inputs: { inputId: [1, "inputReporter"] },
        fields: {},
        shadow: true,
        topLevel: false,
        mutation: {
          tagName: "mutation",
          children: [],
          proccode: "jump %s",
          argumentids: '["inputId"]',
          argumentnames: '["number or text"]',
          argumentdefaults: '[""]',
          warp: "false",
        },
      };
      blocks.inputReporter = {
        opcode: "argument_reporter_string_number",
        next: null,
        parent: "prototype",
        inputs: {},
        fields: { VALUE: ["number or text", null] },
        shadow: true,
        topLevel: false,
      };
    },
  });

test.describe("/solve custom blocks", () => {
  test.beforeEach(async ({ page, baseURL }) => {
    await open(page, `${baseURL!}/solve`);
  });

  test("lets a student make a custom block when the task allows custom blocks", async ({
    page: pwPage,
  }) => {
    await sendTask(pwPage, allowingCustomBlocks().file);
    const before = await blocksInWorkspace(pwPage);

    await makeCustomBlock(pwPage);

    // the definition is in the workspace now, with its prototype and input nested in it
    await expect.poll(() => blocksInWorkspace(pwPage)).toBe(before + 1);
  });

  test("gives custom blocks and variable blocks no counter", async ({
    page: pwPage,
  }) => {
    await sendTask(pwPage, allowingCustomBlocks().file);
    const page = RpcPage.attach(pwPage);

    await makeCustomBlock(pwPage);
    await expect.poll(() => blocksInWorkspace(pwPage)).toBeGreaterThan(0);

    // both blocks are in the toolbox under these ids (the custom block as procedures_call)
    await expect(page.getBlockInToolbox("procedures_call")).toHaveCount(1);
    await expect(page.getBlockInToolbox("data_setvariableto")).toHaveCount(1);

    await expect(page.getBlockConfigButton("procedures_call")).toHaveCount(0);
    await expect(page.getBlockConfigButton("data_setvariableto")).toHaveCount(
      0,
    );
  });

  // Known bug (B12): the input of a custom block is a block of its own kind (an argument reporter) that is
  // not in the list of kinds the limit check knows, so it counts as a block the task does not list, and the
  // copy a student drags out of the definition is taken back a moment after the drop. The expectation is
  // the correct behavior (the same drag works in the editor), so the test is expected to fail until this
  // is fixed.
  test("lets a student drag the input of a custom block out of its definition", async ({
    page: pwPage,
  }) => {
    test.fail();

    await sendTask(pwPage, allowingCustomBlocks().file);
    await makeCustomBlock(pwPage);
    await expect.poll(() => blocksInWorkspace(pwPage)).toBeGreaterThan(0);
    expect(await copiesOfInput(pwPage)).toBe(0);

    await dragReporterOut(pwPage, "workspace");

    // the copy is shown for a moment before it is taken back, so the settled number is the one that counts
    expect(await settledCopiesOfInput(pwPage)).toBe(1);
    expect(await copiesOfInputInSubmission(pwPage, 1)).toBe(1);
  });

  // Known bug (B14): when the copy is dropped outside the workspace (here on the stage), it is refused like
  // in the test above but never taken back. It stays in the workspace at the place of the input, although
  // the project does not have it, so the student sees a block that is not in the submission. The
  // expectation is the correct behavior (what is shown is what is submitted, whether the drag is allowed
  // or not), so the test is expected to fail until this is fixed.
  test("shows the copies of the input that are in the submission after the input was dropped on the stage", async ({
    page: pwPage,
  }) => {
    test.fail();

    await sendTask(pwPage, allowingCustomBlocks().file);
    await makeCustomBlock(pwPage);
    await expect.poll(() => blocksInWorkspace(pwPage)).toBeGreaterThan(0);
    expect(await copiesOfInput(pwPage)).toBe(0);

    await dragReporterOut(pwPage, "stage");

    // read what is shown first: the workspace is drawn again from the project when the submission is made
    const shown = await settledCopiesOfInput(pwPage);
    expect(shown).toBe(await copiesOfInputInSubmission(pwPage, 1));
  });

  // Known bug: a copy that is not allowed and is dropped outside the workspace (here on the stage) is
  // refused but never taken back. It stays in the workspace at the place of the input, although the
  // project does not have it. The expectation is the correct behavior (what is shown is what is
  // submitted), so the test is expected to fail until this is fixed. The task does not allow custom
  // blocks, so every copy is refused.
  test("shows the copies of the input that are in the submission after a copy the task does not allow was dropped on the stage", async ({
    page: pwPage,
  }) => {
    test.fail();

    await sendTask(pwPage, refusingCustomBlocks().file);
    await expect.poll(() => blocksInWorkspace(pwPage)).toBeGreaterThan(0);
    expect(await copiesOfInput(pwPage)).toBe(0);

    await dragReporterOut(pwPage, "stage");

    // read what is shown first: the workspace is drawn again from the project when the submission is made
    const shown = await settledCopiesOfInput(pwPage);
    expect(shown).toBe(await copiesOfInputInSubmission(pwPage, 1));
  });

  test("does not submit a refused copy of the input that undo brings back after it was dropped on the toolbox", async ({
    page: pwPage,
  }) => {
    await sendTask(pwPage, refusingCustomBlocks().file);
    await expect.poll(() => blocksInWorkspace(pwPage)).toBeGreaterThan(0);
    const toolbox = (await RpcPage.attach(pwPage).toolbox.boundingBox())!;
    const input = pwPage
      .locator("g.blocklyDraggable[data-shapes='c-block c-1 hat']")
      .last()
      .locator("g[data-shapes='argument round']")
      .first();

    await drag(pwPage, await leftEdgeOf(input), {
      x: toolbox.x + toolbox.width / 2,
      y: toolbox.y + toolbox.height / 2,
    });
    await settledCopiesOfInput(pwPage);
    await pwPage.keyboard.press("ControlOrMeta+Z");
    await settledCopiesOfInput(pwPage);

    expect(await copiesOfInputInSubmission(pwPage, 1)).toBe(0);
  });
});

test.describe("/edit custom blocks", () => {
  test.beforeEach(async ({ page, baseURL }) => {
    await open(page, `${baseURL!}/edit`);
  });

  test("lets the editor drag the input of a custom block out of its definition", async ({
    page: pwPage,
  }) => {
    await sendTask(pwPage, tasks.testTask.file);
    await makeCustomBlock(pwPage);
    await expect.poll(() => blocksInWorkspace(pwPage)).toBeGreaterThan(0);
    expect(await copiesOfInput(pwPage)).toBe(0);

    await dragReporterOut(pwPage, "workspace");

    // a copy of the input is now in the workspace, and stays there
    expect(await settledCopiesOfInput(pwPage)).toBe(1);
  });
});
