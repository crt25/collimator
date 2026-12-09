import JSZip from "jszip";
import { test, expect } from "playwright-test-coverage";
import {
  defineCustomMessageEvent,
  MockMessageEvent,
} from "./mock-message-event";
import { RpcPage } from "./page-objects/rpc-page";
import { ScratchEditorPage } from "./page-objects/scratch-editor";
import { sendTask } from "./rpc-helpers";
import tasks from "./tasks";
import { createMissingAssetsTask } from "./tasks/invalid-tasks";
import { changedTask } from "./tasks/task-builders";

declare global {
  interface Window {
    // we store posted messages on the window object instead of actually posting so we can assert on them
    postedMessages: { message: unknown; options: unknown }[];
    MockMessageEvent: typeof MockMessageEvent;
  }
}

test.describe("/solve task loading", () => {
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

  test("names the missing assets in the error", async ({ page: pwPage }) => {
    const response = await sendTask(pwPage, createMissingAssetsTask().file);

    expect(response.result).toBeUndefined();
    expect(response.error).toContain("costume2.svg");
    expect(response.error).toContain("sound1.wav");
  });

  test("names an asset whose file has another format than the project says", async ({
    page: pwPage,
  }) => {
    // the zip holds `<id>.svg`, the project now asks for `<id>.png`
    let assetId = "";
    const task = changedTask(tasks.testTask, {
      project: (project) => {
        assetId = project.targets[1].costumes[0].assetId;
        project.targets[1].costumes[0].dataFormat = "png";
      },
    });

    const response = await sendTask(pwPage, task.file);

    expect(response.result).toBeUndefined();
    expect(response.error).toContain(`${assetId}.png`);
  });

  test("rejects a project file that is json but not a scratch project", async ({
    page: pwPage,
  }) => {
    const zip = new JSZip();
    zip.file("project.json", "{}");

    const response = await sendTask(
      pwPage,
      zip.generateAsync({ type: "nodebuffer" }),
    );

    expect(response.result).toBeUndefined();
    expect(response.error).toEqual(expect.any(String));
  });

  test("gives the error message in the language that was set before", async ({
    page: pwPage,
  }) => {
    // the language is set by a first, valid load
    await sendTask(pwPage, tasks.testTask.file, {
      id: 1,
      params: { language: "fr" },
    });
    await expect(RpcPage.attach(pwPage).stage).toContainText("Scène");

    const failed = await sendTask(pwPage, createMissingAssetsTask().file, {
      id: 2,
      params: { language: "fr" },
    });

    expect(failed.error).toBe(
      "Il manque les ressources suivantes au projet : costume2.svg, sound1.wav.",
    );
  });

  // Known bug: when the request that sets the language also fails, the error is in the
  // language the app had before the request (English here), not in the requested one, although a
  // French translation exists. The expectation is the correct behavior, so the test is expected to
  // fail until this is fixed.
  test("gives the error message in the language of the request that fails", async ({
    page: pwPage,
  }) => {
    test.fail();

    const failed = await sendTask(pwPage, createMissingAssetsTask().file, {
      id: 1,
      params: { language: "fr" },
    });

    expect(failed.error).toBe(
      "Il manque les ressources suivantes au projet : costume2.svg, sound1.wav.",
    );
  });

  test("loads a task that lists an extension it does not know", async ({
    page: pwPage,
  }) => {
    const task = changedTask(tasks.testTask, {
      project: (project) => {
        project.extensions = ["pen"];
      },
    });

    const response = await sendTask(pwPage, task.file);

    expect(response.error).toBeUndefined();
    await expect(RpcPage.attach(pwPage).blocksOfCurrentTarget).toHaveCount(
      tasks.testTask.blocksOfMainTarget,
    );
  });

  test("keeps the previous task and its limits when a later load fails", async ({
    page: pwPage,
  }) => {
    const page = RpcPage.attach(pwPage);

    await sendTask(pwPage, tasks.testTask.file, { id: 1 });
    await expect(page.blocksOfCurrentTarget).toHaveCount(
      tasks.testTask.blocksOfMainTarget,
    );
    await expect(page.getBlockConfigButton("motion_movesteps")).toHaveText("7");

    const failed = await sendTask(pwPage, createMissingAssetsTask().file, {
      id: 2,
    });

    expect(failed.error).toEqual(expect.any(String));
    await expect(page.blocksOfCurrentTarget).toHaveCount(
      tasks.testTask.blocksOfMainTarget,
    );
    await expect(page.getBlockConfigButton("motion_movesteps")).toHaveText("7");
  });
});
