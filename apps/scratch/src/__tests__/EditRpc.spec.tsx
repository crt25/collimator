import { test, expect } from "playwright-test-coverage";
import {
  defineCustomMessageEvent,
  MockMessageEvent,
} from "./mock-message-event";
import { getPostedMessageMethods } from "./helpers";
import { RpcPage } from "./page-objects/rpc-page";
import { ScratchEditorPage } from "./page-objects/scratch-editor";
import { sendRpc, sendTask } from "./rpc-helpers";
import tasks from "./tasks";

declare global {
  interface Window {
    // we store posted messages on the window object instead of actually posting so we can assert on them
    postedMessages: { message: unknown; options: unknown }[];
    MockMessageEvent: typeof MockMessageEvent;
  }
}

test.describe("/edit platform messages", () => {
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

  test("changes the language without reporting a task-started activity", async ({
    page: pwPage,
  }) => {
    await sendTask(pwPage, tasks.testTask.file);

    const response = await sendRpc(pwPage, {
      id: 50,
      method: "setLocale",
      params: "fr",
    });

    expect(response.error).toBeUndefined();
    await expect(RpcPage.attach(pwPage).stage).toContainText("Scène");
    expect(await getPostedMessageMethods(pwPage)).toEqual([
      "loadTask",
      "setLocale",
    ]);
  });

  test("loads a task sent as an import and answers with the import method", async ({
    page: pwPage,
  }) => {
    const response = await sendTask(pwPage, tasks.testTask.file, {
      method: "importTask",
      id: 3,
    });

    expect(response).toMatchObject({ id: 3, method: "importTask" });
    expect(response.error).toBeUndefined();

    const page = RpcPage.attach(pwPage);
    await expect(page.blocksOfCurrentTarget).toHaveCount(
      tasks.testTask.blocksOfMainTarget,
    );
    expect(await getPostedMessageMethods(pwPage)).toEqual(["importTask"]);
  });
});
