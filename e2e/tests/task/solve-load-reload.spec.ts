/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { Page } from "@playwright/test";
import { expect, test } from "../../helpers";
import {
  at,
  closeStudents,
  dismissConfirmation,
  expectAppStillHandled,
  expectNotShown,
  failRequests,
  failSubmissions,
  getLesson,
  isPost,
  joinAsStudent,
  loadIntoApp,
  paths,
  solutionWithAssertion,
  submitAndWait,
} from "./solve-submit-helpers";
import {
  appLoads,
  appLog,
  countRequests,
  documentId,
  expectLoads,
  holdRequests,
  joinWithStub,
  loadSummary,
  markTaskFiles,
  planNextDocuments,
  pushWork,
  refocus,
  reloadApp,
  renameLesson,
  sendFromApp,
  setContent,
  storeAndReload,
  switchToTask,
  taskFilePath,
  toasts,
} from "./solve-load-helpers";

// Passes while the defect exists and fails once the assertion holds. Only wrap
// the assertion about the defect, after the setup has been asserted.
const expectKnownDefect = (assertion: Promise<unknown>): Promise<void> =>
  expect(assertion).rejects.toThrow();

/** A toast of the app, after everything the app has sent before. */
const expectMarker = async (page: Page, title: string) => {
  await sendFromApp(page, "postMessage", {
    title,
    message: "",
    type: "info",
  });
  await expect(page.getByText(title)).toBeVisible();
};

/** How often the app has answered a load, over all its documents. */
const answeredLoads = (page: Page): Promise<number> =>
  page.evaluate(
    () =>
      (window as unknown as { appMessages: string[] }).appMessages.filter(
        (method) => method === "loadTask" || method === "loadSubmission",
      ).length,
  );

