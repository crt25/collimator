import { test, expect } from "playwright-test-coverage";
import {
  defineCustomMessageEvent,
  MockMessageEvent,
} from "./mock-message-event";
import { AssertionTaskPage } from "./page-objects/assertion-task";
import { AssertionVariantTaskPage } from "./page-objects/assertion-variant-task";
import { ScratchEditorPage } from "./page-objects/scratch-editor";
import { sendRpc } from "./rpc-helpers";
import assertionVariants from "./tasks/assertion-variants";
import { changedTask } from "./tasks/task-builders";
import type { Locator } from "playwright/test";

declare global {
  interface Window {
    // we store posted messages on the window object instead of actually posting so we can assert on them
    postedMessages: { message: unknown; options: unknown }[];
    MockMessageEvent: typeof MockMessageEvent;
  }
}

test.describe("/solve assertion scenarios", () => {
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

  test("counts an assertion once when the sprite has made a clone of itself", async ({
    page: pwPage,
  }) => {
    const page = await AssertionVariantTaskPage.load(
      pwPage,
      assertionVariants.clone,
    );

    // solve task: the stack makes a clone, the student's five blocks move the sprite to x 50
    for (let i = 0; i < 5; i++) {
      await page.appendNewBlockToBottomOfStack(
        "motion_movesteps",
        page.taskBlocks.catActor.visualTopOfEditableStack,
      );
    }

    await page.pressGreenFlag();

    await expect(page.assertionState.passed).toHaveText("1");
    await expect(page.assertionState.total).toHaveText("1");
  });

  test("counts an assertion that only a clone of the sprite checks", async ({
    page: pwPage,
  }) => {
    // the assertion stands below "when I start as a clone" instead of the after-run hat
    const task = changedTask(assertionVariants.clone, {
      project: (project) => {
        const blocks = project.targets[1].blocks as Record<
          string,
          { opcode: string }
        >;

        blocks["4_e9[GL:|#*oG]X]FdQm"].opcode = "control_start_as_clone";
      },
    });
    const page = await AssertionVariantTaskPage.load(pwPage, task);

    await page.pressGreenFlag();

    await expect(page.assertionState.total).toHaveText("1");
    await expect(page.assertionState.passed).toHaveText("0");
  });

  test("counts the blocks a student adds once while a clone of the sprite is alive", async ({
    page: pwPage,
  }) => {
    const page = await AssertionVariantTaskPage.load(
      pwPage,
      assertionVariants.cloneRunning,
    );
    const movesteps = page.getBlockConfigButton("motion_movesteps");

    await expect(movesteps).toHaveText("6");

    // the stack makes a clone and then loops forever, so the clone is alive from now on
    await page.pressGreenFlag();
    await page.createNewStack("motion_movesteps");

    // one block added, one block counted
    await expect(movesteps).toHaveText("5");
  });

  test("restores the costume before every run", async ({ page: pwPage }) => {
    const page = await AssertionVariantTaskPage.load(
      pwPage,
      assertionVariants.costume,
    );

    // one next-costume block leaves costume 2, and the assertion wants costume 1
    await page.pressGreenFlag();
    await expect(page.assertionState.passed).toHaveText("0");
    await expect(page.assertionState.total).toHaveText("1");

    // On the iPad the stack starts below the toolbox and one scroll does not bring it out, so a block
    // dropped on it would land on the toolbox and be removed: scroll once more before the drag.
    await page.scrollBlockIntoView(
      page.taskBlocks.catActor.visualTopOfEditableStack,
    );

    // a second one brings it back to costume 1, but only if this run starts from costume 1 again
    await page.appendNewBlockToBottomOfStack(
      "looks_nextcostume",
      page.taskBlocks.catActor.visualTopOfEditableStack,
    );
    // the block is in the stack: one of the three allowed blocks is used
    await expect(page.getBlockConfigButton("looks_nextcostume")).toHaveText(
      "2",
    );
    await page.pressGreenFlag();

    await expect(page.assertionState.passed).toHaveText("1");
  });

  test("reports the assertions of a task that has no green flag script after its time limit", async ({
    page: pwPage,
  }) => {
    await AssertionVariantTaskPage.load(pwPage, assertionVariants.noFlagScript);

    // nothing starts when the project runs: the run is stopped once the limit (one second) has passed
    const response = await sendRpc(pwPage, { id: 60, method: "getSubmission" });
    const result = response.result as {
      passedTests: unknown[];
      failedTests: unknown[];
    };

    expect(response.error).toBeUndefined();
    expect(result.passedTests).toHaveLength(0);
    expect(result.failedTests).toHaveLength(1);
  });

  // Known quirk: an after-run script that never ends does not make the submission fail with "taking too
  // long". The run is stopped, the check fires, and the submission has no assertion in it at all: the
  // student sees no failure and the platform gets no test. The "taking too long" error did not show up for
  // any task we could build, so it may be out of reach.
  test("reports no assertions when the after-run script never ends", async ({
    page: pwPage,
  }) => {
    await AssertionVariantTaskPage.load(
      pwPage,
      assertionVariants.endlessAssertion,
    );

    const response = await sendRpc(pwPage, { id: 61, method: "getSubmission" });

    expect(response.error).toBeUndefined();
    expect(response.result).toMatchObject({ passedTests: [], failedTests: [] });
  });

  test("shows the assertion state as failed until every assertion passes", async ({
    page: pwPage,
  }) => {
    const page = await AssertionVariantTaskPage.load(
      pwPage,
      assertionVariants.twoAssertions,
    );

    // solve task: x is 50 holds, x is 100 does not
    for (let i = 0; i < 5; i++) {
      await page.appendNewBlockToBottomOfStack(
        "motion_movesteps",
        page.taskBlocks.catActor.visualTopOfEditableStack,
      );
    }
    await page.pressGreenFlag();
    await expect(page.assertionState.total).toHaveText("2");

    // one of two passed: not a success
    await expect(page.assertionState.button).toHaveClass(
      /assertions-state_no-success_/,
    );
  });

  test("shows the assertion state as a success when every assertion passes", async ({
    page: pwPage,
  }) => {
    const page = await AssertionVariantTaskPage.load(
      pwPage,
      assertionVariants.twoSprites,
    );

    // Sprite2 passes without any work, Sprite1 needs the task solved
    for (let i = 0; i < 5; i++) {
      await page.appendNewBlockToBottomOfStack(
        "motion_movesteps",
        page.taskBlocks.catActor.visualTopOfEditableStack,
      );
    }
    await page.pressGreenFlag();
    await expect(page.assertionState.passed).toHaveText("2");

    await expect(page.assertionState.button).toHaveClass(
      /assertions-state_success_/,
    );
  });

  test("highlights the assertion block that failed and not the one that passed", async ({
    page: pwPage,
  }) => {
    const page = await AssertionVariantTaskPage.load(
      pwPage,
      assertionVariants.twoAssertions,
    );

    // a glowing block has another colour: the failing assertion is the second one ("x is 100")
    const pathOf = (id: string): Locator =>
      pwPage
        .locator(`.blocklyBlockCanvas g[data-id='${id}']`)
        .first()
        .locator(":scope > .blocklyBlockBackground");
    const failing = pathOf("assertB");
    const passing = pathOf("assertA");
    const normal = (await failing.getAttribute("fill"))!;

    for (let i = 0; i < 5; i++) {
      await page.appendNewBlockToBottomOfStack(
        "motion_movesteps",
        page.taskBlocks.catActor.visualTopOfEditableStack,
      );
    }
    await page.pressGreenFlag();

    // x is 50 passes and keeps its colour, x is 100 fails and glows
    await expect(failing).not.toHaveAttribute("fill", normal);
    await expect(passing).toHaveAttribute("fill", normal);
  });

  test("restores the sprite when the stop button is pressed after a run", async ({
    page: pwPage,
  }) => {
    const page = await AssertionVariantTaskPage.load(
      pwPage,
      assertionVariants.directionAndSize,
    );
    // the sprite info has five fields: name, x, y, size and direction
    const size = pwPage.locator('[class*="sprite-info"] input').nth(3);
    const direction = pwPage.locator('[class*="sprite-info"] input').nth(4);

    await expect(size).toHaveValue("100");
    await expect(direction).toHaveValue("90");

    // the run grows the sprite by 10 and turns it by 30
    await page.pressGreenFlag();
    await expect(size).toHaveValue("110");
    await expect(direction).toHaveValue("120");

    await page.pressStopButton();

    await expect(size).toHaveValue("100");
    await expect(direction).toHaveValue("90");
  });

  // the task also sets the rotation style, which no surface of the solve page shows: only the visibility is checked
  test("shows the sprite again when the stop button is pressed after a run that hid it", async ({
    page: pwPage,
  }) => {
    const page = await AssertionVariantTaskPage.load(
      pwPage,
      assertionVariants.spriteState,
    );
    const shown = pwPage.locator(
      '[class*="sprite-info"] button[title="Show sprite"]',
    );
    const hidden = pwPage.locator(
      '[class*="sprite-info"] button[title="Hide sprite"]',
    );

    await expect(shown).toHaveAttribute("aria-pressed", "true");

    // the run hides the sprite
    await page.pressGreenFlag();
    await expect(hidden).toHaveAttribute("aria-pressed", "true");

    await page.pressStopButton();

    await expect(shown).toHaveAttribute("aria-pressed", "true");
    await expect(hidden).toHaveAttribute("aria-pressed", "false");
  });

  // The assertions run in a short phase after the project stops. A stop pressed before that phase
  // (5 ms after the green flag) must leave the next run with its result.
  test("reports the result of the next run after the stop button was pressed 5 ms after the green flag", async ({
    page: pwPage,
  }) => {
    const { page } = await AssertionTaskPage.load(pwPage);

    for (let i = 0; i < 5; i++) {
      await page.appendNewBlockToBottomOfStack(
        "motion_movesteps",
        page.taskBlocks.catActor.visualTopOfEditableStack,
      );
    }

    await pwPage.evaluate(() => {
      const controls = document.querySelector(
        '[data-testid="stage-controls"]',
      )!;
      const stop = controls.querySelector<HTMLElement>('[title="Stop"]')!;

      controls.querySelector<HTMLElement>("img:first-child")!.click();
      setTimeout(() => stop.click(), 5);
    });

    // a run that was not cut short can already have given its result: wait for it to settle
    // (a run that was cut short shows nothing, so there is nothing else to wait on)
    await pwPage.waitForTimeout(1500);

    await page.pressGreenFlag();

    await expect(page.assertionState.passed).toHaveText("1");
    await expect(page.assertionState.total).toHaveText("1");
  });

  // Known bug: a stop that lands in the phase in which the assertions run (after the project stopped and
  // before the after-run scripts have run, a window of about 35 ms that starts 30 to 60 ms after the green
  // flag and moves with the load of the machine) leaves the next run without any result: the assertion state
  // shows no counts, although the task is solved. The run after that one is correct again. The window
  // cannot be seen from the page, so the stop is pressed at every 8 ms from 24 to 120 ms after the green
  // flag (the fixed delays of 40 and 80 ms hit the window only in some runs). The expectation is the
  // correct behavior, so the test is expected to fail until this is fixed.
  test("reports the result of the next run whenever the stop button is pressed in the first 120 ms after the green flag", async ({
    page: pwPage,
  }) => {
    test.fail();

    const { page } = await AssertionTaskPage.load(pwPage);

    for (let i = 0; i < 5; i++) {
      await page.appendNewBlockToBottomOfStack(
        "motion_movesteps",
        page.taskBlocks.catActor.visualTopOfEditableStack,
      );
    }

    // all blocks are registered once a run gives the result of the solved task
    await page.pressGreenFlag();
    await expect(page.assertionState.passed).toHaveText("1");

    // the delays run in the browser, so they do not depend on the load of the test runner
    const firstDelayWithoutResult = await pwPage.evaluate(async () => {
      const controls = document.querySelector(
        '[data-testid="stage-controls"]',
      )!;
      const flag = controls.querySelector<HTMLElement>("img:first-child")!;
      const stop = controls.querySelector<HTMLElement>('[title="Stop"]')!;
      const sleep = (ms: number): Promise<void> =>
        new Promise((resolve) => setTimeout(resolve, ms));

      for (let delayMs = 24; delayMs <= 120; delayMs += 8) {
        flag.click();
        setTimeout(() => stop.click(), delayMs);
        // the stopped run shows its result, an old one or nothing: there is nothing to wait on
        await sleep(500);

        // the next run: an earlier result can still be shown while it runs, so its end cannot be
        // seen either. A run takes about 100 ms.
        flag.click();
        await sleep(800);

        const state = document.querySelector('[data-testid="assertion-state"]');

        if (state?.textContent !== "1 / 1") {
          return delayMs;
        }
      }

      return null;
    });

    expect(firstDelayWithoutResult).toBeNull();
  });

  test("counts the assertion of a clone that is clicked after its sprite, in a run of its own", async ({
    page: pwPage,
  }) => {
    // The assertion stands below "when this sprite clicked" and holds for every x below 200. The clone
    // goes to x 120 and fails an assertion of its own there, which shows that it has arrived.
    const task = changedTask(assertionVariants.clone, {
      crt: (crt) => {
        crt.enableStageInteractions = true;
      },
      project: (project) => {
        const blocks = project.targets[1].blocks as Record<
          string,
          Record<string, unknown>
        >;

        blocks["4_e9[GL:|#*oG]X]FdQm"].opcode = "event_whenthisspriteclicked";
        Object.assign(blocks["f();?%T;l:K-w%Qo!`Dg"], {
          opcode: "operator_lt",
          inputs: {
            OPERAND1: [3, "KMNp~3loiK%UvhdlsKNE", [10, "0"]],
            OPERAND2: [1, [10, "200"]],
          },
        });
        blocks.startAsClone = {
          opcode: "control_start_as_clone",
          next: "cloneGoes",
          parent: null,
          inputs: {},
          fields: {},
          shadow: false,
          topLevel: true,
          x: 572,
          y: 384,
        };
        blocks.cloneGoes = {
          opcode: "motion_setx",
          next: "cloneArrived",
          parent: "startAsClone",
          inputs: { X: [1, [4, "120"]] },
          fields: {},
          shadow: false,
          topLevel: false,
        };
        blocks.cloneArrived = {
          opcode: "assertions_noop_assert",
          next: null,
          parent: "cloneGoes",
          inputs: {},
          fields: {},
          shadow: false,
          topLevel: false,
        };
      },
    });
    const page = await AssertionVariantTaskPage.load(pwPage, task);
    const clickStageAt = async (x: number): Promise<void> => {
      const stage = (await pwPage.locator("canvas").first().boundingBox())!;

      await pwPage.mouse.click(
        stage.x + stage.width * (0.5 + x / 480),
        stage.y + stage.height / 2,
      );
    };

    await page.pressGreenFlag();
    await expect(page.assertionState.total).toHaveText("1");

    // the sprite checks the assertion in one run, the clone in the next
    await clickStageAt(0);
    await expect(page.assertionState.total).toHaveText("2");
    await clickStageAt(120);

    await expect(page.assertionState.total).toHaveText("3");
    await expect(page.assertionState.passed).toHaveText("2");
  });
});
