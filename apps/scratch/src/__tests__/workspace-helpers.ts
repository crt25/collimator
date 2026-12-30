import { expect } from "playwright-test-coverage";
import { ScratchEditorPage } from "./page-objects/scratch-editor";
import type { Locator, Page } from "playwright/test";

/** The solve page for a task given by the test. */
export class SolvePage extends ScratchEditorPage {
  constructor(page: Page) {
    super(page);
  }
}

/**
 * Only the blocks of the workspace. A deleted block is also drawn fading outside the canvas for a
 * moment, with the same id, and must not be counted.
 */
export const workspaceBlocks =
  "svg.blocklySvg .blocklyBlockCanvas g.blocklyDraggable";

export const inWorkspace = (pwPage: Page, id: string): Locator =>
  pwPage.locator(`${workspaceBlocks}[data-id='${id}']`);

/** On the small screen parts of the workspace lie under the stage, where nothing can be dropped. */
export const zoomOutTwice = async (pwPage: Page): Promise<void> => {
  const zoomOut = pwPage.locator(
    '[*|href="/scratch/static/blocks-media/default/zoom-out.svg"]',
  );
  await zoomOut.click();
  await zoomOut.click();
};

// the editor reports a change of the workspace, such as a dropped or deleted block, one tick later
export const waitForTheEditor = (pwPage: Page): Promise<void> =>
  pwPage.evaluate(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));

/**
 * Waits until the editor has checked a change and taken back what it refused. That takes one tick of
 * the editor after the other: the change, the refusal, and what the refusal takes back.
 */
export const waitForTheRefusal = async (pwPage: Page): Promise<void> => {
  for (let tick = 0; tick < 3; tick++) {
    await waitForTheEditor(pwPage);
  }
};

export const blockIds = (pwPage: Page): Promise<string[]> =>
  pwPage
    .locator(workspaceBlocks)
    .evaluateAll((blocks) =>
      blocks.map((block) => block.getAttribute("data-id")!),
    );

/** Runs the action that makes one new block, and returns the id of that block. */
export const newBlockOf = async (
  pwPage: Page,
  action: () => Promise<unknown>,
): Promise<string> => {
  const before = await blockIds(pwPage);

  await action();
  await expect(pwPage.locator(workspaceBlocks)).toHaveCount(before.length + 1);
  await waitForTheRefusal(pwPage);

  return (await blockIds(pwPage)).find((id) => !before.includes(id))!;
};

/** Waits until the element stands still, such as a block in a toolbox that scrolls to a category. */
export const waitUntilStill = async (element: Locator): Promise<void> => {
  let previous: number | undefined;
  await expect
    .poll(
      async () => {
        const y = (await element.boundingBox())!.y;
        const still = y === previous;
        previous = y;

        return still;
      },
      { intervals: [200] },
    )
    .toBe(true);
};

/**
 * Scrolls the workspace until the left edge of the block is right of the toolbox. A press by
 * coordinates on a part under the toolbox grabs nothing, and one scroll is not always enough.
 */
export const bringIntoView = async (
  page: ScratchEditorPage,
  block: Locator,
): Promise<void> => {
  await expect(async () => {
    const toolbox = (await page.toolbox.boundingBox())!;
    const box = (await block.locator(".blocklyPath").first().boundingBox())!;

    if (box.x < toolbox.x + toolbox.width) {
      await page.scrollBlockIntoView(block);
    }

    expect(
      (await block.locator(".blocklyPath").first().boundingBox())!.x,
    ).toBeGreaterThanOrEqual(toolbox.x + toolbox.width);
  }).toPass();
};

/**
 * Drags a block by its own outline to the toolbox, in steps: a single jump is not a drag.
 *
 * @param options.leavesTheWorkspace checks before the drop that the drag took the block: a dragged
 * block is drawn outside the workspace. A block that is closed does not move.
 */
export const dragToToolbox = async (
  pwPage: Page,
  page: ScratchEditorPage,
  block: Locator,
  { leavesTheWorkspace = false }: { leavesTheWorkspace?: boolean } = {},
): Promise<void> => {
  await bringIntoView(page, block);

  const id = await block.getAttribute("data-id");
  const outline = (await block.locator(".blocklyPath").first().boundingBox())!;
  const toolbox = (await page.toolbox.boundingBox())!;

  await pwPage.mouse.move(outline.x + 8, outline.y + 10);
  await pwPage.mouse.down();
  await pwPage.mouse.move(outline.x - 20, outline.y + 40, { steps: 5 });
  await pwPage.mouse.move(
    toolbox.x + toolbox.width / 2,
    toolbox.y + toolbox.height / 2,
    { steps: 10 },
  );
  if (leavesTheWorkspace) {
    await expect(inWorkspace(pwPage, id!)).toHaveCount(0);
  }
  await pwPage.mouse.up();
  await waitForTheEditor(pwPage);
};

/** Drags a block into the empty body of a block with a body. */
export const dragIntoBody = async (
  pwPage: Page,
  page: ScratchEditorPage,
  block: Locator,
  withBody: Locator,
): Promise<void> => {
  await bringIntoView(page, block);

  const from = (await block.locator(".blocklyPath").first().boundingBox())!;
  const to = (await withBody.locator(".blocklyPath").first().boundingBox())!;

  await pwPage.mouse.move(from.x + 8, from.y + 10);
  await pwPage.mouse.down();
  await pwPage.mouse.move(from.x + 48, from.y + 40, { steps: 5 });
  await pwPage.mouse.move(
    to.x + to.width * 0.1 + 8,
    to.y + to.height * 0.4 + 10,
    { steps: 10 },
  );
  await pwPage.mouse.up();
  const id = await block.getAttribute("data-id");
  await expect(withBody.locator(`[data-id='${id}']`)).toHaveCount(1);
  await waitForTheEditor(pwPage);
};

/** Takes a block at the first point and lets it go at the second one, in steps. */
export const drag = async (
  pwPage: Page,
  from: { x: number; y: number },
  to: { x: number; y: number },
): Promise<void> => {
  await pwPage.mouse.move(from.x, from.y);
  await pwPage.mouse.down();
  await pwPage.mouse.move(from.x + 40, from.y + 30, { steps: 5 });
  await pwPage.mouse.move(to.x, to.y, { steps: 10 });
  await pwPage.mouse.up();
  await waitForTheRefusal(pwPage);
};

/** The middle of the left edge of a block, where a reporter connects to an input. */
export const leftEdgeOf = async (
  block: Locator,
): Promise<{ x: number; y: number }> => {
  const box = (await block.locator(".blocklyPath").first().boundingBox())!;

  return { x: box.x + 6, y: box.y + box.height / 2 };
};
