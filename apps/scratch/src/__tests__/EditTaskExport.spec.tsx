import JSZip from "jszip";
import { test, expect } from "playwright-test-coverage";
import {
  defineCustomMessageEvent,
  MockMessageEvent,
} from "./mock-message-event";
import { EditTaskPage } from "./page-objects/edit-task";
import { ModesPage } from "./page-objects/modes-page";
import { RpcPage } from "./page-objects/rpc-page";
import { ScratchEditorPage } from "./page-objects/scratch-editor";
import {
  exportedCrtConfig,
  exportedZip,
  postedBlobBytes,
  sendRpc,
  sendTask,
} from "./rpc-helpers";
import tasks from "./tasks";
import { changedTask, Project } from "./tasks/task-builders";

declare global {
  interface Window {
    // we store posted messages on the window object instead of actually posting so we can assert on them
    postedMessages: { message: unknown; options: unknown }[];
    MockMessageEvent: typeof MockMessageEvent;
  }
}

const EDITABLE_STACK_ID = "DMA4vbfmH7Ag=.YTb639";

// The test task: three stacks in Sprite1 (✍️ editable, 🔒 frozen, + appendable), movesteps limited to 7.
test.describe("/edit task export", () => {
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

  test("exports the project, the config and every asset the project lists", async ({
    page: pwPage,
  }) => {
    await sendTask(pwPage, tasks.testTask.file);

    const zip = await exportedZip(pwPage, 20);

    const crt = JSON.parse(await zip.file("crt.json")!.async("string"));
    const project = JSON.parse(
      await zip.file("project.json")!.async("string"),
    ) as Project;

    expect(crt.allowedBlocks).toEqual(tasks.testTask.crtConfig.allowedBlocks);
    expect(crt.freezeStateByBlockId).toEqual(
      tasks.testTask.crtConfig.freezeStateByBlockId,
    );

    for (const target of project.targets) {
      for (const costume of target.costumes) {
        expect(
          zip.file(`${costume.assetId}.${costume.dataFormat}`),
        ).not.toBeNull();
      }
    }
  });

  test("gives the same project and config when the task is fetched as when it is exported", async ({
    page: pwPage,
  }) => {
    await sendTask(pwPage, tasks.testTask.file);

    const exported = await exportedCrtConfig(pwPage, 21);

    const task = await sendRpc(pwPage, { id: 22, method: "getTask" });
    expect(task.error).toBeUndefined();

    const fetched = await JSZip.loadAsync(
      await postedBlobBytes(pwPage, 22, "getTask"),
    );

    expect(JSON.parse(await fetched.file("crt.json")!.async("string"))).toEqual(
      exported,
    );
    expect(fetched.file("project.json")).not.toBeNull();
  });

  test("loads an exported task again with the same limits, states and blocks", async ({
    page: pwPage,
  }) => {
    await sendTask(pwPage, tasks.testTask.file);
    const page = RpcPage.attach(pwPage);

    const firstCrt = await exportedCrtConfig(pwPage, 23);
    const exportedFile = await postedBlobBytes(pwPage, 23, "exportTask");

    // a fresh page, so nothing of the first load is left
    await pwPage.reload();
    await pwPage.waitForSelector(ScratchEditorPage.zoomResetButtonSelector);
    const response = await sendTask(pwPage, Promise.resolve(exportedFile), {
      id: 2,
    });

    expect(response.error).toBeUndefined();
    await expect(page.blocksOfCurrentTarget).toHaveCount(
      tasks.testTask.blocksOfMainTarget,
    );
    await expect(pwPage.getByTestId("stack-freeze-button")).toHaveText([
      "✍️",
      "🔒",
      "+",
    ]);
    await expect(page.getBlockConfigButton("motion_movesteps")).toHaveText("7");
    expect(await exportedCrtConfig(pwPage, 24)).toEqual(firstCrt);
  });

  test("fills the keys a config does not have with their defaults in the export", async ({
    page: pwPage,
  }) => {
    const task = changedTask(tasks.testTask, {
      crt: (crt) => {
        delete (crt as Partial<typeof crt>).freezeStateByBlockId;
        delete (crt as Partial<typeof crt>).maximumExecutionTimeInMs;
        delete (crt as Partial<typeof crt>).enableStageInteractions;
      },
    });

    const response = await sendTask(pwPage, task.file);

    expect(response.error).toBeUndefined();
    // toEqual, not toMatchObject: an empty object in toMatchObject accepts any object
    expect(await exportedCrtConfig(pwPage, 25)).toEqual({
      allowedBlocks: tasks.testTask.crtConfig.allowedBlocks,
      freezeStateByBlockId: {},
      maximumExecutionTimeInMs: 30000,
      enableStageInteractions: false,
    });
  });

  test("keeps a key of the config that the app does not know when the task is exported", async ({
    page: pwPage,
  }) => {
    const task = changedTask(tasks.testTask, {
      crt: (crt) => {
        (crt as unknown as Record<string, unknown>).someFutureKey = { a: 1 };
      },
    });

    const response = await sendTask(pwPage, task.file);

    expect(response.error).toBeUndefined();
    expect(await exportedCrtConfig(pwPage, 26)).toMatchObject({
      someFutureKey: { a: 1 },
    });
  });

  test("loads a task without a config file and exports a full config", async ({
    page: pwPage,
  }) => {
    const task = changedTask(tasks.testTask, { removeFiles: ["crt.json"] });

    const response = await sendTask(pwPage, task.file);

    expect(response.error).toBeUndefined();
    // toEqual, not toMatchObject: an empty object in toMatchObject accepts any object
    expect(await exportedCrtConfig(pwPage, 27)).toEqual({
      allowedBlocks: {},
      freezeStateByBlockId: {},
      maximumExecutionTimeInMs: 30000,
      enableStageInteractions: false,
    });
  });

  test("shows every stack as editable when the config has no freeze states", async ({
    page: pwPage,
  }) => {
    const task = changedTask(tasks.testTask, {
      crt: (crt) => {
        delete (crt as Partial<typeof crt>).freezeStateByBlockId;
      },
    });

    const response = await sendTask(pwPage, task.file);

    expect(response.error).toBeUndefined();
    await expect(pwPage.getByTestId("stack-freeze-button")).toHaveText([
      "✍️",
      "✍️",
      "✍️",
    ]);
  });

  test("exports the block limit, the stage interaction and the freeze state the editor has set", async ({
    page: pwPage,
  }) => {
    await sendTask(pwPage, tasks.testTask.file);
    const editPage = await EditTaskPage.load(pwPage);
    const page = RpcPage.attach(pwPage);
    const { taskConfig } = ModesPage.attach(pwPage);

    // a new limit for movesteps
    await page.openBlockConfig("motion_movesteps");
    await editPage.blockConfigFormElements.blockLimitInput.fill("5");
    await editPage.blockConfigFormElements.submit();
    await expect(page.getBlockConfigButton("motion_movesteps")).toHaveText("5");

    // the stage interaction
    await editPage.openTaskConfig();
    await taskConfig.stageInteraction.check();
    await taskConfig.save.click();

    // the first stack becomes frozen; on a narrow screen it lies under the toolbox until it is scrolled
    const stack = pwPage.locator(`[data-id='${EDITABLE_STACK_ID}']`);
    await page.scrollBlockIntoView(stack);
    await page.toggleBlockFreezeButton(stack);
    await expect(page.getBlockFreezeButton(stack)).toHaveText("🔒");

    const crt = await exportedCrtConfig(pwPage, 28);

    expect(crt).toMatchObject({
      enableStageInteractions: true,
      allowedBlocks: { motion_movesteps: 5 },
      freezeStateByBlockId: { [EDITABLE_STACK_ID]: "frozen" },
    });
  });

  // Known bug: the block limit, the freeze state and the variable setting made on one task stay when
  // the next task is loaded in the same page without those keys, because the default config is shared
  // between loads. The tests below load a bare task, set one thing, and load a second bare task.
  // The expectations are the correct behavior, so the ones marked test.fail are expected to fail until
  // this is fixed. Each test first reads the exported config, which shows the leak at once: an
  // expectation on the page would wait its full timeout before it fails, and that leaves the rest of
  // the test too little time on a busy machine.
  const bareTask = (): ReturnType<typeof changedTask> =>
    changedTask(tasks.testTask, {
      crt: (crt) => {
        delete (crt as Partial<typeof crt>).allowedBlocks;
        delete (crt as Partial<typeof crt>).freezeStateByBlockId;
      },
    });

  test("starts the next task without the block limit set on the one before", async ({
    page: pwPage,
  }) => {
    test.fail();

    await sendTask(pwPage, bareTask().file, { id: 1 });
    const editPage = await EditTaskPage.load(pwPage);
    const page = RpcPage.attach(pwPage);

    await page.openBlockConfig("motion_movesteps");
    await editPage.blockConfigFormElements.canBeUsedCheckbox.check();
    await editPage.blockConfigFormElements.hasBlockLimitCheckbox.check();
    await editPage.blockConfigFormElements.blockLimitInput.fill("3");
    await editPage.blockConfigFormElements.submit();
    await expect(page.getBlockConfigButton("motion_movesteps")).toHaveText("3");

    await sendTask(pwPage, bareTask().file, { id: 2 });

    const crt = await exportedCrtConfig(pwPage, 29);
    expect(crt.allowedBlocks).not.toHaveProperty("motion_movesteps");
    await expect(page.getBlockConfigButton("motion_movesteps")).toHaveText("0");
  });

  test("starts the next task without the freeze state set on the one before", async ({
    page: pwPage,
  }) => {
    test.fail();

    await sendTask(pwPage, bareTask().file, { id: 1 });
    const page = RpcPage.attach(pwPage);

    // on a narrow screen the first stack lies under the toolbox until it is scrolled
    const stack = pwPage.locator(`[data-id='${EDITABLE_STACK_ID}']`);
    await page.scrollBlockIntoView(stack);
    await page.toggleBlockFreezeButton(stack);
    await expect(page.getBlockFreezeButton(stack)).toHaveText("🔒");

    await sendTask(pwPage, bareTask().file, { id: 2 });

    const crt = await exportedCrtConfig(pwPage, 30);
    // the id has a dot in it, so it is given as a path of one key
    expect(crt.freezeStateByBlockId).not.toHaveProperty([EDITABLE_STACK_ID]);
    await expect(pwPage.getByTestId("stack-freeze-button")).toHaveText([
      "✍️",
      "✍️",
      "✍️",
    ]);
  });

  test("starts the next task without the variable setting made on the one before", async ({
    page: pwPage,
  }) => {
    test.fail();

    await sendTask(pwPage, bareTask().file, { id: 1 });
    const editPage = await EditTaskPage.load(pwPage);
    const { taskConfig } = ModesPage.attach(pwPage);

    await editPage.openTaskConfig();
    // the bare task does not allow variable blocks until the box is ticked
    await expect(taskConfig.variableBlocks).not.toBeChecked();
    await taskConfig.variableBlocks.check();
    await taskConfig.save.click();

    await sendTask(pwPage, bareTask().file, { id: 2 });

    const crt = await exportedCrtConfig(pwPage, 31);
    expect(crt.allowedBlocks).not.toHaveProperty("variables");
    await editPage.openTaskConfig();
    await expect(taskConfig.variableBlocks).not.toBeChecked();
  });
});
