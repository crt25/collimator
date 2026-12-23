import JSZip from "jszip";
import { test, expect } from "playwright-test-coverage";
import {
  defineCustomMessageEvent,
  MockMessageEvent,
} from "./mock-message-event";
import { getPostedMessageMethods } from "./helpers";
import { AssertionTaskPage } from "./page-objects/assertion-task";
import { RpcPage } from "./page-objects/rpc-page";
import { ScratchEditorPage } from "./page-objects/scratch-editor";
import {
  sendRpc,
  sendTask,
  taskStartedLocales,
  waitForPostedCount,
  waitForResponse,
} from "./rpc-helpers";
import tasks from "./tasks";

declare global {
  interface Window {
    // we store posted messages on the window object instead of actually posting so we can assert on them
    postedMessages: { message: unknown; options: unknown }[];
    MockMessageEvent: typeof MockMessageEvent;
  }
}

const zipOf = (files: Record<string, string>): Promise<Buffer> => {
  const zip = new JSZip();

  for (const [name, content] of Object.entries(files)) {
    zip.file(name, content);
  }

  return zip.generateAsync({ type: "nodebuffer" });
};

test.describe("/solve platform messages", () => {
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

  test("opens the task in the language of the load request", async ({
    page: pwPage,
  }) => {
    const response = await sendTask(pwPage, tasks.testTask.file, {
      params: { language: "fr" },
    });

    expect(response.error).toBeUndefined();
    await expect(RpcPage.attach(pwPage).stage).toContainText("Scène");
  });

  test("reports the language of the load request in the task-started activity", async ({
    page: pwPage,
  }) => {
    await sendTask(pwPage, tasks.testTask.file, {
      params: { language: "fr" },
    });
    await waitForPostedCount(pwPage, "postTaskStarted", 1);

    expect(await taskStartedLocales(pwPage)).toEqual(["fr"]);
  });

  test("reports the opened project and the origin in the task-started activity", async ({
    page: pwPage,
  }) => {
    await sendTask(pwPage, tasks.testTask.file);
    await waitForPostedCount(pwPage, "postTaskStarted", 1);

    const reported = await pwPage.evaluate(async () => {
      const posted = window.postedMessages.find(
        (m) => (m.message as { method?: string }).method === "postTaskStarted",
      )!;
      const solution = (posted.message as { params: { solution: Blob } }).params
        .solution;
      const project = JSON.parse(await solution.text()) as {
        targets: { name: string }[];
      };

      return {
        targetNames: project.targets.map((target) => target.name),
        targetOrigin: (posted.options as { targetOrigin: string }).targetOrigin,
        origin: window.location.origin,
      };
    });

    expect(reported.targetNames).toEqual(["Stage", "Sprite1", "Sprite2"]);
    expect(reported.targetOrigin).toBe(reported.origin);
  });

  test("reports a task-started activity again with the new language when the language changes", async ({
    page: pwPage,
  }) => {
    await sendTask(pwPage, tasks.testTask.file);
    await waitForPostedCount(pwPage, "postTaskStarted", 1);

    const response = await sendRpc(pwPage, {
      id: 50,
      method: "setLocale",
      params: "fr",
    });
    await waitForPostedCount(pwPage, "postTaskStarted", 2);

    expect(response).toMatchObject({ id: 50, method: "setLocale" });
    expect(response.error).toBeUndefined();
    expect(await taskStartedLocales(pwPage)).toEqual(["en", "fr"]);
  });

  test("does not report a task-started activity when the default task is requested", async ({
    page: pwPage,
  }) => {
    const response = await sendTask(pwPage, tasks.testTask.file, {
      params: { useDefaultTask: true },
      omitTask: true,
    });

    expect(response.error).toBeUndefined();
    expect(await getPostedMessageMethods(pwPage)).toEqual(["loadTask"]);
  });

  test("answers each of two simultaneous submission requests once", async ({
    page: pwPage,
  }) => {
    const { page } = await AssertionTaskPage.load(pwPage);

    // the submission is built from the VM: run the task and wait for its result first
    await page.pressGreenFlag();
    await expect(page.assertionState.total).toHaveText("1");

    await pwPage.evaluate(() => {
      for (const id of [20, 21]) {
        window.dispatchEvent(
          new window.MockMessageEvent(window.parent, {
            id,
            method: "getSubmission",
          }),
        );
      }
    });

    const first = await waitForResponse(pwPage, 20, "getSubmission");
    const second = await waitForResponse(pwPage, 21, "getSubmission");

    const responseCount = await pwPage.evaluate(
      () =>
        window.postedMessages.filter((m) => {
          const message = m.message as { id?: number; method?: string };

          return (
            message.method === "getSubmission" &&
            (message.id === 20 || message.id === 21)
          );
        }).length,
    );

    expect(responseCount).toBe(2);
    expect(first.error).toBeUndefined();
    expect(second.error).toBeUndefined();
    expect(second.result).toEqual(first.result);
  });

  test("rejects a task that is not a zip file with an error", async ({
    page: pwPage,
  }) => {
    const response = await sendTask(
      pwPage,
      Buffer.from("this is not a zip file"),
    );

    expect(response.result).toBeUndefined();
    expect(response.error).toBe("The project file is not a valid ZIP archive.");
  });

  test("rejects a task without a project file with an error", async ({
    page: pwPage,
  }) => {
    const response = await sendTask(
      pwPage,
      zipOf({ "crt.json": JSON.stringify({ allowedBlocks: {} }) }),
    );

    expect(response.result).toBeUndefined();
    expect(response.error).toBe("The project file is missing project.json.");
  });

  test("rejects a task whose project file is not valid json with an error", async ({
    page: pwPage,
  }) => {
    const response = await sendTask(
      pwPage,
      zipOf({ "project.json": "{ this is not json" }),
    );

    expect(response.result).toBeUndefined();
    expect(response.error).toBe("The project.json file is not valid JSON.");
  });
});
