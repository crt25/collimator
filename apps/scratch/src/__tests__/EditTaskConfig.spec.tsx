import { test, expect } from "playwright-test-coverage";
import {
  defineCustomMessageEvent,
  MockMessageEvent,
} from "./mock-message-event";
import { AssertionTaskPage } from "./page-objects/assertion-task";
import { ModesPage } from "./page-objects/modes-page";
import { EditTaskPage } from "./page-objects/edit-task";
import { TestTaskPage } from "./page-objects/test-task";
import { ScratchEditorPage } from "./page-objects/scratch-editor";
import { exportedCrtConfig, sendRpc } from "./rpc-helpers";
import { loadTask } from "./helpers";
import tasks from "./tasks";
import { changedTask } from "./tasks/task-builders";

declare global {
  interface Window {
    // we store posted messages on the window object instead of actually posting so we can assert on them
    postedMessages: { message: unknown; options: unknown }[];
    MockMessageEvent: typeof MockMessageEvent;
  }
}

test.describe("/edit task config", () => {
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

  test("exports the maximum execution time in milliseconds and shows it in seconds", async ({
    page: pwPage,
  }) => {
    const { page } = await AssertionTaskPage.load(pwPage);
    const { taskConfig } = ModesPage.attach(pwPage);

    // the task allows 5 seconds
    await page.openTaskConfig();
    await expect(taskConfig.maximumExecutionTime).toHaveValue("5");

    await taskConfig.maximumExecutionTime.fill("7");
    await taskConfig.save.click();

    expect(await exportedCrtConfig(pwPage, 8)).toMatchObject({
      maximumExecutionTimeInMs: 7000,
    });

    await page.openTaskConfig();
    await expect(taskConfig.maximumExecutionTime).toHaveValue("7");
  });

  test("shows the assertion settings even when the task has no assertion blocks", async ({
    page: pwPage,
  }) => {
    const { page } = await TestTaskPage.load(pwPage);
    const { taskConfig } = ModesPage.attach(pwPage);

    await page.openTaskConfig();

    await expect(taskConfig.save).toBeVisible();
    await expect(taskConfig.assertions).toHaveCount(1);
    await expect(taskConfig.maximumExecutionTime).toHaveCount(1);
  });

  test("ticks the variable and custom block boxes when all blocks are allowed", async ({
    page: pwPage,
  }) => {
    const { page } = await TestTaskPage.load(pwPage);
    const { taskConfig } = ModesPage.attach(pwPage);

    await page.openTaskConfig();
    // the task does not allow them
    await expect(taskConfig.variableBlocks).not.toBeChecked();
    await expect(taskConfig.customBlocks).not.toBeChecked();

    await taskConfig.allowAllBlocks.click();

    await expect(taskConfig.variableBlocks).toBeChecked();
    await expect(taskConfig.customBlocks).toBeChecked();
  });

  test("clears the variable and custom block boxes when no blocks are allowed", async ({
    page: pwPage,
  }) => {
    const { page } = await TestTaskPage.load(pwPage);
    const { taskConfig } = ModesPage.attach(pwPage);

    await page.openTaskConfig();
    await taskConfig.allowAllBlocks.click();
    await taskConfig.allowNoBlocks.click();

    await expect(taskConfig.variableBlocks).not.toBeChecked();
    await expect(taskConfig.customBlocks).not.toBeChecked();
  });

  // Known bug: unticking "Allow variable blocks" after "allow all" changes the list of blocks that
  // "allow all" hands out, so the next "allow all" comes back with variable blocks not allowed. The box
  // shows the right state for a moment and is then set back by an effect, so the saved config is the
  // reliable place to look. The expectation is the correct behavior, so the test is expected to fail
  // until this is fixed.
  test("allows variable blocks each time all blocks are allowed", async ({
    page: pwPage,
  }) => {
    test.fail();

    const { page } = await TestTaskPage.load(pwPage);
    const { taskConfig } = ModesPage.attach(pwPage);

    await page.openTaskConfig();

    await taskConfig.allowAllBlocks.click();
    await taskConfig.variableBlocks.uncheck();
    await taskConfig.allowNoBlocks.click();
    await taskConfig.allowAllBlocks.click();
    await taskConfig.save.click();

    const config = (await exportedCrtConfig(pwPage, 12)) as {
      allowedBlocks: { variables?: boolean };
    };

    expect(config.allowedBlocks.variables).toBe(true);
  });

  test("restores the block limits and the stage interaction when the task config is closed without saving", async ({
    page: pwPage,
  }) => {
    const { page } = await TestTaskPage.load(pwPage);
    const { taskConfig } = ModesPage.attach(pwPage);

    await expect(page.getBlockConfigButton("motion_movesteps")).toHaveText("7");

    await page.openTaskConfig();
    await taskConfig.allowNoBlocks.click();
    // the change is applied at once, before the form is saved
    await expect(page.getBlockConfigButton("motion_movesteps")).toHaveText("0");
    await taskConfig.stageInteraction.check();
    await taskConfig.close.click();

    await expect(page.getBlockConfigButton("motion_movesteps")).toHaveText("7");

    await page.openTaskConfig();
    await expect(taskConfig.stageInteraction).not.toBeChecked();
  });

  test("shows the saved maximum execution time again when the task config is closed without saving", async ({
    page: pwPage,
  }) => {
    const { page } = await AssertionTaskPage.load(pwPage);
    const { taskConfig } = ModesPage.attach(pwPage);

    await page.openTaskConfig();
    await taskConfig.maximumExecutionTime.fill("60");
    await taskConfig.close.click();

    await page.openTaskConfig();
    await expect(taskConfig.maximumExecutionTime).toHaveValue("5");
  });

  test("shows the default maximum execution time again for a task without one when the task config is closed without saving", async ({
    page: pwPage,
  }) => {
    const task = changedTask(tasks.assertionTask, {
      crt: (crt) => {
        (crt as unknown as Record<string, unknown>).maximumExecutionTimeInMs =
          null;
      },
    });
    await loadTask(pwPage, task);
    const page = ModesPage.attach(pwPage);
    const { taskConfig } = page;

    await page.openTaskConfig();
    await expect(taskConfig.maximumExecutionTime).toHaveValue("30");
    await taskConfig.maximumExecutionTime.fill("60");
    await taskConfig.close.click();
    await expect(page.taskConfigForm).toHaveCount(0);

    await page.openTaskConfig();
    await expect(taskConfig.maximumExecutionTime).toHaveValue("30");
  });

  test("exports a maximum execution time of zero as zero", async ({
    page: pwPage,
  }) => {
    const { page } = await AssertionTaskPage.load(pwPage);
    const { taskConfig } = ModesPage.attach(pwPage);

    await page.openTaskConfig();
    await taskConfig.maximumExecutionTime.fill("0");
    await taskConfig.save.click();

    // the form accepts zero and saves it as it is (a known quirk to confirm)
    expect(await exportedCrtConfig(pwPage, 9)).toMatchObject({
      maximumExecutionTimeInMs: 0,
    });
  });

  test("exports an empty maximum execution time as null", async ({
    page: pwPage,
  }) => {
    const { page } = await AssertionTaskPage.load(pwPage);
    const { taskConfig } = ModesPage.attach(pwPage);

    await page.openTaskConfig();
    await taskConfig.maximumExecutionTime.fill("");
    await taskConfig.save.click();

    // an empty field is saved as null, which makes a submission stop the run at once
    // (a known quirk to confirm)
    expect(await exportedCrtConfig(pwPage, 10)).toMatchObject({
      maximumExecutionTimeInMs: null,
    });
  });

  // Known bug: after the task config is saved a second time, with nothing changed, the task has
  // neither passed nor failed assertions (an empty result, as in the double green flag bug), although
  // it reported one passed assertion after the first save. Saving emits "enable assertions" every
  // time, which probably registers the listeners of the assertions extension again. The expectation
  // is the correct behavior, so the test is expected to fail until this is fixed.
  test("keeps a correct solution correct when the task config is saved again", async ({
    page: pwPage,
  }) => {
    test.fail();

    const editPage = await EditTaskPage.load(pwPage);
    const { page } = await AssertionTaskPage.load(pwPage);
    const { taskConfig } = ModesPage.attach(pwPage);

    // solve the task and run it once with assertions on
    for (let i = 0; i < 5; i++) {
      await page.appendNewBlockToBottomOfStack(
        "motion_movesteps",
        page.taskBlocks.catActor.visualTopOfEditableStack,
      );
    }
    await editPage.enableAssertions();
    await page.pressGreenFlag();
    await expect(page.assertionState.passed).toHaveText("1");

    // save the form again without changing anything
    await page.openTaskConfig();
    await taskConfig.save.click();

    // the task that is fetched now must still report the passed assertion, as it does without the
    // second save and when the form is closed without saving
    const task = await sendRpc(pwPage, { id: 11, method: "getTask" });
    const result = task.result as {
      initialSolution: { passedTests: unknown[]; failedTests: unknown[] };
    };

    expect(result.initialSolution.passedTests).toHaveLength(1);
    expect(result.initialSolution.failedTests).toHaveLength(0);
  });
});
