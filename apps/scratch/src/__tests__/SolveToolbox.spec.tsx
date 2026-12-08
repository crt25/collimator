import { test, expect } from "playwright-test-coverage";
import {
  defineCustomMessageEvent,
  MockMessageEvent,
} from "./mock-message-event";
import { ScratchEditorPage } from "./page-objects/scratch-editor";
import { ToolboxPage } from "./page-objects/toolbox-page";
import { sendRpc, sendTask, submittedProject } from "./rpc-helpers";
import tasks, { TestTask } from "./tasks";
import { changedTask } from "./tasks/task-builders";
import type { Page } from "playwright/test";

declare global {
  interface Window {
    // we store posted messages on the window object instead of actually posting so we can assert on them
    postedMessages: { message: unknown; options: unknown }[];
    MockMessageEvent: typeof MockMessageEvent;
  }
}

const allBlocksDisabled = "All blocks are disabled";
const stageLabel = "Stage selected: no motion blocks";

/** A task whose `allowedBlocks` are replaced by the given object, keys in the given order. */
const withAllowedBlocks = (
  allowedBlocks: Record<string, unknown> | null,
  base: TestTask = tasks.testTask,
): TestTask =>
  changedTask(base, {
    crt: (crt) => {
      (crt as unknown as { allowedBlocks: unknown }).allowedBlocks =
        allowedBlocks;
    },
  });

/** Sends a task and waits until its blocks are in the workspace of Sprite1. */
const loadTestTask = async (
  pwPage: Page,
  task: TestTask,
  options: { id?: number; params?: Record<string, unknown> } = {},
) => {
  const response = await sendTask(pwPage, task.file, options);
  expect(response.error).toBeUndefined();

  await expect(ToolboxPage.attach(pwPage).blocksOfCurrentTarget).toHaveCount(
    tasks.testTask.blocksOfMainTarget,
  );

  return response;
};

/**
 * Selects the stage and waits until the toolbox has been rebuilt for it: the "switch costume to"
 * block of a sprite carries the id of its target, so the toolbox is rebuilt once the sprite's
 * blocks are gone from the workspace.
 */
const selectStage = async (page: ToolboxPage) => {
  await page.selectStage();
  await expect(page.blocksOfCurrentTarget).toHaveCount(0);
};

/** Makes a variable from the Variables category, as a student does, for all sprites or for the selected sprite only. */
const makeVariable = async (
  pwPage: Page,
  name: string,
  scope: "For all sprites" | "For this sprite only",
) => {
  await ToolboxPage.attach(pwPage).getCategory("Variables").click();
  await pwPage.getByText("Make a Variable", { exact: true }).click();
  await pwPage.locator(".ReactModalPortal input:not([type=radio])").fill(name);
  await pwPage.getByText(scope, { exact: true }).click();
  await pwPage.getByRole("button", { name: "OK" }).click();
  await expect(pwPage.locator(".ReactModalPortal input")).toHaveCount(0);
};

/** The names of the variables of every target in a submission, by target name. */
const variablesInSubmission = async (pwPage: Page, id: number) => {
  await sendRpc(pwPage, { id, method: "getSubmission" });
  const project = await submittedProject(pwPage, id);

  return Object.fromEntries(
    project.targets.map((target) => [
      target.name,
      Object.values(
        (target as unknown as { variables: Record<string, [string, unknown]> })
          .variables,
      ).map(([name]) => name),
    ]),
  );
};

/** test-task whose Sprite1 has the definition of a custom block "interrupteur" with one input. */
const withCustomBlockDefinition = (customBlocks: boolean): TestTask =>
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
        x: 400,
        y: 400,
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
          proccode: "interrupteur %s",
          argumentids: '["inputId"]',
          argumentnames: '["etat"]',
          argumentdefaults: '[""]',
          warp: "false",
        },
      };
      blocks.inputReporter = {
        opcode: "argument_reporter_string_number",
        next: null,
        parent: "prototype",
        inputs: {},
        fields: { VALUE: ["etat", null] },
        shadow: true,
        topLevel: false,
      };
    },
    crt: (crt) => {
      (crt.allowedBlocks as Record<string, unknown>).customBlocks =
        customBlocks;
    },
  });

