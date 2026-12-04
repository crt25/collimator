import { test, expect } from "playwright-test-coverage";
import {
  defineCustomMessageEvent,
  MockMessageEvent,
} from "./mock-message-event";
import { RpcPage } from "./page-objects/rpc-page";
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

const withSettings = (variables: boolean, customBlocks: boolean) =>
  changedTask(tasks.testTask, {
    crt: (crt) => {
      (crt.allowedBlocks as Record<string, unknown>).variables = variables;
      (crt.allowedBlocks as Record<string, unknown>).customBlocks =
        customBlocks;
    },
  });

test.describe("/solve toolbox categories", () => {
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

  test("shows the variables and my blocks categories when the task allows them", async ({
    page: pwPage,
  }) => {
    await sendTask(pwPage, withSettings(true, true).file);

    await expect(
      pwPage.locator(".scratchCategoryMenuItem", { hasText: "Variables" }),
    ).toHaveCount(1);
    await expect(
      pwPage.locator(".scratchCategoryMenuItem", { hasText: "My Blocks" }),
    ).toHaveCount(1);
  });

  test("shows neither category when the task allows neither", async ({
    page: pwPage,
  }) => {
    await sendTask(pwPage, withSettings(false, false).file);

    await expect(RpcPage.attach(pwPage).blocksOfCurrentTarget).toHaveCount(
      tasks.testTask.blocksOfMainTarget,
    );
    await expect(
      pwPage.locator(".scratchCategoryMenuItem", { hasText: "Variables" }),
    ).toHaveCount(0);
    await expect(
      pwPage.locator(".scratchCategoryMenuItem", { hasText: "My Blocks" }),
    ).toHaveCount(0);
  });

  test("shows only the category the task allows", async ({ page: pwPage }) => {
    await sendTask(pwPage, withSettings(true, false).file, { id: 1 });
    await expect(
      pwPage.locator(".scratchCategoryMenuItem", { hasText: "Variables" }),
    ).toHaveCount(1);
    await expect(
      pwPage.locator(".scratchCategoryMenuItem", { hasText: "My Blocks" }),
    ).toHaveCount(0);

    await sendTask(pwPage, withSettings(false, true).file, { id: 2 });
    await expect(
      pwPage.locator(".scratchCategoryMenuItem", { hasText: "Variables" }),
    ).toHaveCount(0);
    await expect(
      pwPage.locator(".scratchCategoryMenuItem", { hasText: "My Blocks" }),
    ).toHaveCount(1);
  });
});
