import { test, expect } from "playwright-test-coverage";
import {
  defineCustomMessageEvent,
  MockMessageEvent,
} from "./mock-message-event";
import {
  dragStackBelow,
  isTopOfItsStack,
  topBlockHandle,
} from "./freezing-helpers";
import { TestTaskPage } from "./page-objects/test-task";
import { ScratchEditorPage } from "./page-objects/scratch-editor";

declare global {
  interface Window {
    // we store posted messages on the window object instead of actually posting so we can assert on them
    postedMessages: { message: unknown; options: unknown }[];
    MockMessageEvent: typeof MockMessageEvent;
  }
}

// The test task has three stacks in Sprite1: an editable one (✍️), a frozen one (🔒) and an
// appendable one (+).
test.describe("/edit block freezing", () => {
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

  test("forgets the state of a deleted stack and gives a new stack the editable state", async ({
    page: pwPage,
  }) => {
    const { page } = await TestTaskPage.load(pwPage);
    const { topOfFrozenStack } = page.taskBlocks.catActor;

    const buttons = pwPage.getByTestId("stack-freeze-button");
    await expect(buttons).toHaveCount(3);

    await page.removeBlock(topBlockHandle(topOfFrozenStack));

    await expect(topOfFrozenStack).toHaveCount(0);
    await expect(buttons).toHaveText(["✍️", "+"]);

    const newStack = await page.createNewStack("motion_movesteps");

    await expect(page.getBlockFreezeButton(newStack)).toHaveText("✍️");
    await expect(buttons).toHaveCount(3);
  });

  test("gives the stack the editable state when a block is prepended to a frozen stack", async ({
    page: pwPage,
  }) => {
    const { page } = await TestTaskPage.load(pwPage);
    const { topOfFrozenStack } = page.taskBlocks.catActor;

    const buttons = pwPage.getByTestId("stack-freeze-button");
    await expect(buttons).toHaveText(["✍️", "🔒", "+"]);

    await page.prependNewBlockTo("motion_movesteps", topOfFrozenStack);

    await expect.poll(() => isTopOfItsStack(topOfFrozenStack)).toBe(false);

    // the new top block starts as editable and the frozen state is gone
    // (a frozen stack that gets a block above it loses its state: a known quirk to confirm)
    await expect(buttons).toHaveCount(3);
    await expect(buttons).toHaveText(["✍️", "+", "✍️"]);
  });

  test("removes the freeze button of a stack that is dragged below another stack", async ({
    page: pwPage,
  }) => {
    const { page } = await TestTaskPage.load(pwPage);
    const { topOfFrozenStack, visualTopOfEditableStack } =
      page.taskBlocks.catActor;

    const buttons = pwPage.getByTestId("stack-freeze-button");
    await expect(buttons).toHaveCount(3);

    // the last block of the editable stack
    const lastBlock = visualTopOfEditableStack
      .locator("g.blocklyDraggable[data-id]")
      .last();
    await dragStackBelow(pwPage, page, topOfFrozenStack, lastBlock);

    await expect.poll(() => isTopOfItsStack(topOfFrozenStack)).toBe(false);
    // the frozen stack lost its button; the other two keep theirs, in whatever order the page lists them
    await expect(buttons).toHaveCount(2);
    expect((await buttons.allTextContents()).sort()).toEqual(
      ["+", "✍️"].sort(),
    );
  });
});
