import { test, expect } from "playwright-test-coverage";
import {
  defineCustomMessageEvent,
  MockMessageEvent,
} from "./mock-message-event";
import { ModesPage } from "./page-objects/modes-page";
import { TestTaskPage } from "./page-objects/test-task";
import { ScratchEditorPage } from "./page-objects/scratch-editor";
import { sendTask } from "./rpc-helpers";
import tasks from "./tasks";
import type { Locator, Page } from "playwright/test";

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

/** Drags a block by the given distance, in steps: a single jump is not a drag. */
const dragBy = async (
  pwPage: Page,
  block: Locator,
  dx: number,
  dy: number,
): Promise<void> => {
  const box = (await block.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;

  await pwPage.mouse.move(x, y);
  await pwPage.mouse.down();
  await pwPage.mouse.move(x + dx, y + dy, { steps: 8 });
  await pwPage.mouse.up();
};

/**
 * How far one block is from another. A drag that moves a block changes it, a drag that the block ignores
 * pans the whole workspace and leaves it as it was.
 */
const offsetBetween = async (
  block: Locator,
  other: Locator,
): Promise<{ dx: number; dy: number }> => {
  const a = (await block.boundingBox())!;
  const b = (await other.boundingBox())!;

  return { dx: a.x - b.x, dy: a.y - b.y };
};

test.describe("/edit controls", () => {
  test.beforeEach(async ({ page, baseURL }) => {
    await open(page, `${baseURL!}/edit`);
  });

  test("shows the code, costumes and sounds tabs", async ({ page: pwPage }) => {
    await TestTaskPage.load(pwPage);

    await expect(ModesPage.attach(pwPage).tabs).toHaveText([
      "Code",
      "Costumes",
      "Sounds",
    ]);
  });

  test("shows the buttons to add a sprite and a backdrop, and to delete a sprite", async ({
    page: pwPage,
  }) => {
    await TestTaskPage.load(pwPage);
    const page = ModesPage.attach(pwPage);

    await expect(page.addSpriteButton.first()).toBeVisible();
    await expect(page.addBackdropButton.first()).toBeVisible();
    await expect(page.deleteSpriteButton.first()).toBeVisible();
  });

  test("lets the editor change the position of a sprite", async ({
    page: pwPage,
  }) => {
    await TestTaskPage.load(pwPage);
    const { x } = ModesPage.attach(pwPage).spriteInfo;

    await expect(x).toHaveValue("0");
    await expect(x).not.toHaveCSS("pointer-events", "none");

    await x.fill("25");
    await x.press("Enter");

    await expect(x).toHaveValue("25");
  });

  test("leaves the stage open to clicks", async ({ page: pwPage }) => {
    await TestTaskPage.load(pwPage);

    await expect(ModesPage.attach(pwPage).stageCanvasWrapper).not.toHaveClass(
      /non-interactive/,
    );
  });

  test("lets the editor move a block", async ({ page: pwPage }) => {
    const { page } = await TestTaskPage.load(pwPage);
    const { visualTopOfEditableStack, topOfFrozenStack } =
      page.taskBlocks.catActor;
    const handle = visualTopOfEditableStack.locator(".blocklyPath").first();
    const frozen = topOfFrozenStack.locator(".blocklyPath").first();

    // On the iPad screen the middle of the block lies under the toolbox (it ends at x 312, the middle of
    // the block is at 292), so a press there lands on the toolbox and nothing is dragged.
    await page.scrollBlockIntoView(visualTopOfEditableStack);
    const toolbox = (await page.toolbox.boundingBox())!;
    const grabbed = (await handle.boundingBox())!;
    expect(grabbed.x + grabbed.width / 2).toBeGreaterThan(
      toolbox.x + toolbox.width,
    );

    const before = await offsetBetween(handle, frozen);
    await dragBy(pwPage, handle, 0, -60);

    // the stack moved relative to the other stack
    await expect
      .poll(async () => (await offsetBetween(handle, frozen)).dy)
      .toBeCloseTo(before.dy - 60, 0);
  });

  test("rejects a maximum execution time that is out of range or not a whole number", async ({
    page: pwPage,
  }) => {
    await TestTaskPage.load(pwPage);
    const page = ModesPage.attach(pwPage);
    const { taskConfig } = page;
    const validity = (): Promise<{
      over: boolean;
      step: boolean;
      under: boolean;
    }> =>
      taskConfig.maximumExecutionTime.evaluate((input: HTMLInputElement) => ({
        over: input.validity.rangeOverflow,
        step: input.validity.stepMismatch,
        under: input.validity.rangeUnderflow,
      }));

    await page.openTaskConfig();

    await taskConfig.maximumExecutionTime.fill("200");
    expect(await validity()).toMatchObject({ over: true });

    await taskConfig.maximumExecutionTime.fill("1.5");
    expect(await validity()).toMatchObject({ step: true });

    await taskConfig.maximumExecutionTime.fill("-1");
    expect(await validity()).toMatchObject({ under: true });

    // the form is not sent while the value is not valid
    await taskConfig.save.click();
    await expect(taskConfig.save).toBeVisible();
  });

  test("hides the task config button in full screen and shows it again after", async ({
    page: pwPage,
  }) => {
    await TestTaskPage.load(pwPage);
    const page = ModesPage.attach(pwPage);

    await expect(page.openTaskConfigButton).toHaveCount(1);

    await page.enableFullScreen();
    await expect(page.openTaskConfigButton).toHaveCount(0);

    await page.disableFullScreen();
    await expect(page.openTaskConfigButton).toHaveCount(1);
  });
});

test.describe("/solve controls in detail", () => {
  test.beforeEach(async ({ page, baseURL }) => {
    await open(page, `${baseURL!}/solve`);
  });

  test("shows students no button to add or delete a sprite or a backdrop", async ({
    page: pwPage,
  }) => {
    await sendTask(pwPage, tasks.testTask.file);
    const page = ModesPage.attach(pwPage);

    await expect(page.addSpriteButton).toHaveCount(0);
    await expect(page.addBackdropButton).toHaveCount(0);
    await expect(page.deleteSpriteButton).toHaveCount(0);
  });

  test("shows the position of a sprite to students without letting them change it", async ({
    page: pwPage,
  }) => {
    await sendTask(pwPage, tasks.testTask.file);
    const { x } = ModesPage.attach(pwPage).spriteInfo;

    await expect(x).toHaveValue("0");
    await expect(x).toHaveCSS("pointer-events", "none");
  });

  test("hides the motion blocks when students select the stage", async ({
    page: pwPage,
  }) => {
    await sendTask(pwPage, tasks.testTask.file);
    const page = ModesPage.attach(pwPage);

    await expect(page.getBlockInToolbox("motion_movesteps")).toHaveCount(1);

    await page.selectStage();

    await expect(page.getBlockInToolbox("motion_movesteps")).toHaveCount(0);
  });

  test("switches between full screen and the normal view", async ({
    page: pwPage,
  }) => {
    await sendTask(pwPage, tasks.testTask.file);
    const page = ModesPage.attach(pwPage);

    await expect(page.fullscreenButton).toHaveCount(1);
    await expect(page.unFullscreenButton).toHaveCount(0);

    await page.enableFullScreen();
    await expect(page.fullscreenButton).toHaveCount(0);
    await expect(page.unFullscreenButton).toHaveCount(1);

    await page.disableFullScreen();
    await expect(page.fullscreenButton).toHaveCount(1);
    await expect(page.unFullscreenButton).toHaveCount(0);
  });
});

test.describe("/show controls in detail", () => {
  for (const url of ["/show", "/show?showStage"]) {
    test(`does not let a block be moved on ${url}`, async ({
      page: pwPage,
      baseURL,
    }) => {
      await open(pwPage, `${baseURL!}${url}`);
      const { page, task } = await TestTaskPage.load(pwPage);
      const { visualTopOfEditableStack, topOfFrozenStack } =
        page.taskBlocks.catActor;
      const handle = visualTopOfEditableStack.locator(".blocklyPath").first();
      const other = topOfFrozenStack.locator(".blocklyPath").first();

      await expect(page.blocksOfCurrentTarget).toHaveCount(
        task.blocksOfMainTarget,
      );
      const before = await offsetBetween(handle, other);

      await dragBy(pwPage, handle, 0, -60);

      // the workspace may pan, the stack must stay where it is relative to the other stack
      const after = await offsetBetween(handle, other);
      expect(after.dx).toBeCloseTo(before.dx, 0);
      expect(after.dy).toBeCloseTo(before.dy, 0);
    });
  }

  test("shows the assertion state without any click", async ({
    page: pwPage,
    baseURL,
  }) => {
    await open(pwPage, `${baseURL!}/show?showStage`);
    await sendTask(pwPage, tasks.assertionTask.file);

    await expect(ModesPage.attach(pwPage).assertionState).toHaveCount(1);
  });
});
