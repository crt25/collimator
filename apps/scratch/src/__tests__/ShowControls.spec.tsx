import { test, expect } from "playwright-test-coverage";
import {
  defineCustomMessageEvent,
  MockMessageEvent,
} from "./mock-message-event";
import { ModesPage } from "./page-objects/modes-page";
import { ScratchEditorPage } from "./page-objects/scratch-editor";
import { sendTask } from "./rpc-helpers";
import tasks from "./tasks";

declare global {
  interface Window {
    // we store posted messages on the window object instead of actually posting so we can assert on them
    postedMessages: { message: unknown; options: unknown }[];
    MockMessageEvent: typeof MockMessageEvent;
  }
}

test.describe("/show controls", () => {
  test.beforeEach(async ({ page }) => {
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
  });

  test("shows the stage and its controls only when the page is asked for them", async ({
    page: pwPage,
    baseURL,
  }) => {
    await pwPage.goto(`${baseURL!}/show?showStage`);
    await pwPage.waitForSelector(ScratchEditorPage.zoomResetButtonSelector);
    await sendTask(pwPage, tasks.testTask.file);

    const page = ModesPage.attach(pwPage);
    await expect(page.stage).toHaveCount(1);
    await expect(page.greenFlag).toHaveCount(1);

    await pwPage.goto(`${baseURL!}/show`);
    await pwPage.waitForSelector(ScratchEditorPage.zoomResetButtonSelector);
    await sendTask(pwPage, tasks.testTask.file);

    await expect(page.stage).toHaveCount(0);
    await expect(page.greenFlag).toHaveCount(0);
  });

  test("shows no tab and no button to add an extension", async ({
    page: pwPage,
    baseURL,
  }) => {
    await pwPage.goto(`${baseURL!}/show?showStage`);
    await pwPage.waitForSelector(ScratchEditorPage.zoomResetButtonSelector);
    await sendTask(pwPage, tasks.testTask.file);

    const page = ModesPage.attach(pwPage);
    await expect(page.addExtensionButton).toHaveCount(0);
    await expect(page.tabs).toHaveCount(0);
  });
});
