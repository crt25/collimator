import { expect, test } from "../../helpers";
import {
  adminHeaders,
  at,
  closeStudents,
  expectAppStillHandled,
  expectNotShown,
  failRequests,
  getLesson,
  isPost,
  joinAsStudent,
  loadIntoApp,
  paths,
  saveError,
  solutionWithAssertion,
  submitAndWait,
  waitForAppReady,
} from "./solve-submit-helpers";
import {
  appLoads,
  expectLoads,
  holdRequests,
  joinWithStub,
  loadSummary,
  storeAndReload,
  taskFilePath,
  toasts,
} from "./solve-load-helpers";

const loadFailure = "Failed to load the app. Please try again later.";

test.describe("loading the task and solution into the app", () => {
  test.afterEach(async () => {
    await closeStudents();
  });

  test("loads the task file into the app on a first visit", async ({
    browser,
    baseURL,
    apiURL,
    request,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    let latestStatus = 0;
    const page = await joinWithStub(browser, lesson, {
      prepare: async (page) => {
        page.on("response", (response) => {
          if (new URL(response.url()).pathname === paths(lesson).latest) {
            latestStatus = response.status();
          }
        });
      },
    });

    await expectLoads(page, ["loadTask"]);
    const stored = await request.get(
      `${apiURL}${taskFilePath(lesson.taskIds[0])}`,
      { headers: adminHeaders() },
    );
    const [load] = await appLoads(page);
    expect(load.language).toBe("en");
    expect(load.task).toBe((await stored.body()).toString("utf-8"));
    expect(latestStatus).toBe(404);
  });

  test("loads the stored solution with the task", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinWithStub(browser, lesson);
    const [first] = await appLoads(page);

    await storeAndReload(page, lesson, "stored work");

    await expectLoads(page, ["loadSubmission:stored work"]);
    const [load] = await appLoads(page);
    expect(load.taskHash).toBe(first.taskHash);
  });

  test("shows the stored work in the real app", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinAsStudent(browser, lesson);
    const name = `kept work ${Date.now()}`;
    await loadIntoApp(page, await solutionWithAssertion({ name }));
    const first = await (await submitAndWait(page, lesson)).json();
    expect(first.tests).toEqual([expect.objectContaining({ name })]);

    await page.reload();
    await waitForAppReady(page);
    const second = await (await submitAndWait(page, lesson)).json();

    expect(second.tests).toEqual([expect.objectContaining({ name })]);
  });

  test("loads the latest of several stored solutions", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinWithStub(browser, lesson);

    await storeAndReload(page, lesson, "first version", "second version");

    await expectLoads(page, ["loadSubmission:second version"]);
  });

  // The page treats every failed fetch of the stored solution like "nothing
  // stored": it loads the bare task and says nothing. This records that
  // behaviour; whether a refused login should also stay silent is undecided.
  for (const { failure, fail } of [
    { failure: "the server fails", fail: "500" },
    { failure: "the network drops", fail: "abort" },
    { failure: "the login is refused", fail: "401" },
  ]) {
    test(`loads the bare task without a message when ${failure} on the stored solution`, async ({
      browser,
      baseURL,
    }, testInfo) => {
      const lesson = await getLesson(browser, baseURL!, testInfo);
      const page = await joinWithStub(browser, lesson);
      await storeAndReload(page, lesson, "stored work");
      await expectLoads(page, ["loadSubmission:stored work"]);

      if (fail === "abort") {
        await page.route(at(paths(lesson).latest), (route) => route.abort());
      } else {
        await failRequests(page, paths(lesson).latest, Number(fail));
      }
      await page.reload();

      await expect
        .poll(() => loadSummary(page).catch(() => []))
        .toEqual(["loadTask"]);
      await expectAppStillHandled(page);
      // only the marker
      await expect(toasts(page)).toHaveCount(1);
      await expect(saveError(page)).toBeHidden();
      expect(new URL(page.url()).pathname).toBe(paths(lesson).solve);
    });
  }

  test("comes back with the bare task after one failed fetch in the real app", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinAsStudent(browser, lesson);
    const name = `submitted work ${Date.now()}`;
    await loadIntoApp(page, await solutionWithAssertion({ name }));
    expect((await submitAndWait(page, lesson)).status()).toBe(201);
    const restore = await failRequests(page, paths(lesson).latest, 500);
    // the app reports the task it started with, and that is stored too
    const tracked = page.waitForResponse(isPost(paths(lesson).activity));
    const refused = page.waitForResponse(
      (response) => new URL(response.url()).pathname === paths(lesson).latest,
    );
    await page.reload();
    await waitForAppReady(page);
    expect((await refused).status()).toBe(500);
    expect((await tracked).ok()).toBe(true);
    await restore();

    await page.reload();
    await waitForAppReady(page);
    const { tests } = await (await submitAndWait(page, lesson)).json();

    // current behaviour: the submitted work does not come back
    expect(tests.map((t: { name: string }) => t.name)).not.toContain(name);
  });

  test("says that a stored solution cannot be loaded, then loads the bare task", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinWithStub(browser, lesson, {
      plan: { behaviour: { loadSubmission: "error" } },
    });

    await storeAndReload(page, lesson, "stored work");

    await expect(
      page.getByText("Cannot load submission: the app refused loadSubmission"),
    ).toBeVisible();
    await expectLoads(page, ["loadSubmission:stored work", "loadTask"]);
    await expectNotShown(page.getByText(loadFailure));
  });

  test("shows that the app failed to load when it refuses the task", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);

    const page = await joinWithStub(browser, lesson, {
      plan: { behaviour: { loadTask: "error" } },
    });

    await expect(page.getByText(loadFailure)).toBeVisible();
    await expectLoads(page, ["loadTask"]);
  });

  test("leaves the app usable while the stored solution is fetched, then loads it", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinWithStub(browser, lesson);
    await storeAndReload(page, lesson, "stored work");
    const latest = await holdRequests(page, paths(lesson).latest);
    const requested = page.waitForRequest(
      (request) => new URL(request.url()).pathname === paths(lesson).latest,
    );

    await page.reload();
    await requested;

    // current behaviour: the student can already work while the answer is out
    await expect(page.locator("iframe")).toBeVisible();
    await expect(page.getByRole("progressbar")).toHaveCount(0);
    await expectLoads(page, []);
    latest.release();
    await expectLoads(page, ["loadSubmission:stored work"]);
  });
});
