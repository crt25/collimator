import { test, expect } from "playwright-test-coverage";
import {
  defineCustomMessageEvent,
  MockMessageEvent,
} from "./mock-message-event";
import { PenPage } from "./page-objects/pen-page";
import { ScratchEditorPage } from "./page-objects/scratch-editor";
import { sendTask } from "./pen-helpers";
import tasks from "./tasks";
import { penTask } from "./tasks/pen-task";

declare global {
  interface Window {
    // we store posted messages on the window object instead of actually posting so we can assert on them
    postedMessages: { message: unknown; options: unknown }[];
    MockMessageEvent: typeof MockMessageEvent;
  }
}

test.describe("/show pen", () => {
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

    // the show page has a stage only when asked for
    await page.goto(`${baseURL!}/show?showStage`);

    await page.waitForSelector(ScratchEditorPage.zoomResetButtonSelector);

    // Hide nextjs portal elements that interfere with visual tests that are shown in development mode
    await page.addStyleTag({ content: "nextjs-portal { display: none; }" });
  });

  test("loads a pen task and draws with it", async ({ page: pwPage }) => {
    const page = PenPage.attach(pwPage);
    await sendTask(pwPage, penTask(tasks.testTask).file);
    await expect(page.blocksOfCurrentTarget).toHaveCount(4);
    const empty = await page.stagePicture();

    await page.pressGreenFlag();

    await expect.poll(() => page.stagePicture()).not.toBe(empty);
  });
});
