import { Page } from "playwright/test";
import { test, expect } from "playwright-test-coverage";
import {
  defineCustomMessageEvent,
  MockMessageEvent,
} from "./mock-message-event";
import { TestTaskPage } from "./page-objects/test-task";
import { ScratchEditorPage } from "./page-objects/scratch-editor";
import { TargetPanePage } from "./page-objects/target-pane";
import { ToolboxPage } from "./page-objects/toolbox-page";
import { sendRpc, sendTask } from "./rpc-helpers";
import tasks from "./tasks";

declare global {
  interface Window {
    // we store posted messages on the window object instead of actually posting so we can assert on them
    postedMessages: { message: unknown; options: unknown }[];
    MockMessageEvent: typeof MockMessageEvent;
  }
}

test.describe("/edit target pane after a change of size", () => {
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

  const stackPosition = async (page: TestTaskPage) => {
    const box =
      (await page.taskBlocks.catActor.visualTopOfEditableStack.boundingBox())!;

    return { x: Math.round(box.x), y: Math.round(box.y) };
  };

  const workspaceSize = async (pwPage: Page) => {
    const box = (await pwPage.locator(".blocklySvg").first().boundingBox())!;

    return `${Math.round(box.width)}x${Math.round(box.height)}`;
  };

  test("keeps the blocks in place when the stage gets smaller while the sounds tab is shown", async ({
    page: pwPage,
  }) => {
    const { page } = await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);
    const stack = page.taskBlocks.catActor.visualTopOfEditableStack;
    const smallStageButton = pwPage.getByRole("button", {
      name: "Switch to small stage",
    });
    const largeStageButton = pwPage.getByRole("button", {
      name: "Switch to large stage",
    });

    await expect(stack).toBeVisible();
    const before = await stackPosition(page);
    const sizeBefore = await workspaceSize(pwPage);

    // control: the same change of size while the code tab is shown leaves the blocks where they are
    await smallStageButton.click();
    await expect.poll(() => workspaceSize(pwPage)).not.toEqual(sizeBefore);
    expect(await stackPosition(page)).toEqual(before);
    await largeStageButton.click();
    await expect.poll(() => workspaceSize(pwPage)).toEqual(sizeBefore);
    expect(await stackPosition(page)).toEqual(before);

    await pane.tab("Sounds").click();
    await expect(stack).toBeHidden();
    await smallStageButton.click();
    await expect(smallStageButton).toHaveAttribute("aria-pressed", "true");
    await pane.tab("Code").click();
    await expect(stack).toBeVisible();
    await expect.poll(() => workspaceSize(pwPage)).not.toEqual(sizeBefore);
    expect(await stackPosition(page)).toEqual(before);
  });

  test("keeps the blocks in place when the window gets smaller while the sounds tab is shown", async ({
    page: pwPage,
  }) => {
    const { page } = await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);
    const stack = page.taskBlocks.catActor.visualTopOfEditableStack;
    const viewport = pwPage.viewportSize()!;
    const smallerViewport = {
      width: viewport.width,
      height: viewport.height - 200,
    };
    // the browser reports a new window size to the page before the next frame
    const nextFrame = () =>
      pwPage.evaluate(
        () => new Promise((resolve) => requestAnimationFrame(resolve)),
      );

    await expect(stack).toBeVisible();
    const before = await stackPosition(page);
    const sizeBefore = await workspaceSize(pwPage);

    // control: the same change of size while the code tab is shown leaves the blocks where they are
    await pwPage.setViewportSize(smallerViewport);
    await expect.poll(() => workspaceSize(pwPage)).not.toEqual(sizeBefore);
    expect(await stackPosition(page)).toEqual(before);
    await pwPage.setViewportSize(viewport);
    await expect.poll(() => workspaceSize(pwPage)).toEqual(sizeBefore);
    expect(await stackPosition(page)).toEqual(before);

    await pane.tab("Sounds").click();
    await expect(stack).toBeHidden();
    await pwPage.setViewportSize(smallerViewport);
    await nextFrame();
    await pane.tab("Code").click();
    await expect(stack).toBeVisible();
    await expect.poll(() => workspaceSize(pwPage)).not.toEqual(sizeBefore);
    expect(await stackPosition(page)).toEqual(before);
  });

  test("keeps the palette in place when the stage gets smaller while the sounds tab is shown", async ({
    page: pwPage,
  }) => {
    await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);
    const firstBlock = ToolboxPage.attach(pwPage).flyoutBlocks.first();
    const palettePosition = async () =>
      Math.round((await firstBlock.boundingBox())!.y);
    const smallStageButton = pwPage.getByRole("button", {
      name: "Switch to small stage",
    });

    await expect(firstBlock).toBeVisible();
    const top = await palettePosition();
    await pwPage.locator("svg.blocklyFlyout").first().hover();
    await pwPage.mouse.wheel(0, 200);
    await expect.poll(palettePosition).toBeLessThan(top);
    const before = await palettePosition();
    const sizeBefore = await workspaceSize(pwPage);

    await pane.tab("Sounds").click();
    await expect(firstBlock).toBeHidden();
    await smallStageButton.click();
    await expect(smallStageButton).toHaveAttribute("aria-pressed", "true");
    await pane.tab("Code").click();
    await expect(firstBlock).toBeVisible();
    await expect.poll(() => workspaceSize(pwPage)).not.toEqual(sizeBefore);
    expect(await palettePosition()).toEqual(before);
  });

  test("centers the blocks of a task that is loaded after the stage got smaller while the sounds tab is shown", async ({
    page: pwPage,
  }) => {
    const { page } = await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);
    const stack = page.taskBlocks.catActor.visualTopOfEditableStack;
    const smallStageButton = pwPage.getByRole("button", {
      name: "Switch to small stage",
    });
    const largeStageButton = pwPage.getByRole("button", {
      name: "Switch to large stage",
    });

    await expect(stack).toBeVisible();
    const sizeBefore = await workspaceSize(pwPage);

    // control: a task loaded after the same change of size, with the code tab shown, centers the blocks anew
    await smallStageButton.click();
    await expect.poll(() => workspaceSize(pwPage)).not.toEqual(sizeBefore);
    const notCentered = await stackPosition(page);
    const shown = await sendTask(pwPage, tasks.testTask.file, { id: 60 });
    expect(shown.error).toBeUndefined();
    await expect.poll(() => stackPosition(page)).not.toEqual(notCentered);
    const centered = await stackPosition(page);
    await largeStageButton.click();
    await expect.poll(() => workspaceSize(pwPage)).toEqual(sizeBefore);

    await pane.tab("Sounds").click();
    await expect(stack).toBeHidden();
    await smallStageButton.click();
    await expect(smallStageButton).toHaveAttribute("aria-pressed", "true");
    const hidden = await sendTask(pwPage, tasks.testTask.file, { id: 61 });
    expect(hidden.error).toBeUndefined();
    await pane.tab("Code").click();
    await expect(stack).toBeVisible();
    await expect.poll(() => workspaceSize(pwPage)).not.toEqual(sizeBefore);

    // Known bug: blocks that are centered while the code workspace is hidden after a change of size
    // end up behind the toolbox, so the test is expected to fail from here on until this is fixed.
    test.fail();

    expect(await stackPosition(page)).toEqual(centered);
  });

  test("centers the blocks when the task is asked for after the window got smaller while the sounds tab is shown", async ({
    page: pwPage,
  }) => {
    const { page } = await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);
    const stack = page.taskBlocks.catActor.visualTopOfEditableStack;
    const viewport = pwPage.viewportSize()!;
    const smallerViewport = {
      width: viewport.width,
      height: viewport.height - 200,
    };

    await expect(stack).toBeVisible();
    const sizeBefore = await workspaceSize(pwPage);

    // control: asking for the task after the same change of size, with the code tab shown, centers the blocks anew
    await pwPage.setViewportSize(smallerViewport);
    await expect.poll(() => workspaceSize(pwPage)).not.toEqual(sizeBefore);
    const notCentered = await stackPosition(page);
    const shown = await sendRpc(pwPage, { id: 60, method: "getTask" });
    expect(shown.error).toBeUndefined();
    await expect.poll(() => stackPosition(page)).not.toEqual(notCentered);
    const centered = await stackPosition(page);
    await pwPage.setViewportSize(viewport);
    await expect.poll(() => workspaceSize(pwPage)).toEqual(sizeBefore);

    await pane.tab("Sounds").click();
    await expect(stack).toBeHidden();
    // the task must not be asked for before the page knows about its new size
    const resized = pwPage.evaluate(
      () =>
        new Promise((resolve) =>
          window.addEventListener("resize", () => resolve(true), {
            once: true,
          }),
        ),
    );
    await pwPage.setViewportSize(smallerViewport);
    await resized;
    const hidden = await sendRpc(pwPage, { id: 61, method: "getTask" });
    expect(hidden.error).toBeUndefined();
    await pane.tab("Code").click();
    await expect(stack).toBeVisible();
    await expect.poll(() => workspaceSize(pwPage)).not.toEqual(sizeBefore);

    // Known bug: blocks that are centered while the code workspace is hidden after a change of size
    // end up behind the toolbox, so the test is expected to fail from here on until this is fixed.
    test.fail();

    expect(await stackPosition(page)).toEqual(centered);
  });
});
