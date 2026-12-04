import { expect, Locator, Page } from "playwright/test";
import { ScratchEditorPage } from "./page-objects/scratch-editor";

/**
 * Whether the block is the top block of a stack in the workspace. It stops being one when another
 * block is connected above it, which is how a prepend shows. The blocks of a stack are nested
 * inside their parent block in the SVG.
 */
export const isTopOfItsStack = (block: Locator): Promise<boolean> =>
  block.evaluate(
    (el) => el.parentElement?.closest("g.blocklyDraggable[data-id]") === null,
  );

/** The outline of the top block of a stack: the point to grab to move the whole stack. */
export const topBlockHandle = (stackTop: Locator): Locator =>
  stackTop.locator(".blocklyPath").first();

/**
 * Drags a stack by the middle of its top block so that the top left corner of the stack ends up just below
 * the bottom of the target block, where Scratch connects it. The pointer moves in steps: a single jump is
 * not a drag.
 *
 * The workspace is scrolled first until the point to grab is right of the toolbox. On the iPad screen the
 * frozen stack of the test task starts under the toolbox (top block from x 179 to 398, toolbox up to 312),
 * so a press on the middle of the block would land on the toolbox and nothing would be dragged.
 */
export const dragStackBelow = async (
  pwPage: Page,
  page: ScratchEditorPage,
  stackTop: Locator,
  target: Locator,
): Promise<void> => {
  const handle = stackTop.locator(".blocklyPath").first();

  await expect(async () => {
    const toolbox = (await page.toolbox.boundingBox())!;
    const box = (await handle.boundingBox())!;

    if (box.x < toolbox.x + toolbox.width) {
      await page.scrollBlockIntoView(stackTop);
    }

    expect((await handle.boundingBox())!.x).toBeGreaterThanOrEqual(
      toolbox.x + toolbox.width,
    );
  }).toPass();

  const from = (await handle.boundingBox())!;
  const to = (await target.boundingBox())!;

  await pwPage.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await pwPage.mouse.down();
  await pwPage.mouse.move(from.x + from.width / 2 + 40, from.y + 40, {
    steps: 5,
  });
  await pwPage.mouse.move(
    to.x + from.width / 2,
    to.y + to.height + from.height / 2,
    { steps: 10 },
  );
  await pwPage.mouse.up();
};
