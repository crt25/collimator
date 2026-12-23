import { createHash } from "crypto";
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { adminHeaders } from "./solve-submit-helpers";
import { downloadPath, taskPath } from "./task-form-submit-helpers";
import {
  answers,
  appFailedText,
  chooseFrench,
  countGets,
  documentId,
  getTask,
  heading,
  openWithStub,
  pushFromAppAndWait,
  recordAnswers,
  refocus,
  releaseHeight,
  reloadApp,
  requestSummary,
  rewriteTask,
  serveTaskFile,
  spinner,
  tab,
  tabTitle,
  taskLoads,
  toasts,
  viewPath,
  ViewTask,
} from "./task-view-helpers";
import { viewStubAppHtml } from "./task-view-stub-app";

test.describe("/task/{id}/view app", () => {
  let task: ViewTask;

  test.beforeEach(async ({ context, request, apiURL }, testInfo) => {
    await useAdminUser(context);
    task = await getTask(request, apiURL, testInfo);
  });

  test("embeds a Scratch task as one frame of the solve page of the app", async ({
    page,
    baseURL,
  }) => {
    await openWithStub(page, baseURL!, task.id);

    await expect(page.locator("iframe")).toHaveCount(1);
    const src = new URL(
      (await page.locator("iframe").getAttribute("src"))!,
      "http://app.test",
    );
    expect(src.pathname).toBe("/scratch/solve");
    expect(src.search).toBe("");
  });

  test("embeds a Jupyter task with the mode in the crtMode parameter", async ({
    page,
    baseURL,
  }) => {
    await rewriteTask(page, task.id, (body) => {
      body.type = "JUPYTER";
    });
    await page.route(
      (url) => url.searchParams.get("crtMode") === "solve",
      (route) =>
        route.fulfill({ contentType: "text/html", body: viewStubAppHtml }),
    );
    await page.goto(`${baseURL}${viewPath(task.id)}`);

    await expect(page.locator("iframe")).toHaveCount(1);
    const src = new URL(
      (await page.locator("iframe").getAttribute("src"))!,
      "http://app.test",
    );
    expect(src.pathname).toBe("/jupyter/lab/index.html");
    expect([...src.searchParams.entries()]).toEqual([["crtMode", "solve"]]);
    await expect.poll(async () => (await taskLoads(page)).length).toBe(1);
  });

  test("reports an unsupported application type with the task id and mounts no app", async ({
    page,
    baseURL,
  }) => {
    await rewriteTask(page, task.id, (body) => {
      body.type = "OTHER";
    });
    await page.goto(`${baseURL}${viewPath(task.id)}`);

    await expect(
      page.getByText(
        `The unsupported application type OTHER was selected (Task id ${task.id}). Please report this issue.`,
      ),
    ).toBeVisible();
    await expect(page.locator("iframe")).toHaveCount(0);
    await expect(heading(page, task.title)).toHaveCount(1);
    await expect(page.getByRole("tab")).toHaveCount(3);
    await expect(spinner(page)).toHaveCount(0);
  });

  test("gives the app the task file and the language of the page once, and nothing else", async ({
    page,
    baseURL,
  }) => {
    const asked: string[] = [];
    page.on("request", (request) =>
      asked.push(`${request.method()} ${new URL(request.url()).pathname}`),
    );
    const served = `task file ${task.id}`;
    await serveTaskFile(page, task.id, () => served);
    await openWithStub(page, baseURL!, task.id);

    await expect
      .poll(async () => (await taskLoads(page)).map((entry) => entry.task))
      .toEqual([served]);
    // the platform has answered a later request of the app
    await pushFromAppAndWait(page, ["postMessage"]);

    expect(await requestSummary(page)).toEqual(["loadTask:en"]);
    expect(
      asked.filter((entry) => /solutions|session|class/.test(entry)),
    ).toEqual([]);
    expect(asked.filter((entry) => entry.startsWith("POST /api"))).toEqual([]);
  });

  test("opens the task in the real app without an error", async ({
    page,
    baseURL,
  }) => {
    await recordAnswers(page);
    await page.goto(`${baseURL}${viewPath(task.id)}`);

    await expect(page.locator("iframe")).toHaveCount(1);
    await expect.poll(() => answers(page)).toContain("loadTask:ok");
    await expect(spinner(page)).toHaveCount(0);
    await expect(page.getByText(appFailedText)).toHaveCount(0);
    expect(
      (await answers(page)).filter((name) => name.endsWith(":error")),
    ).toEqual([]);
    await expect(toasts(page)).toHaveCount(0);
  });

  test("gives the frame the height the app reports", async ({
    page,
    baseURL,
  }) => {
    await openWithStub(page, baseURL!, task.id);

    await expect(page.locator("iframe")).toHaveCSS("height", "600px");
  });

  test("covers the frame with a spinner until the app has told its height", async ({
    page,
    baseURL,
  }) => {
    await openWithStub(page, baseURL!, task.id, {
      behaviour: { getHeight: "hold" },
    });

    await expect(heading(page, task.title)).toHaveCount(1);
    await expect(page.locator("iframe")).toHaveCount(1);
    await expect(spinner(page)).toHaveCount(1);
    expect(await taskLoads(page)).toEqual([]);

    await releaseHeight(page);

    await expect(spinner(page)).toHaveCount(0);
    await expect(page.locator("iframe")).toHaveCSS("height", "600px");
    await expect.poll(async () => (await taskLoads(page)).length).toBe(1);
  });

  test("declares an app which never answers failed after thirty seconds", async ({
    page,
    baseURL,
  }) => {
    test.setTimeout(75_000);
    await openWithStub(page, baseURL!, task.id, {
      behaviour: { getHeight: "ignore" },
    });
    await expect(spinner(page)).toHaveCount(1);
    await expect(page.getByText(appFailedText)).toHaveCount(0);

    await expect(page.getByText(appFailedText)).toBeVisible({
      timeout: 45_000,
    });

    expect(await taskLoads(page)).toEqual([]);
    await expect(toasts(page)).toHaveCount(0);
    await expect(heading(page, task.title)).toHaveCount(1);
  });

  test("shows the failure instead of the app when it cannot tell its height", async ({
    page,
    baseURL,
  }) => {
    await openWithStub(page, baseURL!, task.id, {
      behaviour: { getHeight: "error" },
    });

    await expect(page.getByText(appFailedText)).toBeVisible();
    expect(await taskLoads(page)).toEqual([]);
    await expect(toasts(page)).toHaveCount(0);
    await expect(spinner(page)).toHaveCount(0);
  });

  test("tells with a message and the failure that the app refused the task", async ({
    page,
    baseURL,
  }) => {
    await openWithStub(page, baseURL!, task.id, {
      behaviour: { loadTask: "error" },
    });

    await expect(
      page.getByText(
        "Cannot load content of the task: the app refused loadTask",
      ),
    ).toBeVisible();
    await expect(page.getByText(appFailedText)).toBeVisible();
    expect(await requestSummary(page)).toEqual(["loadTask:en"]);
  });

  test("loads the task again when the app reloads", async ({
    page,
    baseURL,
  }) => {
    await openWithStub(page, baseURL!, task.id);
    await expect.poll(async () => (await taskLoads(page)).length).toBe(1);
    const first = await documentId(page);

    await reloadApp(page);

    await expect.poll(async () => (await taskLoads(page)).length).toBe(1);
    expect(await documentId(page)).not.toBe(first);
    await expect(toasts(page)).toHaveCount(0);
  });

  test("loads the task into the running app again when the language changes (known quirk?)", async ({
    page,
    baseURL,
  }) => {
    await openWithStub(page, baseURL!, task.id);
    await expect.poll(() => requestSummary(page)).toEqual(["loadTask:en"]);
    const before = await documentId(page);

    await chooseFrench(page);

    await expect
      .poll(() => requestSummary(page))
      .toEqual(["loadTask:en", "loadTask:fr"]);
    expect(await documentId(page)).toBe(before);
    await expect(tab(page, "Voir l'activité")).toBeVisible();
    await expect(page.locator("iframe")).toHaveCount(1);
  });

  test("ignores what the app pushes to the page", async ({ page, baseURL }) => {
    const posted: string[] = [];
    page.on("request", (request) => {
      if (request.method() !== "GET" && request.url().includes("/api/")) {
        posted.push(`${request.method()} ${new URL(request.url()).pathname}`);
      }
    });
    await openWithStub(page, baseURL!, task.id);
    await expect.poll(async () => (await taskLoads(page)).length).toBe(1);

    await pushFromAppAndWait(page, [
      "postMessage",
      "postTaskSolution",
      "postSubmission",
    ]);

    await expect(toasts(page)).toHaveCount(0);
    await expect(page.getByText("pushed title")).toHaveCount(0);
    expect(posted).toEqual([]);
    expect((await taskLoads(page)).length).toBe(1);
  });

  test("shows a changed task after the window is focused again, without reloading the app", async ({
    page,
    baseURL,
  }) => {
    await rewriteTask(page, task.id, (body, request) => {
      if (request >= 1) {
        body.title = `${task.title} changed`;
      }
    });
    await openWithStub(page, baseURL!, task.id);
    await expect(heading(page, task.title)).toHaveCount(1);
    await expect.poll(async () => (await taskLoads(page)).length).toBe(1);
    const first = await documentId(page);

    await refocus(page, taskPath(task.id));

    await expect(heading(page, `${task.title} changed`)).toHaveCount(1);
    await expect(page).toHaveTitle(tabTitle(`${task.title} changed`));
    await expect(
      page
        .getByRole("navigation", { name: "breadcrumb" })
        .getByText(`${task.title} changed`),
    ).toBeVisible();
    expect((await taskLoads(page)).length).toBe(1);
    expect(await documentId(page)).toBe(first);
  });

  test("loads a changed task file into the running app twice (known quirk?)", async ({
    page,
    baseURL,
  }) => {
    const served = await serveTaskFile(page, task.id, (request) =>
      request === 0 ? "first task file" : "changed task file",
    );
    await openWithStub(page, baseURL!, task.id);
    await expect
      .poll(async () => (await taskLoads(page)).map((entry) => entry.task))
      .toEqual(["first task file"]);

    await refocus(page, downloadPath(task.id));

    expect(served.count).toBeGreaterThanOrEqual(2);
    // once when the file arrives, once more when its hash has been computed
    await expect
      .poll(async () => (await taskLoads(page)).map((entry) => entry.task))
      .toEqual(["first task file", "changed task file", "changed task file"]);
    await pushFromAppAndWait(page, ["postMessage"]);
    expect((await taskLoads(page)).map((entry) => entry.task)).toEqual([
      "first task file",
      "changed task file",
      "changed task file",
    ]);
  });

  test("does not touch the app when the window is focused again and nothing changed", async ({
    page,
    baseURL,
  }) => {
    const served = await serveTaskFile(page, task.id, () => "same task file");
    const asked = countGets(page, taskPath(task.id));
    await openWithStub(page, baseURL!, task.id);
    await expect.poll(async () => (await taskLoads(page)).length).toBe(1);
    const first = await documentId(page);
    const before = asked.count;

    await refocus(page, taskPath(task.id));
    await refocus(page, downloadPath(task.id));

    expect(asked.count).toBeGreaterThan(before);
    expect(served.count).toBeGreaterThanOrEqual(2);
    await pushFromAppAndWait(page, ["postMessage"]);
    expect((await taskLoads(page)).length).toBe(1);
    expect(await documentId(page)).toBe(first);
    await expect(toasts(page)).toHaveCount(0);
  });

  test("loads the task into a new frame when the page is left and opened again", async ({
    page,
    baseURL,
  }) => {
    await openWithStub(page, baseURL!, task.id);
    await expect.poll(async () => (await taskLoads(page)).length).toBe(1);
    const first = await documentId(page);

    await tab(page, "Task Details").click();
    await page.waitForURL((url) => url.pathname === `/task/${task.id}/detail`);
    await page.getByTestId("task-instance-view-task-tab").click();
    await page.waitForURL((url) => url.pathname === viewPath(task.id));

    await expect(heading(page, task.title)).toHaveCount(1);
    await expect.poll(async () => (await taskLoads(page)).length).toBe(1);
    expect(await documentId(page)).not.toBe(first);
  });

  test("gives the app the bytes the server delivers", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const response = await request.get(`${apiURL}${downloadPath(task.id)}`, {
      headers: adminHeaders(),
    });
    expect(response.status()).toBe(200);
    const expected = createHash("sha256")
      .update(await response.body())
      .digest("hex");
    await openWithStub(page, baseURL!, task.id);

    await expect.poll(async () => (await taskLoads(page)).length).toBe(1);

    expect((await taskLoads(page))[0].taskHash).toBe(expected);
  });
});
