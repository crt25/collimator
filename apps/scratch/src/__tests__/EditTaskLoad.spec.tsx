import { test, expect } from "playwright-test-coverage";
import {
  defineCustomMessageEvent,
  MockMessageEvent,
} from "./mock-message-event";
import { TestTaskPage } from "./page-objects/test-task";
import { ScratchEditorPage } from "./page-objects/scratch-editor";
import { sendRpc, sendTask } from "./rpc-helpers";
import tasks from "./tasks";
import { changedTask } from "./tasks/task-builders";

declare global {
  interface Window {
    // we store posted messages on the window object instead of actually posting so we can assert on them
    postedMessages: { message: unknown; options: unknown }[];
    MockMessageEvent: typeof MockMessageEvent;
  }
}

const EDITABLE_STACK_ID = "DMA4vbfmH7Ag=.YTb639";

// The test task has three stacks in Sprite1: an editable one (✍️), a frozen one (🔒) and an
// appendable one (+). movesteps is limited to 7.
test.describe("/edit task loading and saving", () => {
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

  test("shows an empty freeze button for a freeze state it does not know and ignores a block that is not there", async ({
    page: pwPage,
  }) => {
    const task = changedTask(tasks.testTask, {
      crt: (crt) => {
        crt.freezeStateByBlockId[EDITABLE_STACK_ID] = "foo" as never;
        crt.freezeStateByBlockId["a-block-that-does-not-exist"] =
          "frozen" as never;
      },
    });

    const response = await sendTask(pwPage, task.file);

    expect(response.error).toBeUndefined();

    // every stack still has its freeze button
    const buttons = pwPage.getByTestId("stack-freeze-button");
    await expect(buttons).toHaveCount(3);

    // a stack with a state the app does not know shows an empty button instead of a symbol
    // (a known quirk to confirm), the other two keep theirs
    await expect(buttons).toHaveText(["", "🔒", "+"]);
  });

  test("leaves the editor as it was when the task is fetched", async ({
    page: pwPage,
  }) => {
    const { page, task } = await TestTaskPage.load(pwPage);

    const buttons = pwPage.getByTestId("stack-freeze-button");
    await expect(buttons).toHaveText(["✍️", "🔒", "+"]);
    await expect(page.getBlockConfigButton("motion_movesteps")).toHaveText("7");

    const response = await sendRpc(pwPage, { id: 5, method: "getTask" });

    expect(response.error).toBeUndefined();
    await expect(page.blocksOfCurrentTarget).toHaveCount(
      task.blocksOfMainTarget,
    );
    await expect(buttons).toHaveText(["✍️", "🔒", "+"]);
    await expect(page.getBlockConfigButton("motion_movesteps")).toHaveText("7");
  });
});
