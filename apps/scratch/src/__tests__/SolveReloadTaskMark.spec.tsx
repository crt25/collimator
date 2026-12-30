import { test, expect } from "playwright-test-coverage";
import { defineCustomMessageEvent } from "./mock-message-event";
import {
  getSavedTaskZip,
  loadSubmissionFile,
  loadTaskFile,
  openRoute,
  openVariablesCategory,
  paletteReporter,
} from "./lock-state-helpers";
import { postedBlobBytes, sendRpc } from "./rpc-helpers";
import { RpcPage } from "./page-objects/rpc-page";
import {
  inWorkspace,
  waitForTheEditor,
  waitUntilStill,
  zoomOutTwice,
} from "./workspace-helpers";
import tasks from "./tasks";
import { changedTask, type Project } from "./tasks/task-builders";
import type { Locator, Page } from "playwright/test";

// The first and the last block of the editable stack of the test task: move, and turn below it.
const moveId = "DMA4vbfmH7Ag=.YTb639";
const turnId = "@Z24?:3gFhIy;D;=NXM*";

// how a submission writes a reporter of a variable or list that sits in a slot
const variableInSlot = '[12,"alpha","id-alpha"]';
// also matches the variable left loose on the workspace, which is written with its position
const variableAnywhere = '[12,"alpha","id-alpha"';
const listInSlot = '[13,"items","id-items"]';

const bugTimeout = { timeout: 3 * 1000 };

type Targets = (Project["targets"][number] & {
  variables: object;
  lists: object;
  blocks: {
    [id: string]: { inputs: { [name: string]: unknown[] } };
  };
})[];

/** The test task with a variable and a list, and optionally their reporters in the editable stack. */
const taskWithVariables = (reportersInSlots: boolean): Promise<Buffer> =>
  changedTask(tasks.testTask, {
    project: (project) => {
      const [stage, sprite] = project.targets as Targets;
      stage.variables = { ...stage.variables, "id-alpha": ["alpha", 5] };
      stage.lists = { ...stage.lists, "id-items": ["items", ["7"]] };

      if (reportersInSlots) {
        sprite.blocks[moveId].inputs.STEPS = [
          3,
          [13, "items", "id-items"],
          [4, "10"],
        ];
        sprite.blocks[turnId].inputs.DEGREES = [
          3,
          [12, "alpha", "id-alpha"],
          [4, "15"],
        ];
      }
    },
    crt: (crt) => {
      crt.allowedBlocks.variables = true;
    },
  }).file;

/** The reporter with the given name that sits in a slot of the block itself. */
const reporterIn = (holder: Locator, name: string): Locator =>
  holder.locator(":scope > g.blocklyDraggable").filter({ hasText: name });

/** The number field of a block. */
const numberSlot = (holder: Locator): Locator =>
  holder.locator(":scope > g[data-argument-type]");

const open = async (
  pwPage: Page,
  baseURL: string,
  route: "edit" | "solve",
): Promise<RpcPage> => {
  await openRoute(pwPage, baseURL, route);
  return RpcPage.attach(pwPage);
};

/** Opens /solve with the task, as at the start of a first session. */
const startSolving = async (
  pwPage: Page,
  baseURL: string,
  task: Buffer,
): Promise<RpcPage> => {
  const page = await open(pwPage, baseURL, "solve");
  expect((await loadTaskFile(pwPage, task)).error).toBeUndefined();
  await page.resetZoom();
  await zoomOutTwice(pwPage);

  return page;
};

let fetchId = 500;

/** Fetches the submission as the platform does. */
const fetchSubmission = async (pwPage: Page): Promise<string> => {
  const id = (fetchId += 1);
  const response = await sendRpc(pwPage, { id, method: "getSubmission" });
  expect(response.error).toBeUndefined();
  await waitForTheEditor(pwPage);

  return (await postedBlobBytes(pwPage, id, "getSubmission")).toString("utf-8");
};

/**
 * Drags from a point of the outline to a place, in steps. Before the drop it checks that the block
 * has left the place it was in, so that a block that stays was really taken.
 */
const drag = async (
  pwPage: Page,
  source: Locator,
  to: { x: number; y: number },
  {
    fromToolbox = false,
    leaves,
  }: { fromToolbox?: boolean; leaves?: Locator } = {},
): Promise<void> => {
  const outline = (await source.locator(".blocklyPath").first().boundingBox())!;
  const x = outline.x + 8;
  const y = outline.y + Math.min(outline.height / 2, 12);

  await pwPage.mouse.move(x, y);
  await pwPage.mouse.down();
  // a mostly vertical first move in the toolbox scrolls it instead of taking the block
  await pwPage.mouse.move(x + (fromToolbox ? 150 : -20), y + 30, { steps: 5 });
  await pwPage.mouse.move(to.x, to.y, { steps: 10 });

  if (leaves) {
    await expect(leaves).toHaveCount(0);
  }

  await pwPage.mouse.up();
  await waitForTheEditor(pwPage);
};