/** The blocks of Sprite1 of test-task plus the definition of the custom block (its prototype and input are not counted). */
const blocksWithDefinition = tasks.testTask.blocksOfMainTarget + 1;

test.describe("/solve toolbox", () => {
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

  test("shows students only the blocks the task lists", async ({
    page: pwPage,
  }) => {
    const page = ToolboxPage.attach(pwPage);

    // test-task: motion_movesteps 7, motion_turnright 2, motion_goto -1
    await loadTestTask(pwPage, tasks.testTask);

    await expect
      .poll(() => page.flyoutOpcodes())
      .toEqual(["motion_movesteps", "motion_turnright", "motion_goto"]);
    await expect(page.getBlockInToolbox("motion_turnleft")).toHaveCount(0);
  });

  test("hides a block the task lists with a limit of zero", async ({
    page: pwPage,
  }) => {
    const page = ToolboxPage.attach(pwPage);

    await loadTestTask(
      pwPage,
      withAllowedBlocks({
        motion_movesteps: 7,
        motion_turnright: 0,
        motion_goto: -1,
      }),
    );

    await expect
      .poll(() => page.flyoutOpcodes())
      .toEqual(["motion_movesteps", "motion_goto"]);
    await expect(page.getBlockInToolbox("motion_turnright")).toHaveCount(0);
  });

  test("shows only the categories that have an allowed block", async ({
    page: pwPage,
  }) => {
    const page = ToolboxPage.attach(pwPage);

    await loadTestTask(pwPage, tasks.testTask);

    await expect(page.categories).toHaveText(["Motion"]);
  });

  test("shows the categories in the fixed order whatever the order of the task config", async ({
    page: pwPage,
  }) => {
    const page = ToolboxPage.attach(pwPage);

    await loadTestTask(
      pwPage,
      withAllowedBlocks({
        operator_add: -1,
        control_wait: -1,
        event_whenflagclicked: -1,
        sound_stopallsounds: -1,
        looks_nextbackdrop: -1,
        sensing_timer: -1,
        motion_movesteps: -1,
        variables: true,
        customBlocks: true,
      }),
    );

    await expect(page.categories).toHaveText([
      "Motion",
      "Looks",
      "Sound",
      "Events",
      "Control",
      "Sensing",
      "Operators",
      "Variables",
      "My Blocks",
    ]);
  });

  test("shows the blocks of a category in the order of the task config", async ({
    page: pwPage,
  }) => {
    const page = ToolboxPage.attach(pwPage);

    // the palette order is movesteps, turnright, ..., goto (see /edit toolbox)
    await loadTestTask(
      pwPage,
      withAllowedBlocks({
        motion_goto: -1,
        motion_turnright: 2,
        motion_movesteps: 7,
      }),
    );

    await expect
      .poll(() => page.flyoutOpcodes())
      .toEqual(["motion_goto", "motion_turnright", "motion_movesteps"]);
  });

  test("shows one category saying all blocks are disabled when the task allows no block", async ({
    page: pwPage,
  }) => {
    const page = ToolboxPage.attach(pwPage);

    // first a task with blocks, so that the message is shown by the rebuild for the second task
    await loadTestTask(pwPage, tasks.testTask, { id: 1 });
    await expect(page.categories).toHaveText(["Motion"]);

    await loadTestTask(pwPage, withAllowedBlocks({}), { id: 2 });

    await expect(page.categories).toHaveText([allBlocksDisabled]);
    await expect(page.flyoutBlocks).toHaveCount(0);
  });

  test("shows one category saying all blocks are disabled when the task has no config file", async ({
    page: pwPage,
  }) => {
    const page = ToolboxPage.attach(pwPage);

    await loadTestTask(pwPage, tasks.testTask, { id: 1 });
    await expect(page.categories).toHaveText(["Motion"]);

    await loadTestTask(
      pwPage,
      changedTask(tasks.testTask, { removeFiles: ["crt.json"] }),
      { id: 2 },
    );

    await expect(page.categories).toHaveText([allBlocksDisabled]);
    await expect(page.flyoutBlocks).toHaveCount(0);
  });

  test("does not say all blocks are disabled when only the variables are allowed", async ({
    page: pwPage,
  }) => {
    const page = ToolboxPage.attach(pwPage);

    await loadTestTask(pwPage, withAllowedBlocks({ variables: true }));

    await expect(page.categories).toHaveText(["Variables"]);
    await expect(page.getCategory(allBlocksDisabled)).toHaveCount(0);
  });

  test("ignores keys of the task config that are no block", async ({
    page: pwPage,
  }) => {
    const page = ToolboxPage.attach(pwPage);

    const response = await loadTestTask(
      pwPage,
      withAllowedBlocks({
        motion_movesteps: 7,
        motion_doesnotexist: 3,
        foo: 1,
      }),
    );

    expect(response.error).toBeUndefined();
    await expect(page.categories).toHaveText(["Motion"]);
    await expect.poll(() => page.flyoutOpcodes()).toEqual(["motion_movesteps"]);
  });

  test("leaves out the motion category for the stage when no motion block is allowed", async ({
    page: pwPage,
  }) => {
    const page = ToolboxPage.attach(pwPage);

    await loadTestTask(pwPage, withAllowedBlocks({ looks_nextbackdrop: -1 }));
    await expect(page.categories).toHaveText(["Looks"]);

    await selectStage(page);

    await expect(page.getBlockInToolbox("looks_nextbackdrop")).toHaveCount(1);
    await expect(page.categories).toHaveText(["Looks"]);
    await expect(page.flyoutLabels.filter({ hasText: stageLabel })).toHaveCount(
      0,
    );
  });

  test("says all blocks are disabled for the stage when only sprite blocks are allowed", async ({
    page: pwPage,
  }) => {
    const page = ToolboxPage.attach(pwPage);

    // "say" exists only for sprites
    await loadTestTask(pwPage, withAllowedBlocks({ looks_say: -1 }));
    await expect(page.categories).toHaveText(["Looks"]);
    await expect(page.getBlockInToolbox("looks_say")).toHaveCount(1);

    await page.selectStage();

    await expect(page.categories).toHaveText([allBlocksDisabled]);
    await expect(page.flyoutBlocks).toHaveCount(0);

    await page.getSpriteSelectorItem("Sprite1").click();

    await expect(page.categories).toHaveText(["Looks"]);
    await expect(page.getBlockInToolbox("looks_say")).toHaveCount(1);
  });

  test("hides the blocks and the category of an extension the task does not list", async ({
    page: pwPage,
  }) => {
    const page = ToolboxPage.attach(pwPage);

    // assertion-task uses the assertions extension and allows only motion_movesteps
    await sendTask(pwPage, tasks.assertionTask.file);
    await expect(page.getBlockInToolbox("motion_movesteps")).toHaveCount(1);

    await expect(
      page.getBlockInToolbox("assertions_event_whenTaskFinishedRunning"),
    ).toHaveCount(0);
    await expect(page.getBlockInToolbox("assertions_noop_assert")).toHaveCount(
      0,
    );
    await expect(page.categories).toHaveText(["Motion"]);
  });

  test("shows an extension block the task lists and hides one listed with zero", async ({
    page: pwPage,
  }) => {
    const page = ToolboxPage.attach(pwPage);

    await sendTask(
      pwPage,
      withAllowedBlocks(
        {
          motion_movesteps: 6,
          assertions_noop_assert: -1,
          assertions_event_whenTaskFinishedRunning: 0,
        },
        tasks.assertionTask,
      ).file,
    );

    await expect(page.getBlockInToolbox("assertions_noop_assert")).toHaveCount(
      1,
    );
    await expect(
      page.getBlockInToolbox("assertions_event_whenTaskFinishedRunning"),
    ).toHaveCount(0);
    await expect(page.categories).toHaveText(["Motion", "Assertions"]);
  });

  test("hides the extension blocks the task does not list in the high contrast theme", async ({
    page: pwPage,
  }) => {
    // Bug B20: in a theme other than the default one the extension category is written back
    // with self-closing blocks (<block type="..."/>), which the filter of makeToolboxXML does not
    // match, so the "when task finished running" hat and the Assertions category are shown to students
    test.fail();

    const page = ToolboxPage.attach(pwPage);

    // the high contrast theme is chosen from the system setting when the page loads
    await pwPage.emulateMedia({ contrast: "more" });
    await pwPage.reload();
    await pwPage.waitForSelector(
      '[*|href="/scratch/static/blocks-media/high-contrast/zoom-reset.svg"]',
    );

    await sendTask(pwPage, tasks.assertionTask.file);
    await expect(page.getBlockInToolbox("motion_movesteps")).toHaveCount(1);

    await expect(
      page.getBlockInToolbox("assertions_event_whenTaskFinishedRunning"),
    ).toHaveCount(0);
    await expect(page.getBlockInToolbox("assertions_noop_assert")).toHaveCount(
      0,
    );
    await expect(page.categories).toHaveText(["Motion"]);
  });

  test("translates the category saying all blocks are disabled", async ({
    page: pwPage,
  }) => {
    // Bug B22: the text is built once when the module is loaded, before any language is set,
    // so it stays in English (fr.json has "Tous les blocs sont désactivés")
    test.fail();

    const page = ToolboxPage.attach(pwPage);

    await loadTestTask(pwPage, withAllowedBlocks({ variables: true }), {
      id: 1,
      params: { language: "fr" },
    });
    // the category names are translated
    await expect(page.categories).toHaveText(["Variables"]);

    await loadTestTask(pwPage, withAllowedBlocks({}), {
      id: 2,
      params: { language: "fr" },
    });

    await expect(page.categories).toHaveText([
      "Tous les blocs sont désactivés",
    ]);
  });

  test("shows no block before a task is loaded", async ({ page: pwPage }) => {
    const page = ToolboxPage.attach(pwPage);

    // the config before the first load allows nothing (the mapping predicted the full palette)
    await expect(page.categories).toHaveText([allBlocksDisabled]);
    await expect(page.flyoutBlocks).toHaveCount(0);
  });

  test("shows no category and no block for a task whose allowed blocks are null", async ({
    page: pwPage,
  }) => {
    const page = ToolboxPage.attach(pwPage);
    await expect(page.categories).toHaveText([allBlocksDisabled]);

    const response = await sendTask(pwPage, withAllowedBlocks(null).file);

    // quirk Q25: the load reports success, but the editor shows neither the full palette (the
    // mapping's prediction) nor the message, and none of the blocks of the task
    expect(response.error).toBeUndefined();
    await expect(page.getCategory(allBlocksDisabled)).toHaveCount(0);
    await expect(page.categories).toHaveCount(0);
    await expect(page.flyoutBlocks).toHaveCount(0);
    await expect(page.blocksOfCurrentTarget).toHaveCount(0);
  });

  test("shows a block whose limit is not a number", async ({
    page: pwPage,
  }) => {
    const page = ToolboxPage.attach(pwPage);

    // only a limit of exactly 0 hides a block
    await loadTestTask(
      pwPage,
      withAllowedBlocks({
        motion_movesteps: null,
        motion_turnright: true,
        motion_goto: "0",
      }),
    );

    await expect
      .poll(() => page.flyoutOpcodes())
      .toEqual(["motion_movesteps", "motion_turnright", "motion_goto"]);
  });

  test("keeps the toolbox of the loaded task when a later task cannot be loaded", async ({
    page: pwPage,
  }) => {
    const page = ToolboxPage.attach(pwPage);

    await loadTestTask(pwPage, tasks.testTask, { id: 1 });
    await expect
      .poll(() => page.flyoutOpcodes())
      .toEqual(["motion_movesteps", "motion_turnright", "motion_goto"]);

    // a target without costumes: the toolbox cannot be built for it
    const response = await sendTask(
      pwPage,
      tasks.createNoCostumesOrSoundsTask().file,
      { id: 2 },
    );

    expect(response.error).toBe("The Scratch VM failed to load the project.");
    await expect(page.categories).toHaveText(["Motion"]);
    await expect
      .poll(() => page.flyoutOpcodes())
      .toEqual(["motion_movesteps", "motion_turnright", "motion_goto"]);
  });

  test("offers the custom block of the task in my blocks when the task allows custom blocks", async ({
    page: pwPage,
  }) => {
    const page = ToolboxPage.attach(pwPage);

    // teacher report, item 7
    await sendTask(pwPage, withCustomBlockDefinition(true).file);
    await expect(page.blocksOfCurrentTarget).toHaveCount(blocksWithDefinition);

    await expect(page.categories).toHaveText(["Motion", "My Blocks"]);
    const call = page.getBlockInToolbox("procedures_call");
    await expect(call).toHaveCount(1);
    await expect
      .poll(() => page.fieldTexts(call))
      .toEqual([" ", "interrupteur"]);

    // a student can use it
    await page.getCategory("My Blocks").click();
    await page.createNewStack("procedures_call");
    await expect(page.blocksOfCurrentTarget).toHaveCount(
      blocksWithDefinition + 1,
    );
  });

  test("offers no custom block when the task does not allow custom blocks", async ({
    page: pwPage,
  }) => {
    const page = ToolboxPage.attach(pwPage);

    await sendTask(pwPage, withCustomBlockDefinition(false).file);

    // the definition stays in the workspace, but there is no category to take a call from
    await expect(page.blocksOfCurrentTarget).toHaveCount(blocksWithDefinition);
    await expect(page.categories).toHaveText(["Motion"]);
    await expect(page.getBlockInToolbox("procedures_call")).toHaveCount(0);
  });

  test("shows the variables made in the first sprite in its variables category", async ({
    page: pwPage,
  }) => {
    const page = ToolboxPage.attach(pwPage);
    // the reporter of the variable (the dropdowns of the other variable blocks show the name too)
    const variable = page.flyoutBlocks.filter({ hasText: /^globalvar$/ });

    // the counterpart of the next test, in the sprite that is selected after the load
    await loadTestTask(pwPage, withAllowedBlocks({ variables: true }));

    await makeVariable(pwPage, "globalvar", "For all sprites");

    await expect(variable).toHaveCount(1);
  });

  test("shows the variables made in the second sprite in its variables category", async ({
    page: pwPage,
  }) => {
    // Bug B23 (teacher report, item 6): a variable made while the second sprite is selected is
    // created (it is in the submission) but is not shown in the toolbox of any sprite, so students
    // cannot use it
    test.fail();

    const page = ToolboxPage.attach(pwPage);
    // the reporter of the variable (the dropdowns of the other variable blocks show the name too)
    const variable = (name: string) =>
      page.flyoutBlocks.filter({ hasText: new RegExp(`^${name}$`) });

    await loadTestTask(pwPage, withAllowedBlocks({ variables: true }));
    await page.getSpriteSelectorItem("Sprite2").click();
    await expect(page.blocksOfCurrentTarget).toHaveCount(0);

    await makeVariable(pwPage, "globalvar", "For all sprites");
    await makeVariable(pwPage, "localvar", "For this sprite only");

    // both variables exist
    expect(await variablesInSubmission(pwPage, 5)).toMatchObject({
      Stage: expect.arrayContaining(["globalvar"]),
      Sprite2: ["localvar"],
    });

    await expect(variable("globalvar")).toHaveCount(1);
    await expect(variable("localvar")).toHaveCount(1);

    // as in Scratch, the other sprite sees only the variable for all sprites
    await page.getSpriteSelectorItem("Sprite1").click();
    await expect(page.blocksOfCurrentTarget).toHaveCount(
      tasks.testTask.blocksOfMainTarget,
    );
    await expect(variable("globalvar")).toHaveCount(1);
    await expect(variable("localvar")).toHaveCount(0);
  });
});
