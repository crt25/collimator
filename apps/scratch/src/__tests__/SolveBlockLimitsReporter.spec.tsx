import { test, expect } from "playwright-test-coverage";
import {
  defineCustomMessageEvent,
  MockMessageEvent,
} from "./mock-message-event";
import { ScratchEditorPage } from "./page-objects/scratch-editor";
import { sendRpc, submittedProject } from "./rpc-helpers";
import { loadTask } from "./helpers";
import {
  SolvePage,
  drag,
  inWorkspace,
  leftEdgeOf,
  newBlockOf,
  waitForTheRefusal,
  waitUntilStill,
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

/** Drags an addition from the toolbox into the first number input of the block. */
const addReporterTo = async (
  pwPage: Page,
  page: ScratchEditorPage,
  host: Locator,
): Promise<string> => {
  const input = await leftEdgeOf(
    host.locator("g[data-shapes='argument round']").first(),
  );
  await pwPage
    .locator(".scratchCategoryMenuItem", { hasText: "Operators" })
    .click();

  const inToolbox = page.getBlockInToolbox("operator_add");
  // the toolbox scrolls to the category
  await waitUntilStill(inToolbox);

  return newBlockOf(pwPage, async () =>
    drag(pwPage, await leftEdgeOf(inToolbox), input),
  );
};

/**
 * The plus sign of an addition, where a press takes the block itself: its left and right parts are
 * number fields, which take the keyboard.
 */
const plusOf = (block: Locator): Locator =>
  block.locator("> g > text, > text").filter({ hasText: "+" }).first();

type Removal = (pwPage: Page, reporter: Locator) => Promise<void>;

const removeWithDeleteKey: Removal = async (pwPage, reporter) => {
  await plusOf(reporter).click({ force: true });
  await expect(reporter).toHaveClass(/blocklySelected/);
  await pwPage.keyboard.press("Delete");
};

const removeWithMenu: Removal = async (pwPage, reporter) => {
  await plusOf(reporter).click({ button: "right", force: true });
  await pwPage
    .locator(".blocklyContextMenu .goog-menuitem", { hasText: "Delete" })
    .click();
};

const removeByCutting: Removal = async (pwPage, reporter) => {
  await plusOf(reporter).click({ force: true });
  await expect(reporter).toHaveClass(/blocklySelected/);
  await pwPage.keyboard.press("ControlOrMeta+X");
};

const removals: { way: string; remove: Removal }[] = [
  { way: "with the Delete key", remove: removeWithDeleteKey },
  { way: "with the block menu", remove: removeWithMenu },
  { way: "by cutting it", remove: removeByCutting },
];

/** The number field of a block that shows exactly this number. */
const numberIn = (block: Locator, value: string): Locator =>
  block.locator("text", { hasText: new RegExp(`^${value}$`) });

/**
 * Loads the test task with additions allowed, makes a move block of the student's own with the number
 * 25, and puts an addition into its number input.
 */
const ownBlockWithReporter = async (
  pwPage: Page,
): Promise<{ page: SolvePage; own: string; reporter: string }> => {
  await loadTask(
    pwPage,
    changedTask(tasks.testTask, {
      crt: (crt) => {
        crt.allowedBlocks.operator_add = -1;
      },
    }),
  );
  const page = new SolvePage(pwPage);
  await page.resetZoom();
  // on the small screen the workspace needs the zoom
  await zoomOutTwice(pwPage);

  const own = await newBlockOf(pwPage, () =>
    page.createNewStack("motion_movesteps"),
  );
  await inWorkspace(pwPage, own)
    .locator("g[data-argument-type]")
    .first()
    .click({ force: true });
  await pwPage.locator("input.blocklyHtmlInput").fill("25");
  await pwPage.keyboard.press("Enter");
  await waitForTheRefusal(pwPage);
  await expect(numberIn(inWorkspace(pwPage, own), "25")).toHaveCount(1);

  const reporter = await addReporterTo(pwPage, page, inWorkspace(pwPage, own));
  await expect(
    inWorkspace(pwPage, own).locator(`[data-id='${reporter}']`),
  ).toHaveCount(1);

  return { page, own, reporter };
};

/** Shorter than the usual wait. */
const bugTimeout = { timeout: 5 * 1000 };

// The test task does not list the block that holds the number of an input, as no task does: it is not
// a block of the toolbox.
test.describe("/solve removing a reporter from a number input", () => {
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

  test("shows the number of the input again when the student drags their reporter out to the toolbox", async ({
    page: pwPage,
  }) => {
    const { page, own, reporter } = await ownBlockWithReporter(pwPage);
    const toolbox = (await page.toolbox.boundingBox())!;

    await drag(pwPage, await leftEdgeOf(inWorkspace(pwPage, reporter)), {
      x: toolbox.x + toolbox.width / 2,
      y: toolbox.y + toolbox.height / 2,
    });

    await expect(inWorkspace(pwPage, reporter)).toHaveCount(0);
    await expect(numberIn(inWorkspace(pwPage, own), "25")).toHaveCount(1);
  });

  test("puts the reporter back into the input on undo after the student dragged it out to the toolbox", async ({
    page: pwPage,
  }) => {
    const { page, own, reporter } = await ownBlockWithReporter(pwPage);
    const toolbox = (await page.toolbox.boundingBox())!;

    await drag(pwPage, await leftEdgeOf(inWorkspace(pwPage, reporter)), {
      x: toolbox.x + toolbox.width / 2,
      y: toolbox.y + toolbox.height / 2,
    });
    await expect(inWorkspace(pwPage, reporter)).toHaveCount(0);

    await pwPage.keyboard.press("ControlOrMeta+Z");
    await waitForTheRefusal(pwPage);

    await expect(
      inWorkspace(pwPage, own).locator(`[data-id='${reporter}']`),
    ).toHaveCount(1);
  });

  for (const { way, remove } of removals) {
    // Known bug: the input is left empty.
    test(`shows the number of the input again after the student removes their reporter ${way}`, async ({
      page: pwPage,
    }) => {
      const { own, reporter } = await ownBlockWithReporter(pwPage);

      await remove(pwPage, inWorkspace(pwPage, reporter));
      await waitForTheRefusal(pwPage);
      await expect(inWorkspace(pwPage, reporter)).toHaveCount(0);
      await expect(inWorkspace(pwPage, own)).toHaveCount(1);

      test.fail();
      await expect(numberIn(inWorkspace(pwPage, own), "25")).toHaveCount(
        1,
        bugTimeout,
      );
    });

    // Known bug: the reporter comes back beside the blocks, not into the input.
    test(`puts the reporter back into the input on undo after the student removed it ${way}`, async ({
      page: pwPage,
    }) => {
      const { own, reporter } = await ownBlockWithReporter(pwPage);

      await remove(pwPage, inWorkspace(pwPage, reporter));
      await waitForTheRefusal(pwPage);
      await expect(inWorkspace(pwPage, reporter)).toHaveCount(0);

      await pwPage.keyboard.press("ControlOrMeta+Z");
      await waitForTheRefusal(pwPage);
      await expect(inWorkspace(pwPage, reporter)).toHaveCount(1);

      test.fail();
      await expect(
        inWorkspace(pwPage, own).locator(`[data-id='${reporter}']`),
      ).toHaveCount(1, bugTimeout);
    });
  }

  // Known bug: the same with a block inside the reporter, which goes and comes back with it.
  test("puts a reporter with a block inside back into the input on undo", async ({
    page: pwPage,
  }) => {
    const { page, own, reporter } = await ownBlockWithReporter(pwPage);
    const inner = await addReporterTo(
      pwPage,
      page,
      inWorkspace(pwPage, reporter),
    );
    const innerInReporter = inWorkspace(pwPage, reporter).locator(
      `[data-id='${inner}']`,
    );
    await expect(innerInReporter).toHaveCount(1);

    await removeWithDeleteKey(pwPage, inWorkspace(pwPage, reporter));
    await waitForTheRefusal(pwPage);
    await expect(inWorkspace(pwPage, reporter)).toHaveCount(0);
    await expect(inWorkspace(pwPage, inner)).toHaveCount(0);

    await pwPage.keyboard.press("ControlOrMeta+Z");
    await waitForTheRefusal(pwPage);
    await expect(innerInReporter).toHaveCount(1);

    test.fail();
    await expect(
      inWorkspace(pwPage, own).locator(`[data-id='${reporter}']`),
    ).toHaveCount(1, bugTimeout);
  });

  test("submits the number of the input after the student removes their reporter with the Delete key", async ({
    page: pwPage,
  }) => {
    const { own, reporter } = await ownBlockWithReporter(pwPage);

    await removeWithDeleteKey(pwPage, inWorkspace(pwPage, reporter));
    await waitForTheRefusal(pwPage);
    await expect(inWorkspace(pwPage, reporter)).toHaveCount(0);

    const response = await sendRpc(pwPage, {
      id: 71,
      method: "getSubmission",
    });
    expect(response.error).toBeUndefined();
    const project = await submittedProject(pwPage, 71);
    const blocks = project.targets.find(
      (target) => target.name === "Sprite1",
    )!.blocks;

    expect(blocks).not.toHaveProperty([reporter]);
    expect(blocks).toHaveProperty([own, "inputs", "STEPS"], [1, [4, "25"]]);
    // the workspace is drawn again with the submission, and the number is back
    await expect(numberIn(inWorkspace(pwPage, own), "25")).toHaveCount(1);
  });
});
