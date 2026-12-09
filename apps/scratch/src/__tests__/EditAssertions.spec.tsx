import { test, expect } from "playwright-test-coverage";
import {
  defineCustomMessageEvent,
  MockMessageEvent,
} from "./mock-message-event";
import { EditTaskPage } from "./page-objects/edit-task";
import { AssertionTaskPage } from "./page-objects/assertion-task";
import { ScratchEditorPage } from "./page-objects/scratch-editor";

declare global {
  interface Window {
    // we store posted messages on the window object instead of actually posting so we can assert on them
    postedMessages: { message: unknown; options: unknown }[];
    MockMessageEvent: typeof MockMessageEvent;
  }
}

test.describe("/edit assertions", () => {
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

  test("reports the result of the last run after assertions were toggled several times", async ({
    page: pwPage,
  }) => {
    const editPage = await EditTaskPage.load(pwPage);
    const { page } = await AssertionTaskPage.load(pwPage);

    // solve task
    for (let i = 0; i < 5; i++) {
      await page.appendNewBlockToBottomOfStack(
        "motion_movesteps",
        page.taskBlocks.catActor.visualTopOfEditableStack,
      );
    }

    await editPage.enableAssertions();
    await editPage.disableAssertions();
    await editPage.enableAssertions();
    await editPage.disableAssertions();
    await editPage.enableAssertions();

    await page.pressGreenFlag();

    // every toggle must leave exactly one set of listeners behind: a leftover one
    // would reset or count the run twice
    await expect(page.assertionState.passed).toHaveText("1");
    await expect(page.assertionState.total).toHaveText("1");
  });

  test("shows the previous result when assertions are enabled again before a new run", async ({
    page: pwPage,
  }) => {
    const editPage = await EditTaskPage.load(pwPage);
    const { page } = await AssertionTaskPage.load(pwPage);

    await editPage.enableAssertions();

    // task not solved, so the assertion fails
    await page.pressGreenFlag();

    await expect(page.assertionState.passed).toHaveText("0");
    await expect(page.assertionState.total).toHaveText("1");

    await editPage.disableAssertions();
    await expect(page.assertionState.total).toHaveCount(0);

    // nothing was run in between, so the last result is still the one shown
    await editPage.enableAssertions();

    await expect(page.assertionState.passed).toHaveText("0");
    await expect(page.assertionState.total).toHaveText("1");
  });
});
