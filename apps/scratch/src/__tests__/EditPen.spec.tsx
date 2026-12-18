import { test, expect } from "playwright-test-coverage";
import {
  defineCustomMessageEvent,
  MockMessageEvent,
} from "./mock-message-event";
import { PenPage } from "./page-objects/pen-page";
import { ScratchEditorPage } from "./page-objects/scratch-editor";
import { exportedCrtConfig, exportedZip, sendTask } from "./pen-helpers";
import tasks from "./tasks";
import { penTask } from "./tasks/pen-task";
import { changedTask, Project } from "./pen-helpers";

declare global {
  interface Window {
    // we store posted messages on the window object instead of actually posting so we can assert on them
    postedMessages: { message: unknown; options: unknown }[];
    MockMessageEvent: typeof MockMessageEvent;
  }
}

test.describe("/edit pen", () => {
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

  test("offers the pen extension in the library", async ({ page: pwPage }) => {
    const page = PenPage.attach(pwPage);

    await page.addExtensionButton.click();

    await expect(page.penTile).toHaveCount(1);
    await expect(page.penTile).toContainText("Pen");
  });

  test("adds the pen category with its blocks when pen is chosen", async ({
    page: pwPage,
  }) => {
    const page = PenPage.attach(pwPage);
    await sendTask(pwPage, tasks.testTask.file);
    await expect(page.penCategory).toHaveCount(0);

    await page.addPen();

    await expect(page.penCategory).toHaveCount(1);
    await expect(page.getBlockInToolbox("pen_clear")).toHaveCount(1);
    await expect(page.getBlockInToolbox("pen_penDown")).toHaveCount(1);
  });

  test("goes back to the pen category when pen is chosen again", async ({
    page: pwPage,
  }) => {
    const page = PenPage.attach(pwPage);
    await sendTask(pwPage, tasks.testTask.file);
    await page.addPen();
    await expect(page.getBlockInToolbox("pen_clear")).toBeInViewport();
    await page.getCategory("Motion").click();
    await expect(page.getBlockInToolbox("pen_clear")).not.toBeInViewport();

    await page.addPen();

    await expect(page.getBlockInToolbox("pen_clear")).toBeInViewport();
    await expect(page.penCategory).toHaveCount(1);
    await expect(page.getBlockInToolbox("pen_clear")).toHaveCount(1);
  });

  test("draws with a pen script and erases the drawing", async ({
    page: pwPage,
  }) => {
    const page = PenPage.attach(pwPage);
    // a second script erases everything when the space key is pressed
    const task = changedTask(penTask(tasks.testTask), {
      project: (project) => {
        Object.assign(project.targets.find((t) => !t.isStage)!.blocks!, {
          keyHat: {
            opcode: "event_whenkeypressed",
            parent: null,
            next: "clear",
            inputs: {},
            fields: { KEY_OPTION: ["space", null] },
            shadow: false,
            topLevel: true,
            x: 100,
            y: 400,
          },
          clear: {
            opcode: "pen_clear",
            parent: "keyHat",
            next: null,
            inputs: {},
            fields: {},
            shadow: false,
            topLevel: false,
          },
        });
      },
    });
    await sendTask(pwPage, task.file);
    await expect(page.blocksOfCurrentTarget).toHaveCount(6);
    const empty = await page.stagePicture();

    await page.pressGreenFlag();
    await expect.poll(() => page.stagePicture()).not.toBe(empty);

    await pwPage.keyboard.press("Space");

    await expect.poll(() => page.stagePicture()).toBe(empty);
  });

  test("loads a task that uses pen together with the extension", async ({
    page: pwPage,
  }) => {
    const page = PenPage.attach(pwPage);

    await sendTask(pwPage, penTask(tasks.testTask).file);

    await expect(page.penCategory).toHaveCount(1);
    await expect(page.blocksOfCurrentTarget).toHaveCount(4);
  });

  test("keeps the pen extension and blocks in the exported task", async ({
    page: pwPage,
  }) => {
    await sendTask(pwPage, penTask(tasks.testTask).file);
    await expect(PenPage.attach(pwPage).penCategory).toHaveCount(1);

    const zip = await exportedZip(pwPage, 20);
    const project = JSON.parse(
      await zip.file("project.json")!.async("string"),
    ) as Omit<Project, "targets"> & {
      targets: { blocks: Record<string, { opcode: string }> }[];
    };

    expect(project.extensions).toContain("pen");
    expect(
      project.targets.flatMap((t) =>
        Object.values(t.blocks).map((b) => b.opcode),
      ),
    ).toEqual(expect.arrayContaining(["pen_penDown", "pen_setPenSizeTo"]));
  });

  test("loads a task that lists a built-in extension which is not offered", async ({
    page: pwPage,
  }) => {
    const page = PenPage.attach(pwPage);

    await sendTask(pwPage, penTask(tasks.testTask, {}, ["pen", "music"]).file);

    await expect(page.penCategory).toHaveCount(1);
    await expect(page.blocksOfCurrentTarget).toHaveCount(4);
    await expect(page.getCategory("Music")).toHaveCount(0);
  });

  test("allows a pen block for students through its block config", async ({
    page: pwPage,
  }) => {
    const page = PenPage.attach(pwPage);
    await sendTask(pwPage, tasks.testTask.file);
    await page.addPen();
    await expect(page.penCategory).toHaveCount(1);

    // choosing the category scrolls the flyout to the pen blocks
    await page.penCategory.click();
    await expect(page.getBlockConfigButton("pen_penDown")).toBeInViewport();
    await page.openBlockConfig("pen_penDown");
    await pwPage
      .locator(
        "[data-testid='block-config-form'] [data-testid='can-be-used-checkbox']",
      )
      .check();
    await pwPage.getByTestId("block-config-form-submit-button").click();

    const crt = await exportedCrtConfig(pwPage, 21);
    expect(crt.allowedBlocks).toHaveProperty("pen_penDown", -1);
  });

  test("allows all pen blocks when all standard blocks are allowed", async ({
    page: pwPage,
  }) => {
    const page = PenPage.attach(pwPage);
    await sendTask(pwPage, tasks.testTask.file);
    await page.addPen();
    await expect(page.penCategory).toHaveCount(1);

    await page.openTaskConfig();
    await pwPage.getByTestId("allow-all-standard-blocks-button").click();
    await pwPage.getByTestId("task-config-form-submit-button").click();

    const crt = await exportedCrtConfig(pwPage, 22);
    expect(crt.allowedBlocks).toHaveProperty("motion_movesteps", -1);
    expect(crt.allowedBlocks).toHaveProperty("pen_penDown", -1);
    expect(crt.allowedBlocks).toHaveProperty("pen_setPenSizeTo", -1);
  });

  test("disallows all pen blocks when all blocks are disallowed", async ({
    page: pwPage,
  }) => {
    const page = PenPage.attach(pwPage);
    await sendTask(pwPage, tasks.testTask.file);
    await page.addPen();
    await expect(page.penCategory).toHaveCount(1);

    await page.openTaskConfig();
    await pwPage.getByTestId("allow-all-standard-blocks-button").click();
    await pwPage.getByTestId("allow-no-blocks-button").click();
    await pwPage.getByTestId("task-config-form-submit-button").click();

    const crt = await exportedCrtConfig(pwPage, 23);
    // a block that is missing or set to 0 cannot be used
    const allowedBlocks = crt.allowedBlocks as Record<string, number>;
    expect(allowedBlocks.pen_penDown ?? 0).toBe(0);
    expect(allowedBlocks.motion_movesteps ?? 0).toBe(0);
  });
});
