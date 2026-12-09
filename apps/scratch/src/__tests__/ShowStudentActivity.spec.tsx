import { test, expect } from "playwright-test-coverage";
import {
  defineCustomMessageEvent,
  MockMessageEvent,
} from "./mock-message-event";
import { ActivityPage } from "./page-objects/activity-page";
import { ScratchEditorPage } from "./page-objects/scratch-editor";
import { postedActivities } from "./activity-helpers";
import { sendRpc, sendTask } from "./rpc-helpers";
import tasks from "./tasks";

declare global {
  interface Window {
    // we store posted messages on the window object instead of actually posting so we can assert on them
    postedMessages: { message: unknown; options: unknown }[];
    MockMessageEvent: typeof MockMessageEvent;
  }
}

// A person who looks at a task or a solution is not solving it. The task is loaded first, because without
// one the app has no address to send to and could not report anything whatever the code does.
test.describe("/show student activity", () => {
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

    await page.goto(`${baseURL!}/show?showStage`);

    await page.waitForSelector(ScratchEditorPage.zoomResetButtonSelector);

    // Hide nextjs portal elements that interfere with visual tests that are shown in development mode
    await page.addStyleTag({ content: "nextjs-portal { display: none; }" });
  });

  test("does not report the green flag and stop of a viewer", async ({
    page: pwPage,
  }) => {
    await sendTask(pwPage, tasks.testTask.file);

    const page = ActivityPage.attach(pwPage);
    await page.resetZoom();

    await page.pressGreenFlag();
    await page.pressStopButton();

    // the response comes after anything the two presses would have posted
    const response = await sendRpc(pwPage, { id: 70, method: "getHeight" });

    expect(response.error).toBeUndefined();
    expect(await postedActivities(pwPage)).toEqual([]);
  });
});