const toolboxMiddle = async (
  page: RpcPage,
): Promise<{ x: number; y: number }> => {
  const box = (await page.toolbox.boundingBox())!;

  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

/** Drags the variable from the toolbox into the number field of the block. */
const putVariableInto = async (
  pwPage: Page,
  page: RpcPage,
  holder: Locator,
): Promise<void> => {
  const slot = numberSlot(holder);
  await openVariablesCategory(pwPage);
  const reporter = paletteReporter(pwPage, "id-alpha");
  // the toolbox scrolls to the category
  await waitUntilStill(reporter);
  await expect(reporter).toBeInViewport();

  // a drop under the toolbox is lost
  await page.scrollBlockIntoView(holder);
  const box = (await slot.boundingBox())!;
  await drag(
    pwPage,
    reporter,
    { x: box.x + 8, y: box.y + box.height / 2 },
    { fromToolbox: true },
  );
};

/** Drags a move block from the toolbox to a free place and returns its id. */
const newMoveBlock = async (
  pwPage: Page,
  page: RpcPage,
  offsetY: number,
): Promise<string> => {
  const ids = (): Promise<string[]> =>
    pwPage
      .locator(
        "svg.blocklySvg .blocklyBlockCanvas > g.blocklyDraggable[data-id]",
      )
      .evaluateAll((blocks) => blocks.map((b) => b.getAttribute("data-id")!));
  const before = await ids();
  const toolbox = (await page.toolbox.boundingBox())!;

  await drag(
    pwPage,
    page.getBlockInToolbox("motion_movesteps"),
    { x: toolbox.x + toolbox.width + 60, y: toolbox.y + offsetY },
    { fromToolbox: true },
  );
  await expect.poll(async () => (await ids()).length).toBe(before.length + 1);

  return (await ids()).find((id) => !before.includes(id))!;
};

const selectSprite = async (
  pwPage: Page,
  page: RpcPage,
  name: string,
): Promise<void> => {
  await page.getSpriteSelectorItem(name).click();
  await waitForTheEditor(pwPage);
};

// The known bugs below assert the correct behavior and are expected to fail until they are fixed.
// The marker comes after the steps that set the test up, so a broken setup is still reported.
test.describe("/solve blocks of the task after the project was loaded again", () => {
  // the task as the platform keeps it: saved by a teacher, so that a submission fits it
  const savedTask = async (
    pwPage: Page,
    baseURL: string,
    reportersInSlots: boolean,
  ): Promise<Buffer> => {
    await open(pwPage, baseURL, "edit");
    const answer = await loadTaskFile(
      pwPage,
      await taskWithVariables(reportersInSlots),
    );
    expect(answer.error).toBeUndefined();

    return (await getSavedTaskZip(pwPage)).generateAsync({
      type: "nodebuffer",
    });
  };

  test.beforeEach(async ({ page }) => {
    await defineCustomMessageEvent(page);
  });

  for (const { kind, name, holderId, written } of [
    {
      kind: "variable",
      name: "alpha",
      holderId: turnId,
      written: variableInSlot,
    },
    { kind: "list", name: "items", holderId: moveId, written: listInSlot },
  ]) {
    // Known bug: once the submission is reopened, the reporter in the slot is no longer a block of
    // the task, so the student can delete it.
    test(`keeps the ${kind} of the task in its slot once the submission was reopened`, async ({
      page: pwPage,
      baseURL,
    }) => {
      const task = await savedTask(pwPage, baseURL!, true);
      let page = await startSolving(pwPage, baseURL!, task);
      let slotted = reporterIn(inWorkspace(pwPage, holderId), name);

      // in the first session the reporter comes back to its slot
      // on a narrow screen the stack starts under the toolbox
      await page.scrollBlockIntoView(inWorkspace(pwPage, holderId));
      await drag(pwPage, slotted, await toolboxMiddle(page), {
        leaves: slotted,
      });
      await expect(slotted).toHaveCount(1);

      const submission = await fetchSubmission(pwPage);
      expect(submission).toContain(written);

      page = await open(pwPage, baseURL!, "solve");
      expect(
        (await loadSubmissionFile(pwPage, task, submission)).error,
      ).toBeUndefined();
      await page.resetZoom();
      await zoomOutTwice(pwPage);
      slotted = reporterIn(inWorkspace(pwPage, holderId), name);
      await expect(slotted).toHaveCount(1);

      // on a narrow screen the stack starts under the toolbox
      await page.scrollBlockIntoView(inWorkspace(pwPage, holderId));
      await drag(pwPage, slotted, await toolboxMiddle(page), {
        leaves: slotted,
      });

      test.fail();
      await expect(slotted).toHaveCount(1, bugTimeout);
      expect(await fetchSubmission(pwPage)).toContain(written);
    });
  }

  // Known bug: after a fetch, a variable the student put into a block of their own is taken for a
  // block of the task.
  test("lets the student delete their variable from their block below a task stack after the submission was fetched", async ({
    page: pwPage,
    baseURL,
  }) => {
    const task = await savedTask(pwPage, baseURL!, false);
    const page = await startSolving(pwPage, baseURL!, task);
    const turn = inWorkspace(pwPage, turnId);

    // a block of the student at the end of the editable stack
    await page.appendNewBlockTo("motion_movesteps", turn);
    const holder = turn.locator(":scope > g.blocklyDraggable[data-id]");
    await expect(holder).toHaveCount(1);
    const own = reporterIn(holder, "alpha");

    // before the submission is fetched the student takes the reporter out again
    await putVariableInto(pwPage, page, holder);
    await expect(own).toHaveCount(1);
    await drag(pwPage, own, await toolboxMiddle(page), { leaves: own });
    await expect(own).toHaveCount(0);

    await putVariableInto(pwPage, page, holder);
    await expect(own).toHaveCount(1);

    expect(await fetchSubmission(pwPage)).toContain(variableInSlot);
    await expect(own).toHaveCount(1);

    await drag(pwPage, own, await toolboxMiddle(page), { leaves: own });

    // only the variable was taken, not the block that held it
    await expect(holder).toHaveCount(1);

    test.fail();
    await expect(own).toHaveCount(0, bugTimeout);
    expect(await fetchSubmission(pwPage)).not.toContain(variableAnywhere);
  });

  test("lets the student delete their variable from a free block of the first sprite after the submission was fetched", async ({
    page: pwPage,
    baseURL,
  }) => {
    const task = await savedTask(pwPage, baseURL!, false);
    const page = await startSolving(pwPage, baseURL!, task);
    const holder = inWorkspace(pwPage, await newMoveBlock(pwPage, page, 300));
    const own = reporterIn(holder, "alpha");
    await putVariableInto(pwPage, page, holder);
    await expect(own).toHaveCount(1);

    expect(await fetchSubmission(pwPage)).toContain(variableInSlot);
    await expect(own).toHaveCount(1);

    await drag(pwPage, own, await toolboxMiddle(page), { leaves: own });

    await expect(own).toHaveCount(0);
    await expect(holder).toHaveCount(1);
    expect(await fetchSubmission(pwPage)).not.toContain(variableAnywhere);
  });

  /**
   * A block with the variable in it and a plain block on the second sprite. The first sprite is
   * open while the submission is fetched, and the second one again afterwards.
   */
  const buildOnSecondSpriteAndFetch = async (
    pwPage: Page,
    page: RpcPage,
  ): Promise<{ holder: Locator; own: Locator; plain: Locator }> => {
    await selectSprite(pwPage, page, "Sprite2");
    const holder = inWorkspace(pwPage, await newMoveBlock(pwPage, page, 100));
    const plain = inWorkspace(pwPage, await newMoveBlock(pwPage, page, 220));
    const own = reporterIn(holder, "alpha");
    await putVariableInto(pwPage, page, holder);
    await expect(own).toHaveCount(1);

    // before the submission is fetched the student can take the reporter out again
    await drag(pwPage, own, await toolboxMiddle(page), { leaves: own });
    await expect(own).toHaveCount(0);
    await expect(holder).toHaveCount(1);
    await putVariableInto(pwPage, page, holder);
    await expect(own).toHaveCount(1);
    await selectSprite(pwPage, page, "Sprite1");

    expect(await fetchSubmission(pwPage)).toContain(variableInSlot);

    await selectSprite(pwPage, page, "Sprite2");
    await expect(own).toHaveCount(1);

    return { holder, own, plain };
  };

  // Known bug: the same on a sprite that is not open while the submission is fetched.
  test("lets the student delete their variable from their block on the second sprite after the submission was fetched", async ({
    page: pwPage,
    baseURL,
  }) => {
    const task = await savedTask(pwPage, baseURL!, false);
    const page = await startSolving(pwPage, baseURL!, task);
    const { holder, own } = await buildOnSecondSpriteAndFetch(pwPage, page);

    await drag(pwPage, own, await toolboxMiddle(page), { leaves: own });
    // only the variable was taken, not the block that held it
    await expect(holder).toHaveCount(1);

    test.fail();
    await expect(own).toHaveCount(0, bugTimeout);
    expect(await fetchSubmission(pwPage)).not.toContain(variableAnywhere);
  });

  // Known bug: fetching the submission switches the editor to the first sprite.
  test("keeps the blocks of the second sprite shown after the submission was fetched", async ({
    page: pwPage,
    baseURL,
  }) => {
    const page = await startSolving(
      pwPage,
      baseURL!,
      await tasks.testTask.file,
    );
    await selectSprite(pwPage, page, "Sprite2");
    const plainId = await newMoveBlock(pwPage, page, 220);
    const plain = inWorkspace(pwPage, plainId);
    await expect(plain).toHaveCount(1);

    expect(await fetchSubmission(pwPage)).toContain(plainId);

    test.fail();
    await expect(plain).toHaveCount(1, bugTimeout);
  });

  test("lets the student delete their own blocks with number fields on the second sprite after the submission was fetched", async ({
    page: pwPage,
    baseURL,
  }) => {
    const task = await savedTask(pwPage, baseURL!, false);
    const page = await startSolving(pwPage, baseURL!, task);
    const { holder, plain } = await buildOnSecondSpriteAndFetch(pwPage, page);

    await drag(pwPage, plain, await toolboxMiddle(page), { leaves: plain });
    await expect(plain).toHaveCount(0);

    // the block that still holds the variable
    await drag(pwPage, holder, await toolboxMiddle(page));
    await expect(holder).toHaveCount(0);
  });

  test("deletes all blocks of the student from the workspace menu after the submission was fetched", async ({
    page: pwPage,
    baseURL,
  }) => {
    const task = await savedTask(pwPage, baseURL!, false);
    const page = await startSolving(pwPage, baseURL!, task);
    const { holder, plain } = await buildOnSecondSpriteAndFetch(pwPage, page);
    pwPage.on("dialog", (dialog) => dialog.accept());
    const toolbox = (await page.toolbox.boundingBox())!;

    await pwPage.mouse.click(toolbox.x + toolbox.width + 30, toolbox.y + 30, {
      button: "right",
    });
    await pwPage.locator(".goog-menuitem", { hasText: /Delete/ }).click();

    await expect(holder).toHaveCount(0);
    await expect(plain).toHaveCount(0);
    await expect(page.blocksOfCurrentTarget).toHaveCount(0);
  });
  // Known bug: the same for a variable that the student left loose on the workspace.
  test("lets the student delete a variable they left loose on the second sprite after the submission was fetched", async ({
    page: pwPage,
    baseURL,
  }) => {
    const task = await savedTask(pwPage, baseURL!, false);
    const page = await startSolving(pwPage, baseURL!, task);
    await selectSprite(pwPage, page, "Sprite2");
    const own = pwPage
      .locator("svg.blocklySvg .blocklyBlockCanvas > g.blocklyDraggable")
      .filter({ hasText: "alpha" });

    const putLoose = async (): Promise<void> => {
      await openVariablesCategory(pwPage);
      const reporter = paletteReporter(pwPage, "id-alpha");
      // the toolbox scrolls to the category
      await waitUntilStill(reporter);
      const box = (await page.toolbox.boundingBox())!;
      await drag(
        pwPage,
        reporter,
        { x: box.x + box.width + 60, y: box.y + 200 },
        { fromToolbox: true },
      );
      await expect(own).toHaveCount(1);
    };

    // before the submission is fetched the student can delete it
    await putLoose();
    await drag(pwPage, own, await toolboxMiddle(page), { leaves: own });
    await expect(own).toHaveCount(0);
    await putLoose();

    await selectSprite(pwPage, page, "Sprite1");
    expect(await fetchSubmission(pwPage)).toContain(variableAnywhere);
    await selectSprite(pwPage, page, "Sprite2");
    await expect(own).toHaveCount(1);

    await drag(pwPage, own, await toolboxMiddle(page), { leaves: own });

    test.fail();
    await expect(own).toHaveCount(0, bugTimeout);
    expect(await fetchSubmission(pwPage)).not.toContain(variableAnywhere);
  });
});
