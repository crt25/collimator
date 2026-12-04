import { test, expect } from "playwright-test-coverage";
import {
  defineCustomMessageEvent,
  MockMessageEvent,
} from "./mock-message-event";
import { ActivityPage } from "./page-objects/activity-page";
import { ScratchEditorPage } from "./page-objects/scratch-editor";
import {
  activitiesAfter,
  activitiesUntilStop,
  blockIdsWithOpcode,
  collectActivityErrors,
  postedActivities,
  waitForActivity,
} from "./activity-helpers";
import { getPostedMessageMethods } from "./helpers";
import { sendRpc, waitForPostedCount } from "./rpc-helpers";

declare global {
  interface Window {
    // we store posted messages on the window object instead of actually posting so we can assert on them
    postedMessages: { message: unknown; options: unknown }[];
    MockMessageEvent: typeof MockMessageEvent;
  }
}

// What a student does on the stage and what the app leaves out of the activity log: the green flag and
// stop, changes the student does not make (loads, sprite switches, undo, clicks, comments), the format
// of the requests and what happens when one cannot be sent. The block gestures are in SolveBlockActivity.
test.describe("/solve stage activity", () => {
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

  test("reports the green flag with an empty payload and the project", async ({
    page: pwPage,
  }) => {
    const { page } = await ActivityPage.load(pwPage);

    await page.pressGreenFlag();

    const activities = await activitiesAfter(pwPage, "greenFlag");

    expect(activities).toHaveLength(1);
    expect(activities[0].action).toBe("greenFlag");
    expect(activities[0].data).toEqual({});
    expect(activities[0].solutionType).toBe("application/json");
    expect(activities[0].solution.targets.map((target) => target.name)).toEqual(
      ["Stage", "Sprite1", "Sprite2"],
    );
  });

  test("reports every press of the green flag", async ({ page: pwPage }) => {
    const { page } = await ActivityPage.load(pwPage);

    await page.pressGreenFlag();
    await waitForActivity(pwPage, "greenFlag");
    await page.pressGreenFlag();

    const activities = await activitiesAfter(pwPage, "greenFlag", 2);

    expect(activities.map((activity) => activity.action)).toEqual([
      "greenFlag",
      "greenFlag",
    ]);
    expect(activities[0].id).not.toBe(activities[1].id);
  });

  test("reports the stop button with an empty payload and the project", async ({
    page: pwPage,
  }) => {
    const { page } = await ActivityPage.load(pwPage);

    await page.pressGreenFlag();
    await waitForActivity(pwPage, "greenFlag");
    await page.pressStopButton();

    const activities = await activitiesAfter(pwPage, "stopAll");

    expect(activities.map((activity) => activity.action)).toEqual([
      "greenFlag",
      "stopAll",
    ]);
    expect(activities[1].data).toEqual({});
    expect(activities[1].solutionType).toBe("application/json");
    expect(activities[1].solution.targets.map((target) => target.name)).toEqual(
      ["Stage", "Sprite1", "Sprite2"],
    );
  });

  test("reports the stop button when nothing runs", async ({
    page: pwPage,
  }) => {
    const { page } = await ActivityPage.load(pwPage);

    const activities = await activitiesUntilStop(pwPage, page);

    expect(activities.map((activity) => activity.action)).toEqual(["stopAll"]);
  });

  test("does not report a shift-click on the green flag", async ({
    page: pwPage,
  }) => {
    const { page } = await ActivityPage.load(pwPage);

    // the turbo mode is switched on: the label of the stage shows it
    await page.shiftClickGreenFlag();
    await expect(page.turboModeLabel).toBeVisible();

    const activities = await activitiesUntilStop(pwPage, page);

    expect(activities.map((activity) => activity.action)).toEqual(["stopAll"]);
    expect(await getPostedMessageMethods(pwPage)).not.toContain(
      "postSolutionRun",
    );
  });

  test("sends the project of the student with the green flag", async ({
    page: pwPage,
  }) => {
    const { page, task, taskBlocks } = await ActivityPage.load(pwPage);

    await page.pressGreenFlag();

    const [first] = await activitiesAfter(pwPage, "greenFlag");
    const movesBefore = blockIdsWithOpcode(
      first.solution,
      1,
      "motion_movesteps",
    ).length;

    await page.appendNewBlockToBottomOfStack(
      "motion_movesteps",
      taskBlocks.visualTopOfEditableStack,
    );
    await expect(page.blocksOfCurrentTarget).toHaveCount(
      task.blocksOfMainTarget + 1,
    );
    await page.pressGreenFlag();

    const activities = await activitiesAfter(pwPage, "greenFlag", 2);
    const second = activities.filter(
      (activity) => activity.action === "greenFlag",
    )[1];

    expect(
      blockIdsWithOpcode(second.solution, 1, "motion_movesteps"),
    ).toHaveLength(movesBefore + 1);
  });

  test("reports no activity when a task is loaded", async ({
    page: pwPage,
  }) => {
    await ActivityPage.load(pwPage);

    // the start of the task is reported to the platform, as an activity of another kind
    await waitForPostedCount(pwPage, "postTaskStarted", 1);

    expect(await postedActivities(pwPage)).toEqual([]);
  });

  test("reports a block once when the student switches sprites back and forth", async ({
    page: pwPage,
  }) => {
    // The page needs 10 to 25 s to load when the other tests of the run keep every worker busy, and this
    // test then needs about as long again for its steps: the default 30 s timed out in 1 of 10 runs of
    // the filter run, with the app answering correctly (20/20 alone). More time, not a longer wait.
    test.slow();

    const { page } = await ActivityPage.load(pwPage);

    await page.selectSprite("Sprite2");
    await expect(page.blocksOfCurrentTarget).toHaveCount(0);
    await page.selectSprite("Sprite1");
    await expect(page.blocksOfCurrentTarget).not.toHaveCount(0);

    await page.createNewStack("motion_movesteps");

    // the listener of the workspace was set again twice and still reports once
    const activities = await activitiesUntilStop(pwPage, page);

    expect(activities.map((activity) => activity.action)).toEqual([
      "create",
      "stopAll",
    ]);
  });

  test("sends the project of the sprite on which the block is created", async ({
    page: pwPage,
  }) => {
    // The page needs 10 to 25 s to load when the other tests of the run keep every worker busy, and this
    // test then needs about as long again for its steps: the default 30 s timed out in 1 of 10 runs of
    // the filter run, with the app answering correctly (20/20 alone). More time, not a longer wait.
    test.slow();

    const { page } = await ActivityPage.load(pwPage);

    await page.selectSprite("Sprite2");
    await expect(page.blocksOfCurrentTarget).toHaveCount(0);

    const block = await page.createNewStack("motion_movesteps");
    const blockId = await page.idOf(block);

    const [created] = await activitiesAfter(pwPage, "create");
    const [sprite1, sprite2] = ["Sprite1", "Sprite2"].map(
      (name) =>
        created.solution.targets.find((target) => target.name === name)!,
    );

    expect(Object.keys(sprite2.blocks)).toContain(blockId);
    expect(Object.keys(sprite1.blocks)).not.toContain(blockId);
  });

  // The undo of a student's action is not reported: the editor marks its events as not undoable, and the
  // app only reports those that can be undone. The platform is told of the creation and never of the
  // removal, and the next snapshot has the block missing. Quirk Q15.
  test("does not report an undone action", async ({ page: pwPage }) => {
    const { page, task } = await ActivityPage.load(pwPage);

    const block = await page.createNewStack("motion_movesteps");
    const blockId = await page.idOf(block);
    await activitiesAfter(pwPage, "create");

    await page.selectBlock(block);
    await page.undo();
    await expect(page.blocksOfCurrentTarget).toHaveCount(
      task.blocksOfMainTarget,
    );

    const activities = await activitiesUntilStop(pwPage, page);

    expect(activities.map((activity) => activity.action)).toEqual([
      "create",
      "stopAll",
    ]);
    expect(activities[0].solution.targets[1].blocks[blockId]).toBeDefined();
    expect(activities[1].solution.targets[1].blocks[blockId]).toBeUndefined();
  });

  test("does not report a click on a script", async ({ page: pwPage }) => {
    const { page, taskBlocks } = await ActivityPage.load(pwPage);

    await page.scrollBlockIntoView(taskBlocks.visualTopOfEditableStack);
    await page
      .outlineOf(taskBlocks.visualTopOfEditableStack)
      .click({ force: true });

    const activities = await activitiesUntilStop(pwPage, page);

    expect(activities.map((activity) => activity.action)).toEqual(["stopAll"]);
  });

  test("does not report a comment on the workspace", async ({
    page: pwPage,
  }) => {
    const { page } = await ActivityPage.load(pwPage);

    await page.addCommentToWorkspace();
    await expect(page.comments).toHaveCount(1);

    const activities = await activitiesUntilStop(pwPage, page);

    expect(activities.map((activity) => activity.action)).toEqual(["stopAll"]);
  });

  test("does not report a comment that is added to a block", async ({
    page: pwPage,
  }) => {
    const { page } = await ActivityPage.load(pwPage);

    const block = await page.createNewStack("motion_movesteps");
    await page.addCommentTo(block);
    await expect(page.comments).toHaveCount(1);

    const activities = await activitiesUntilStop(pwPage, page);

    expect(activities.map((activity) => activity.action)).toEqual([
      "create",
      "stopAll",
    ]);
  });

  test("reports a created block once after the language is changed", async ({
    page: pwPage,
  }) => {
    const { page } = await ActivityPage.load(pwPage);

    await sendRpc(pwPage, { id: 50, method: "setLocale", params: "fr" });

    await page.createNewStack("motion_movesteps");
    await waitForActivity(pwPage, "create");

    // the green flag follows the block: nothing else came in between (the stop button has a French title now)
    await page.pressGreenFlag();

    const activities = await activitiesAfter(pwPage, "greenFlag");

    expect(activities.map((activity) => activity.action)).toEqual([
      "create",
      "greenFlag",
    ]);
  });

  test("sends every activity as a request of its own", async ({
    page: pwPage,
  }) => {
    const { page, task, taskBlocks } = await ActivityPage.load(pwPage);

    await page.appendNewBlockToBottomOfStack(
      "motion_movesteps",
      taskBlocks.visualTopOfEditableStack,
    );
    await expect(page.blocksOfCurrentTarget).toHaveCount(
      task.blocksOfMainTarget + 1,
    );

    const activities = await activitiesUntilStop(pwPage, page);

    expect(activities.map((activity) => activity.action)).toEqual([
      "create",
      "move",
      "stopAll",
    ]);
    for (const activity of activities) {
      expect(activity.jsonrpc).toBe("2.0");
      expect(activity.method).toBe("postStudentAppActivity");
      expect(activity.paramKeys).toEqual(["action", "data", "solution"]);
    }

    const ids = activities.map((activity) => activity.id);

    expect(new Set(ids).size).toBe(3);
    expect(ids).toEqual([...ids].sort((a, b) => a - b));
  });

  // Before the platform has sent a task, the app does not know where to send its requests. No block can be
  // created then (the toolbox says "All blocks are disabled", and a block made through the editor's own
  // interface is refused by the block limits and not reported), so the green flag is the only student
  // activity that reaches the sender.
  test("logs an error when the green flag cannot be reported", async ({
    page: pwPage,
  }) => {
    const errors = collectActivityErrors(pwPage);
    // the request of the run that follows the green flag is not caught: the page sees it as an error
    const pageErrors: string[] = [];
    pwPage.on("pageerror", (error) => pageErrors.push(error.message));
    const page = ActivityPage.attach(pwPage);
    await page.resetZoom();

    await page.pressGreenFlag();

    await expect.poll(() => errors.length).toBe(1);

    expect(errors[0]).toContain(
      "[Scratch][Student Activity][senders/send-green-flag-activity] Error sending green flag activity:",
    );
    expect(await getPostedMessageMethods(pwPage)).toEqual([]);

    // quirk Q16: the run request of the green flag is not caught
    await expect.poll(() => pageErrors.length).toBe(1);
    expect(pageErrors[0]).toContain("Cannot send messages (yet)");
  });

  test("logs the error of the platform and goes on reporting", async ({
    page: pwPage,
  }) => {
    const { page } = await ActivityPage.load(pwPage);
    const errors = collectActivityErrors(pwPage);

    await page.createNewStack("motion_movesteps");

    const [created] = await activitiesAfter(pwPage, "create");

    // the platform answers the request with an error
    await pwPage.evaluate((id) => {
      window.dispatchEvent(
        new window.MockMessageEvent(window.parent, {
          id,
          method: "postStudentAppActivity",
          error: "nope",
        }),
      );
    }, created.id);

    await expect.poll(() => errors.length).toBe(1);

    expect(errors[0]).toContain(
      "[Scratch][Student Activity][senders/send-create-activity] Error sending create activity:",
    );

    const activities = await activitiesUntilStop(pwPage, page);

    expect(activities.map((activity) => activity.action)).toEqual([
      "create",
      "stopAll",
    ]);
  });
});
