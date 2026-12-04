import { test, expect } from "playwright-test-coverage";
import {
  defineCustomMessageEvent,
  MockMessageEvent,
} from "./mock-message-event";
import { AssertionTaskPage } from "./page-objects/assertion-task";
import { EditTaskPage } from "./page-objects/edit-task";
import { ModesPage } from "./page-objects/modes-page";
import { ScratchEditorPage } from "./page-objects/scratch-editor";
import { sendRpc, sendTask } from "./rpc-helpers";
import assertionVariants from "./tasks/assertion-variants";

declare global {
  interface Window {
    // we store posted messages on the window object instead of actually posting so we can assert on them
    postedMessages: { message: unknown; options: unknown }[];
    MockMessageEvent: typeof MockMessageEvent;
  }
}

test.describe("/edit assertion scenarios", () => {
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

  test("starts from the second task when it is loaded while assertions are on", async ({
    page: pwPage,
  }) => {
    const editPage = await EditTaskPage.load(pwPage);
    const first = await AssertionTaskPage.load(pwPage);
    await editPage.enableAssertions();

    await first.page.pressGreenFlag();
    await expect(first.page.assertionState.total).toHaveText("1");

    // a second task with two assertions, in two sprites, loaded into the same page
    const response = await sendTask(pwPage, assertionVariants.twoSprites.file, {
      id: 2,
    });
    expect(response.error).toBeUndefined();

    await ModesPage.attach(pwPage).greenFlag.click();

    // the task is not solved: Sprite1 fails, Sprite2 passes, as a fresh load would show
    await expect(first.page.assertionState.passed).toHaveText("1");
    await expect(first.page.assertionState.total).toHaveText("2");
  });

  test("keeps assertions off when the task is fetched", async ({
    page: pwPage,
  }) => {
    const { page } = await AssertionTaskPage.load(pwPage);

    await expect(page.assertionState.passed).toHaveCount(0);

    const response = await sendRpc(pwPage, { id: 50, method: "getTask" });
    expect(response.error).toBeUndefined();

    // fetching the task enables the assertions for a moment and disables them again
    await expect(pwPage.getByTestId("assertion-state")).toHaveCount(0);
  });
});
