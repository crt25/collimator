import { test, expect } from "playwright-test-coverage";
import {
  defineCustomMessageEvent,
  MockMessageEvent,
} from "./mock-message-event";
import { AssertionTaskPage } from "./page-objects/assertion-task";
import { ScratchEditorPage } from "./page-objects/scratch-editor";
import { requestSubmission } from "./submission-helpers";

declare global {
  interface Window {
    // we store posted messages on the window object instead of actually posting so we can assert on them
    postedMessages: { message: unknown; options: unknown }[];
    MockMessageEvent: typeof MockMessageEvent;
  }
}

test.describe("/solve assertions", () => {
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

  test("reports the same submission when it is requested twice", async ({
    page: pwPage,
  }) => {
    const { page } = await AssertionTaskPage.load(pwPage);

    // solve task
    for (let i = 0; i < 5; i++) {
      await page.appendNewBlockToBottomOfStack(
        "motion_movesteps",
        page.taskBlocks.catActor.visualTopOfEditableStack,
      );
    }

    // the submission is built from the VM, which lags behind the dragged blocks for a moment:
    // running the project and waiting for its result guarantees all blocks are registered
    await page.pressGreenFlag();
    await expect(page.assertionState.passed).toHaveText("1");

    const first = await requestSubmission(pwPage, 10);
    const second = await requestSubmission(pwPage, 11);

    expect(first.passedTests).toHaveLength(1);
    expect(first.failedTests).toHaveLength(0);
    expect(second).toEqual(first);
  });

  test("reports the submission of the solved task after the project was run and stopped", async ({
    page: pwPage,
  }) => {
    const { page } = await AssertionTaskPage.load(pwPage);

    // solve task
    for (let i = 0; i < 5; i++) {
      await page.appendNewBlockToBottomOfStack(
        "motion_movesteps",
        page.taskBlocks.catActor.visualTopOfEditableStack,
      );
    }

    await page.pressGreenFlag();
    await expect(page.assertionState.passed).toHaveText("1");
    await page.pressStopButton();

    // the submission runs the project from the initial state, whatever the student did before
    const submission = await requestSubmission(pwPage, 12);

    expect(submission.passedTests).toHaveLength(1);
    expect(submission.failedTests).toHaveLength(0);
  });

  // Known bug: pressing the green flag a second time while the first run is going or its assertions are
  // being checked leaves the assertions without a result, and a submission requested right afterwards has
  // no passed and no failed tests at all. The second press has to land in a window that starts 30 to 50 ms
  // after the first one and moves with the load of the machine (a fixed 50 ms hit it in 6 to 9 of 10 runs),
  // so the second press is tried at every 10 ms from 20 to 110 ms. The expectation below is the correct
  // behavior, so the test is expected to fail until this is fixed (test.fail turns an unexpected pass into
  // a failure). Same fault as the stop pressed while the assertions are checked (SolveAssertionScenarios).
  test("reports a failing submission for the unsolved task after the green flag was pressed twice quickly", async ({
    page: pwPage,
  }) => {
    test.fail();

    await AssertionTaskPage.load(pwPage);

    const emptySubmissionsAfterDelay: number[] = [];

    for (let delayMs = 20; delayMs <= 110; delayMs += 10) {
      // the delay between the clicks runs in the browser, so it does not depend on the load of the test runner
      await pwPage
        .getByTestId("stage-controls")
        .locator("img:first-child")
        .evaluate(
          (flag: HTMLElement, delayMs: number) =>
            new Promise<void>((resolve) => {
              flag.click();
              setTimeout(() => {
                flag.click();
                resolve();
              }, delayMs);
            }),
          delayMs,
        );

      const submission = await requestSubmission(pwPage, 13 + delayMs);

      if (
        submission.passedTests.length !== 0 ||
        submission.failedTests.length !== 1
      ) {
        emptySubmissionsAfterDelay.push(delayMs);
      }
    }

    expect(emptySubmissionsAfterDelay).toEqual([]);
  });
});
