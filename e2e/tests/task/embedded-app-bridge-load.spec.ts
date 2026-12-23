import { Page } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  appFailedText,
  chooseFrench,
  getTask,
  heading,
  rewriteTask,
  serveTaskFile,
  spinner,
  toasts,
  viewPath,
  ViewTask,
} from "./task-view-helpers";
import { createStoredTask, unique } from "./task-form-fields-helpers";
import {
  BridgeApp,
  currentDocument,
  push,
  reload,
  routeBridgeApp,
  wasSeen,
  watchText,
} from "./embedded-app-bridge-helpers";

const refusedLoadText =
  "Cannot load content of the task: the app refused loadTask";

test.describe("the embedded app on the task preview", () => {
  let task: ViewTask;

  test.beforeEach(async ({ context, request, apiURL }, testInfo) => {
    await useAdminUser(context);
    task = await getTask(request, apiURL, testInfo);
  });

  /** Routes the stand-in app, lets the test plan it, and opens the page. */
  const open = async (
    page: Page,
    baseURL: string,
    plan?: (app: BridgeApp) => void,
  ): Promise<BridgeApp> => {
    const app = await routeBridgeApp(page);
    plan?.(app);
    await page.goto(`${baseURL}${viewPath(task.id)}`);

    return app;
  };

  test("creates one frame with fixed attributes on the solve page of the Scratch app", async ({
    page,
    baseURL,
  }) => {
    const app = await open(page, baseURL!);

    const frame = page.locator("iframe");
    await expect(frame).toHaveCount(1);
    const src = new URL((await frame.getAttribute("src"))!, "http://app.test");
    expect(src.pathname).toBe("/scratch/solve");
    expect(src.search).toBe("");
    await expect(frame).toHaveAttribute(
      "sandbox",
      "allow-scripts allow-same-origin allow-downloads allow-forms allow-modals",
    );
    await expect(frame).toHaveAttribute(
      "allow",
      "fullscreen; camera; microphone",
    );
    await expect(frame).toHaveAttribute(
      "referrerpolicy",
      "no-referrer-when-downgrade",
    );
    await expect(frame).toHaveAttribute("loading", "lazy");
    await app.waitForRequests("loadTask", 1);
    expect(app.served).toHaveLength(1);
  });

  test("covers the frame with a spinner while the app has not told its height", async ({
    page,
    baseURL,
  }) => {
    const app = await open(page, baseURL!, (planned) =>
      planned.behave("getHeight", "ignore"),
    );

    await app.waitForRequests("getHeight", 1);
    await expect(page.locator("iframe")).toHaveCount(1);
    await expect(spinner(page)).toHaveCount(1);
    await expect(page.getByText(appFailedText)).toHaveCount(0);
    expect(app.requests("loadTask")).toEqual([]);
  });

  test("removes the overlay and gives the frame the height the app tells", async ({
    page,
    baseURL,
  }) => {
    await open(page, baseURL!, (planned) => {
      planned.height = 777;
    });

    await expect(page.locator("iframe")).toHaveCSS("height", "777px");
    await expect(page.locator("iframe")).toHaveAttribute(
      "style",
      /height: 777px/,
    );
    await expect(spinner(page)).toHaveCount(0);
    await expect(page.getByText(appFailedText)).toHaveCount(0);
  });

  test("asks for the height once, when the app becomes available, and keeps it", async ({
    page,
    baseURL,
  }) => {
    const app = await open(page, baseURL!, (planned) => {
      planned.height = 500;
    });
    await expect(page.locator("iframe")).toHaveCSS("height", "500px");
    await app.waitForRequests("loadTask", 1);

    // the app now needs more room, and tells the page something
    app.height = 900;
    expect(
      await push(
        page,
        "postMessage",
        "{ title: 'a', message: 'b', type: 'info' }",
      ),
    ).toEqual({
      method: "postMessage",
      outcome: "ok",
    });

    await expect(page.locator("iframe")).toHaveCSS("height", "500px");
    expect(app.requests("getHeight")).toHaveLength(1);
  });

  test("shows the failure text instead of the app when the app cannot tell its height", async ({
    page,
    baseURL,
  }) => {
    const app = await open(page, baseURL!, (planned) =>
      planned.behave("getHeight", "error"),
    );

    await expect(page.getByText(appFailedText)).toBeVisible();
    await expect(spinner(page)).toHaveCount(0);
    await expect(page.locator("iframe")).toHaveCount(1);
    expect(app.requests("loadTask")).toEqual([]);
    await expect(toasts(page)).toHaveCount(0);
  });

  test("declares an app which never answers failed after thirty seconds, not before", async ({
    page,
    baseURL,
  }) => {
    await page.clock.install();
    const app = await open(page, baseURL!, (planned) =>
      planned.behave("getHeight", "ignore"),
    );
    await app.waitForRequests("getHeight", 1);
    await expect(spinner(page)).toHaveCount(1);

    // the clock flows on its own after it was installed: keep a margin
    await page.clock.runFor(27_000);
    await expect(spinner(page)).toHaveCount(1);
    await expect(page.getByText(appFailedText)).toHaveCount(0);

    await page.clock.runFor(5_000);

    await expect(page.getByText(appFailedText)).toBeVisible();
    await expect(spinner(page)).toHaveCount(0);
  });

  test("does not declare an available app failed when thirty seconds have passed", async ({
    page,
    baseURL,
  }) => {
    await page.clock.install();
    const app = await open(page, baseURL!);
    await app.waitForRequests("loadTask", 1);
    await expect(spinner(page)).toHaveCount(0);

    await page.clock.runFor(60_000);

    await expect(page.getByText(appFailedText)).toHaveCount(0);
    await expect(spinner(page)).toHaveCount(0);
    await expect(page.locator("iframe")).toHaveCSS("height", "600px");
  });

  test("recovers when the app answers after the failure text was shown (known quirk?)", async ({
    page,
    baseURL,
  }) => {
    await page.clock.install();
    const app = await open(page, baseURL!, (planned) =>
      planned.behave("getHeight", "hold"),
    );
    await app.waitForRequests("getHeight", 1);
    await page.clock.runFor(32_000);
    await expect(page.getByText(appFailedText)).toBeVisible();
    expect(app.requests("loadTask")).toEqual([]);

    app.release("getHeight");

    await expect(page.getByText(appFailedText)).toHaveCount(0);
    await expect(page.locator("iframe")).toHaveCSS("height", "600px");
    await app.waitForRequests("loadTask", 1);
    await expect(spinner(page)).toHaveCount(0);
  });

  test("does not call it a failure when the app reloads while it is asked for its height", async ({
    page,
    baseURL,
  }) => {
    await watchText(page, appFailedText);
    const app = await open(page, baseURL!, (planned) =>
      planned.behave("getHeight", "hold", 0),
    );
    await app.waitForRequests("getHeight", 1, 0);

    await reload(page, app);

    await app.waitForRequests("loadTask", 1, 1);
    await expect(spinner(page)).toHaveCount(0);
    expect(await wasSeen(page, appFailedText)).toBe(false);
    await expect(toasts(page)).toHaveCount(0);
    expect(app.summary(1)).toEqual(["getHeight", "loadTask:en"]);
    app.release("getHeight");
  });

  test("asks for the height first and then gives the app the task and the language", async ({
    page,
    baseURL,
  }) => {
    const served = `task file ${task.id}`;
    await serveTaskFile(page, task.id, () => served);
    const app = await open(page, baseURL!);

    await expect
      .poll(() => app.summary())
      .toEqual(["getHeight", "loadTask:en"]);

    expect(app.requests("loadTask")[0].task).toBe(served);
  });

  test("tells the same document again after a language change, without an overlay", async ({
    page,
    baseURL,
  }) => {
    const app = await open(page, baseURL!);
    await expect
      .poll(() => app.summary())
      .toEqual(["getHeight", "loadTask:en"]);

    await chooseFrench(page);

    await expect
      .poll(() => app.summary())
      .toEqual(["getHeight", "loadTask:en", "getHeight", "loadTask:fr"]);
    expect(app.documents()).toHaveLength(1);
    await expect(spinner(page)).toHaveCount(0);
    await expect(page.locator("iframe")).toHaveCount(1);
  });

  test("replaces the app with the failure text and a message when the app refuses the task", async ({
    page,
    baseURL,
  }) => {
    const app = await open(page, baseURL!, (planned) =>
      planned.behave("loadTask", "error"),
    );

    await expect(page.getByText(refusedLoadText)).toBeVisible();
    await expect(page.getByText(appFailedText)).toBeVisible();
    await expect(spinner(page)).toHaveCount(0);
    // the platform has handled one more message, and still shows the failure
    await push(page, "postMessage", "{ title: '', message: '', type: 'info' }");
    await expect(page.getByText(appFailedText)).toBeVisible();
    expect(app.requests("loadTask")).toHaveLength(1);
  });

  test("removes the failure text when the app loads the task after a reload", async ({
    page,
    baseURL,
  }) => {
    const app = await open(page, baseURL!, (planned) =>
      planned.behave("loadTask", "error", 0),
    );
    await expect(page.getByText(appFailedText)).toBeVisible();

    await reload(page, app);

    await app.waitForRequests("loadTask", 1, 1);
    await expect(page.getByText(appFailedText)).toHaveCount(0);
    await expect(spinner(page)).toHaveCount(0);
    expect(app.requests("loadTask", 1)[0].task).toBeTruthy();
    expect(app.summary(1)).toEqual(["getHeight", "loadTask:en"]);
  });

  test("accepts every message of the app without a reaction when the page passes no handlers", async ({
    page,
    baseURL,
  }) => {
    const app = await open(page, baseURL!);
    await app.waitForRequests("loadTask", 1);
    const pushed = [
      [
        "postSubmission",
        "{ file: new Blob(['a']), passedTests: [], failedTests: [] }",
      ],
      ["postTaskSolution", "{ solution: new Blob(['b']) }"],
      ["postTaskStarted", "{ solution: new Blob(['c']), locale: 'en' }"],
      ["postSolutionRun", "new Blob(['d'])"],
      ["postMessage", "{ title: 'title', message: 'text', type: 'error' }"],
      [
        "postStudentAppActivity",
        "{ action: 'x', data: { a: 1 }, solution: new Blob(['e']) }",
      ],
    ];

    const outcomes: string[] = [];
    for (const [method, params] of pushed) {
      const answer = await push(page, method, params);
      outcomes.push(`${answer.method}:${answer.outcome}`);
    }

    expect(outcomes).toEqual(pushed.map(([method]) => `${method}:ok`));
    await expect(toasts(page)).toHaveCount(0);
    await expect(spinner(page)).toHaveCount(0);
    await expect(page.getByText(appFailedText)).toHaveCount(0);
    await expect(heading(page, task.title)).toHaveCount(1);
  });

  test("mounts a new frame on the new address and shows the overlay when the task type changes", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const second = {
      title: unique("view task of the other type"),
      description: "Another description.",
    };
    const secondId = await createStoredTask(request, apiURL, second);
    await rewriteTask(page, secondId, (body) => {
      body.type = "JUPYTER";
    });
    const app = await open(page, baseURL!, (planned) =>
      planned.behave("getHeight", "hold", 1),
    );
    await app.waitForRequests("loadTask", 1, 0);
    await page.locator("iframe").evaluate((element) => {
      element.setAttribute("data-mark", "first");
    });
    const firstDocument = await currentDocument(page);
    const asked = app.requests(undefined, 0).length;

    await page.evaluate(
      (address) =>
        (
          window as unknown as {
            next: { router: { push: (url: string) => void } };
          }
        ).next.router.push(address),
      viewPath(secondId),
    );

    await expect(heading(page, second.title)).toHaveCount(1);
    await app.waitForRequests("getHeight", 1, 1);
    await expect(page.locator("iframe")).toHaveCount(1);
    await expect(page.locator("iframe")).not.toHaveAttribute("data-mark", /.*/);
    const src = new URL(
      (await page.locator("iframe").getAttribute("src"))!,
      "http://app.test",
    );
    expect(src.pathname).toBe("/jupyter/lab/index.html");
    expect([...src.searchParams.entries()]).toEqual([["crtMode", "solve"]]);
    await expect(spinner(page)).toHaveCount(1);
    expect(await currentDocument(page)).not.toBe(firstDocument);

    app.release("getHeight");

    await app.waitForRequests("loadTask", 1, 1);
    await expect(spinner(page)).toHaveCount(0);
    expect(app.requests(undefined, 0)).toHaveLength(asked);
  });

  test("reports an unsupported type instead of mounting an app", async ({
    page,
    baseURL,
  }) => {
    await rewriteTask(page, task.id, (body) => {
      body.type = "OTHER";
    });

    const app = await open(page, baseURL!);

    await expect(
      page.getByText(
        `The unsupported application type OTHER was selected (Task id ${task.id}). Please report this issue.`,
      ),
    ).toBeVisible();
    await expect(page.locator("iframe")).toHaveCount(0);
    expect(app.served).toEqual([]);
  });

  test("raises no message for a request of a document which was replaced", async ({
    page,
    baseURL,
  }) => {
    await watchText(page, "Cannot load content of the task");
    const app = await open(page, baseURL!, (planned) =>
      planned.behave("loadTask", "hold", 0),
    );
    await app.waitForRequests("loadTask", 1, 0);

    await reload(page, app);

    await app.waitForRequests("loadTask", 1, 1);
    await expect(spinner(page)).toHaveCount(0);
    await expect(toasts(page)).toHaveCount(0);
    expect(await wasSeen(page, "Cannot load content of the task")).toBe(false);
    await expect(page.getByText(appFailedText)).toHaveCount(0);
    app.release("loadTask");
  });

  test("shows no message when the app has loaded the task", async ({
    page,
    baseURL,
  }) => {
    const app = await open(page, baseURL!);
    await app.waitForRequests("loadTask", 1);
    await expect(spinner(page)).toHaveCount(0);

    // the platform handles one more message after the task was loaded
    await push(page, "postMessage", "{ title: '', message: '', type: 'info' }");

    await expect(toasts(page)).toHaveCount(0);
    await expect(page.getByText(/successfully/)).toHaveCount(0);
  });
});