test.describe("keeping the work across reloads of the app and the page", () => {
  test.afterEach(async () => {
    await closeStudents();
  });

  test("fetches and loads the latest solution again when the app reloads", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinWithStub(browser, lesson);
    await storeAndReload(page, lesson, "stored work");
    await expectLoads(page, ["loadSubmission:stored work"]);
    // the reload drops what the page had kept from the app
    const latest = countRequests(page, paths(lesson).latest);

    await reloadApp(page);

    await expectLoads(page, ["loadSubmission:stored work"]);
    expect(latest.count).toBe(1);
  });

  test("replays work whose upload failed once, then loads from the server again", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinWithStub(browser, lesson);
    await storeAndReload(page, lesson, "stored work");
    await expectLoads(page, ["loadSubmission:stored work"]);
    await failSubmissions(page, lesson, 500);
    expect(await pushWork(page, lesson, "unsaved work")).toBe(500);
    const latest = countRequests(page, paths(lesson).latest);

    await reloadApp(page);

    await expectLoads(page, ["loadSubmission:unsaved work"]);
    expect(latest.count).toBe(0);

    await reloadApp(page);

    await expectLoads(page, ["loadSubmission:stored work"]);
    expect(latest.count).toBe(1);
  });

  // Current behaviour: work the app rejects is kept and offered again at every
  // reload, and the app stays without a task.
  test("keeps replaying work the app rejects and loads no task", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinWithStub(browser, lesson);
    expect(await pushWork(page, lesson, "rejected work")).toBe(201);
    await planNextDocuments(page, {
      behaviour: { loadSubmission: "error" },
    });
    const rejected = page.getByText(
      "Cannot load submission: the app refused loadSubmission",
    );

    await reloadApp(page);

    await expect(rejected).toHaveCount(1);
    await expectMarker(page, "first marker");
    await expectLoads(page, ["loadSubmission:rejected work"]);

    await reloadApp(page);

    await expect(rejected).toHaveCount(2);
    await expectMarker(page, "second marker");
    await expectLoads(page, ["loadSubmission:rejected work"]);
  });

  test("brings back the auto-saved work after a later submit", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinWithStub(browser, lesson);
    expect(await pushWork(page, lesson, "auto-saved work")).toBe(201);
    await setContent(page, "submitted work");
    expect((await submitAndWait(page, lesson)).status()).toBe(201);
    await dismissConfirmation(page);

    await reloadApp(page);

    // current behaviour: the older work, although the latest stored one is the
    // submitted work
    await expectLoads(page, ["loadSubmission:auto-saved work"]);
  });

  test("loads only the newer of two overlapping fetches into the app", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinWithStub(browser, lesson);
    let release = (): void => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    let requests = 0;
    await page.route(at(paths(lesson).latest), async (route) => {
      const first = ++requests === 1;
      if (first) {
        await held;
      }
      await route.fulfill({
        contentType: "application/json",
        headers: { "Access-Control-Allow-Origin": "*" },
        body: first ? "older answer" : "newer answer",
      });
    });

    await reloadApp(page);
    await expect.poll(() => requests).toBe(1);
    await reloadApp(page);
    await expectLoads(page, ["loadSubmission:newer answer"]);

    const late = page.waitForResponse(
      (response) => new URL(response.url()).pathname === paths(lesson).latest,
    );
    release();
    await (await late).finished();

    await expectAppStillHandled(page);
    await expectLoads(page, ["loadSubmission:newer answer"]);
  });

  // Current behaviour: the load that was cancelled by the reload is taken for a
  // failure, so the new document gets the bare task and then the solution.
  test("sends the bare task before the solution when the app reloads while loading it", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinWithStub(browser, lesson);
    await storeAndReload(page, lesson, "stored work");
    await expectLoads(page, ["loadSubmission:stored work"]);
    await planNextDocuments(page, {
      behaviour: { loadSubmission: "ignore" },
      once: true,
    });
    await reloadApp(page);
    await expectLoads(page, ["loadSubmission:stored work"]);

    await reloadApp(page);

    // the superseded load takes the cancellation for a failure
    await expectLoads(page, ["loadTask", "loadSubmission:stored work"]);
    await expectAppStillHandled(page);
    await expect(toasts(page)).toHaveCount(1);
  });

  test("does not reload the app when coming back to an unchanged lesson", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinWithStub(browser, lesson);
    const document = await documentId(page);
    const before = await appLog(page);

    await refocus(page, lesson);
    await expectAppStillHandled(page);

    expect(await documentId(page)).toBe(document);
    expect(await appLog(page)).toEqual(before);
  });

  // Current behaviour: a renamed lesson loads the stored solution into the
  // running app again, replacing what the student has not saved.
  test("loads the stored solution into the running app again when the lesson changes", async ({
    browser,
    baseURL,
    apiURL,
    request,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinWithStub(browser, lesson);
    await storeAndReload(page, lesson, "stored work");
    await expectLoads(page, ["loadSubmission:stored work"]);
    const document = await documentId(page);

    await renameLesson(request, apiURL, lesson);
    await refocus(page, lesson);

    await expectLoads(page, [
      "loadSubmission:stored work",
      "loadSubmission:stored work",
    ]);
    expect(await documentId(page)).toBe(document);
  });

  test("keeps the tracked work of the real app when the lesson changes", async ({
    browser,
    baseURL,
    apiURL,
    request,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinAsStudent(browser, lesson);
    const name = `tracked work ${Date.now()}`;
    const tracked = page.waitForResponse(isPost(paths(lesson).activity));
    await loadIntoApp(page, await solutionWithAssertion({ name }));
    expect((await tracked).ok()).toBe(true);
    const loads = await answeredLoads(page);

    // nothing was submitted
    await renameLesson(request, apiURL, lesson);
    await refocus(page, lesson);
    await expect.poll(() => answeredLoads(page)).toBeGreaterThan(loads);
    const { tests } = await (await submitAndWait(page, lesson)).json();

    expect(tests).toEqual([expect.objectContaining({ name })]);
  });

  test("keeps the loaded page when refreshing the lesson fails", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinWithStub(browser, lesson);
    const document = await documentId(page);
    const loads = await loadSummary(page);
    await failRequests(page, paths(lesson).session, 500);

    await refocus(page, lesson);
    await expectAppStillHandled(page);

    await expect(page.locator("iframe")).toBeVisible();
    await expect(page.getByTestId("submit-solution-button")).toBeVisible();
    await expect(page.getByTestId("toggle-session-menu-button")).toBeVisible();
    await expectNotShown(page.getByText("An error occurred while loading"));
    expect(await documentId(page)).toBe(document);
    expect(await loadSummary(page)).toEqual(loads);
  });

  test("does not fetch the task again when coming back to the window", async ({
    browser,
    baseURL,
    apiURL,
    request,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinWithStub(browser, lesson);
    const taskId = lesson.taskIds[0];
    const task = countRequests(page, `/api/v0/tasks/${taskId}`);
    const file = countRequests(page, taskFilePath(taskId));

    // a changed lesson loads the app again, with the task the page already has
    await renameLesson(request, apiURL, lesson);
    await refocus(page, lesson);
    await expect.poll(async () => (await appLoads(page)).length).toBe(2);

    expect(task.count).toBe(0);
    expect(file.count).toBe(0);
  });

  test("loads the other task and its solution after switching tasks", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const [first, second] = lesson.taskIds;
    const page = await joinWithStub(browser, lesson, {
      prepare: (page) => markTaskFiles(page, lesson),
    });
    expect(await pushWork(page, lesson, "work of task one")).toBe(201);

    await switchToTask(page, lesson, second);

    await expectLoads(page, ["loadTask"]);
    expect((await appLoads(page))[0].task).toBe(`task file ${second}`);

    const document = await documentId(page);
    await switchToTask(page, lesson, first);

    // going back to a visited task keeps the app running
    await expectLoads(page, ["loadTask", "loadSubmission:work of task one"]);
    expect((await appLoads(page))[1].task).toBe(`task file ${first}`);
    expect(await documentId(page)).toBe(document);
    await expectNotShown(page.getByText(/Cannot load submission: /));
  });

  // Current behaviour: work whose upload failed is dropped when the student
  // goes to another task, and not offered when coming back.
  test("never loads the kept work of one task into another", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const [first, second] = lesson.taskIds;
    const page = await joinWithStub(browser, lesson, {
      prepare: (page) => markTaskFiles(page, lesson),
    });
    await storeAndReload(page, lesson, "stored work");
    await expectLoads(page, ["loadSubmission:stored work"]);
    await failSubmissions(page, lesson, 500);
    expect(await pushWork(page, lesson, "unsaved work")).toBe(500);

    await switchToTask(page, lesson, second);
    await expectLoads(page, ["loadTask"]);
    await reloadApp(page);
    await expectLoads(page, ["loadTask"]);
    await switchToTask(page, lesson, first);

    // the unsaved work is dropped, not kept for its task
    await expectLoads(page, ["loadTask", "loadSubmission:stored work"]);
  });

  test("reports a load error when the stored solution of a left task arrives late", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const [, second] = lesson.taskIds;
    const page = await joinWithStub(browser, lesson, {
      prepare: (page) => markTaskFiles(page, lesson),
    });
    await storeAndReload(page, lesson, "work of task one");
    await expectLoads(page, ["loadSubmission:work of task one"]);
    const latest = await holdRequests(page, paths(lesson).latest);
    const requested = page.waitForRequest(
      (request) => new URL(request.url()).pathname === paths(lesson).latest,
    );
    await page.reload();
    await requested;

    const file = await holdRequests(page, taskFilePath(second));
    await page.getByTestId("toggle-session-menu-button").click();
    await page.getByTestId(`task-${second}-title`).click();
    await page.waitForURL(
      (url) => url.pathname === paths(lesson, second).solve,
    );
    const error = page.getByText(/Cannot load submission: /);
    await expectNotShown(error);
    const late = page.waitForResponse(
      (response) => new URL(response.url()).pathname === paths(lesson).latest,
    );
    latest.release();
    await (await late).finished();

    // known defect: leaving the task is reported as a failure to load it
    // (the error should not appear at all)
    await expect(error).toBeVisible();
    await expectKnownDefect(
      expect(error).toHaveCount(0, {
        timeout: 200,
      }),
    );
    file.release();
    await expect
      .poll(() => loadSummary(page).catch(() => []))
      .toEqual(["loadTask"]);
    expect((await appLoads(page))[0].task).toBe(`task file ${second}`);
  });
});
