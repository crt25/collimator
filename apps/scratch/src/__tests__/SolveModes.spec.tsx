import { test, expect } from "playwright-test-coverage";
import {
  defineCustomMessageEvent,
  MockMessageEvent,
} from "./mock-message-event";
import { ModesPage } from "./page-objects/modes-page";
import { ScratchEditorPage } from "./page-objects/scratch-editor";
import { sendTask } from "./rpc-helpers";
import tasks from "./tasks";
import { changedTask } from "./tasks/task-builders";

declare global {
  interface Window {
    // we store posted messages on the window object instead of actually posting so we can assert on them
    postedMessages: { message: unknown; options: unknown }[];
    MockMessageEvent: typeof MockMessageEvent;
  }
}

test.describe("/solve controls", () => {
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

  test("shows students no button to add an extension and only the code tab", async ({
    page: pwPage,
  }) => {
    await sendTask(pwPage, tasks.testTask.file);
    const page = ModesPage.attach(pwPage);

    await expect(page.addExtensionButton).toHaveCount(0);
    await expect(page.tabs).toHaveText(["Code"]);
  });

  test("locks the stage for students when the task does not allow interaction", async ({
    page: pwPage,
  }) => {
    await sendTask(pwPage, tasks.testTask.file);
    const page = ModesPage.attach(pwPage);

    await expect(page.stageCanvasWrapper).toHaveCSS("pointer-events", "none");
  });

  test("lets students use the stage when the task allows interaction", async ({
    page: pwPage,
  }) => {
    const task = changedTask(tasks.testTask, {
      crt: (crt) => {
        crt.enableStageInteractions = true;
      },
    });

    await sendTask(pwPage, task.file);
    const page = ModesPage.attach(pwPage);

    await expect(page.stageCanvasWrapper).not.toHaveCSS(
      "pointer-events",
      "none",
    );
  });
});
