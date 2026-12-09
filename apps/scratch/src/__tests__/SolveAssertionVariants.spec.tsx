import { test, expect } from "playwright-test-coverage";
import {
  defineCustomMessageEvent,
  MockMessageEvent,
} from "./mock-message-event";
import { AssertionVariantTaskPage } from "./page-objects/assertion-variant-task";
import { ScratchEditorPage } from "./page-objects/scratch-editor";
import {
  requestSubmission,
  requestSubmissionMessage,
} from "./submission-helpers";
import assertionVariants from "./tasks/assertion-variants";

declare global {
  interface Window {
    // we store posted messages on the window object instead of actually posting so we can assert on them
    postedMessages: { message: unknown; options: unknown }[];
    MockMessageEvent: typeof MockMessageEvent;
  }
}

test.describe("/solve assertion variants", () => {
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

  test("counts a passed and a failed assertion of one sprite separately", async ({
    page: pwPage,
  }) => {
    const page = await AssertionVariantTaskPage.load(
      pwPage,
      assertionVariants.twoAssertions,
    );

    // solve task: x is 50 now holds, x is 100 does not
    for (let i = 0; i < 5; i++) {
      await page.appendNewBlockToBottomOfStack(
        "motion_movesteps",
        page.taskBlocks.catActor.visualTopOfEditableStack,
      );
    }

    await page.pressGreenFlag();

    await expect(page.assertionState.passed).toHaveText("1");
    await expect(page.assertionState.total).toHaveText("2");
  });

  test("lists each assertion with its name and status in the assertions modal", async ({
    page: pwPage,
  }) => {
    const page = await AssertionVariantTaskPage.load(
      pwPage,
      assertionVariants.twoAssertions,
    );

    for (let i = 0; i < 5; i++) {
      await page.appendNewBlockToBottomOfStack(
        "motion_movesteps",
        page.taskBlocks.catActor.visualTopOfEditableStack,
      );
    }

    await page.pressGreenFlag();
    await expect(page.assertionState.total).toHaveText("2");

    await page.assertionState.button.click();

    await expect(page.assertionsModal.heading).toBeVisible();
    await expect(page.assertionsModal.rowOf("x is 50")).toContainText("Pass");
    await expect(page.assertionsModal.rowOf("x is 100")).toContainText("Fail");
  });

  test("reports the assertions of the solved task by name in the submission", async ({
    page: pwPage,
  }) => {
    const page = await AssertionVariantTaskPage.load(
      pwPage,
      assertionVariants.twoAssertions,
    );

    for (let i = 0; i < 5; i++) {
      await page.appendNewBlockToBottomOfStack(
        "motion_movesteps",
        page.taskBlocks.catActor.visualTopOfEditableStack,
      );
    }

    // the submission is built from the VM, which lags behind the dragged blocks for a moment:
    // running the project and waiting for its result guarantees all blocks are registered
    await page.pressGreenFlag();
    await expect(page.assertionState.total).toHaveText("2");

    const submission = await requestSubmission(pwPage, 30);

    expect(submission.passedTests.map((test) => test.name)).toEqual([
      "x is 50",
    ]);
    expect(submission.failedTests.map((test) => test.name)).toEqual([
      "x is 100",
    ]);
  });

  test("reports no tests in the submission when the task has no after-run assertions", async ({
    page: pwPage,
  }) => {
    await AssertionVariantTaskPage.load(
      pwPage,
      assertionVariants.noAfterRunHat,
    );

    const submission = await requestSubmission(pwPage, 31);

    expect(submission.passedTests).toHaveLength(0);
    expect(submission.failedTests).toHaveLength(0);
  });

  test("adds up the assertions of several sprites", async ({
    page: pwPage,
  }) => {
    const page = await AssertionVariantTaskPage.load(
      pwPage,
      assertionVariants.twoSprites,
    );

    // task not solved: Sprite1 fails, Sprite2 passes because it never moves
    await page.pressGreenFlag();

    await expect(page.assertionState.passed).toHaveText("1");
    await expect(page.assertionState.total).toHaveText("2");
  });

  test("reports the sprite of each assertion in the submission", async ({
    page: pwPage,
  }) => {
    await AssertionVariantTaskPage.load(pwPage, assertionVariants.twoSprites);

    const submission = await requestSubmission(pwPage, 32);

    expect(submission.passedTests.map((test) => test.contextName)).toEqual([
      "Sprite2",
    ]);
    expect(submission.failedTests.map((test) => test.contextName)).toEqual([
      "Sprite1",
    ]);
  });

  test("restores direction and size before every run", async ({
    page: pwPage,
  }) => {
    const page = await AssertionVariantTaskPage.load(
      pwPage,
      assertionVariants.directionAndSize,
    );

    await page.pressGreenFlag();

    await expect(page.assertionState.passed).toHaveText("2");
    await expect(page.assertionState.total).toHaveText("2");

    // a second run turns and grows the sprite again. Without the reset it would be at 150 degrees
    // and size 120, and both assertions would fail. The result looks the same while the run is
    // still going, so we have to wait for it to finish (like the other specs do).
    await page.pressGreenFlag();
    await pwPage.waitForTimeout(1000);

    await expect(page.assertionState.passed).toHaveText("2");
    await expect(page.assertionState.total).toHaveText("2");
  });

  test("reports the assertions as they stand when the task runs longer than its time limit", async ({
    page: pwPage,
  }) => {
    await AssertionVariantTaskPage.load(pwPage, assertionVariants.endless);

    // the task never ends on its own: after its limit (one second) the run is stopped and the
    // assertions are still checked, so the submission is a normal one, not an error
    const message = await requestSubmissionMessage(pwPage, 33);

    expect(message.error).toBeUndefined();
    expect(message.result?.passedTests).toHaveLength(0);
    expect(message.result?.failedTests).toHaveLength(1);
  });
});
