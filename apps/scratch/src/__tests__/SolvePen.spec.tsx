import { test, expect } from "playwright-test-coverage";
import {
  defineCustomMessageEvent,
  MockMessageEvent,
} from "./mock-message-event";
import { PenPage } from "./page-objects/pen-page";
import { ScratchEditorPage } from "./page-objects/scratch-editor";
import { sendRpc, sendTask, submittedProject } from "./pen-helpers";
import tasks from "./tasks";
import { penTask } from "./tasks/pen-task";

declare global {
  interface Window {
    // we store posted messages on the window object instead of actually posting so we can assert on them
    postedMessages: { message: unknown; options: unknown }[];
    MockMessageEvent: typeof MockMessageEvent;
  }
}

test.describe("/solve pen", () => {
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

  test("does not show the pen category when no pen block is allowed", async ({
    page: pwPage,
  }) => {
    const page = PenPage.attach(pwPage);

    await sendTask(
      pwPage,
      penTask(tasks.testTask, { motion_movesteps: -1 }).file,
    );

    await expect(page.blocksOfCurrentTarget).toHaveCount(4);
    await expect(page.getBlockInToolbox("motion_movesteps")).toHaveCount(1);
    await expect(page.penCategory).toHaveCount(0);
  });

  test("offers only the allowed pen blocks", async ({ page: pwPage }) => {
    const page = PenPage.attach(pwPage);

    await sendTask(pwPage, penTask(tasks.testTask, { pen_penUp: -1 }).file);

    await expect(page.penCategory).toHaveCount(1);
    await expect(page.penFlyoutBlocks).toHaveCount(1);
    await expect(page.getBlockInToolbox("pen_penUp")).toHaveCount(1);
  });

  test("applies the limit of a pen block", async ({ page: pwPage }) => {
    const page = PenPage.attach(pwPage);
    await sendTask(pwPage, penTask(tasks.testTask, { pen_penUp: 1 }).file);
    const counter = page.getBlockConfigButton("pen_penUp");
    await expect(counter).toHaveText("1");

    await page.createNewStack("pen_penUp");

    await expect(counter).toHaveText("0");
    await expect(page.getBlockInToolbox("pen_penUp")).toHaveClass(
      /non-interactive/,
    );
  });

  test("erases the drawing when the stop button resets the sprites", async ({
    page: pwPage,
  }) => {
    const page = PenPage.attach(pwPage);
    await sendTask(pwPage, penTask(tasks.testTask).file);
    await expect(page.blocksOfCurrentTarget).toHaveCount(4);
    const empty = await page.stagePicture();

    await page.pressGreenFlag();
    await expect.poll(() => page.stagePicture()).not.toBe(empty);

    // the reset moves the sprite back: with the pen still down, that would draw a line
    await page.pressStopButton();

    await expect.poll(() => page.stagePicture()).toBe(empty);
  });

  test("submits the pen blocks of the solution", async ({ page: pwPage }) => {
    const page = PenPage.attach(pwPage);
    await sendTask(pwPage, penTask(tasks.testTask).file);
    await expect(page.blocksOfCurrentTarget).toHaveCount(4);

    await sendRpc(pwPage, { id: 30, method: "getSubmission" });
    const project = await submittedProject(pwPage, 30);

    expect(
      project.targets.flatMap((t) =>
        Object.values(t.blocks).map((b) => b.opcode),
      ),
    ).toEqual(expect.arrayContaining(["pen_penDown", "pen_setPenSizeTo"]));
  });
});
