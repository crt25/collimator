import { Page } from "@playwright/test";
import { expect, test } from "../../helpers";
import {
  adminHeaders,
  at,
  closeStudents,
  countSubmissions,
  expectAppStillHandled,
  expectNoConfirmation,
  expectNotShown,
  failRequests,
  failSubmissions,
  getLesson,
  isPost,
  joinAsStudent,
  Lesson,
  loadIntoApp,
  openAsAdmin,
  paths,
  pushFromApp,
  saveError,
  setStub,
  solutionWithAssertion,
  stubRequests,
  submitAndWait,
  submitButton,
  submittedToast,
  waitForAppReady,
  waitForButtonReset,
} from "./solve-submit-helpers";

// Passes while the defect exists and fails once the assertion holds. Only wrap
// the assertion about the defect, after the setup has been asserted.
const expectKnownDefect = (assertion: Promise<unknown>): Promise<void> =>
  expect(assertion).rejects.toThrow();

const hold = async (
  page: Page,
  path: string,
): Promise<{ release: () => void }> => {
  let release = (): void => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(at(path), async (route) => {
    await held;
    await route.continue();
  });

  return { release };
};

const switchToTask = async (
  page: Page,
  lesson: Lesson,
  taskId: number,
): Promise<void> => {
  const countLoads = (): Promise<number> =>
    page.evaluate(
      () =>
        (window as unknown as { appMessages: string[] }).appMessages.filter(
          (method) => method === "loadTask" || method === "loadSubmission",
        ).length,
    );
  const loadsBefore = await countLoads();

  await page.getByTestId("toggle-session-menu-button").click();
  await page.getByTestId(`task-${taskId}-title`).click();
  await page.waitForURL((url) => url.pathname === paths(lesson, taskId).solve);
  await expect.poll(countLoads).toBeGreaterThan(loadsBefore);

  await page.getByTestId("close-session-menu-button").click();
  await expect(page.getByTestId("session-name")).toBeHidden();
};

test.describe("failures while submitting a solution", () => {
  test.afterEach(async () => {
    await closeStudents();
  });

  test("shows the save error when the server fails", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinAsStudent(browser, lesson, { stub: true });
    await failSubmissions(page, lesson, 500);
    await expect(saveError(page)).toBeHidden();

    await submitButton(page).click();

    await expect(saveError(page)).toBeVisible();
    await expectAppStillHandled(page);
    await expectNoConfirmation(page);
  });

  test("shows the failure state on the button when the save fails", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinAsStudent(browser, lesson, { stub: true });
    await failSubmissions(page, lesson, 500);
    const icon = submitButton(page).locator("[data-testid$='-icon']");

    await submitButton(page).click();

    await expect(saveError(page)).toBeVisible();
    await expect(icon).toBeVisible();
    // known defect: the button reports success although nothing was saved
    await expectKnownDefect(
      expect(icon).toHaveAttribute("data-testid", "failure-icon", {
        timeout: 200,
      }),
    );
  });

  test("shows the save error when the network drops", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinAsStudent(browser, lesson, { stub: true });
    await page.route(at(paths(lesson).submit), (route) => route.abort());

    await submitButton(page).click();

    await expect(saveError(page)).toBeVisible();
    await expectAppStillHandled(page);
    await expectNoConfirmation(page);
  });

  test("shows only the save error when the server reports a conflict", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinAsStudent(browser, lesson, { stub: true });
    await failSubmissions(page, lesson, 409);

    await submitButton(page).click();

    await expect(saveError(page)).toHaveText(
      "You are currently experiencing network issues, saving may not work.",
    );
    await expectAppStillHandled(page);
    await expectNoConfirmation(page);
    await expectNotShown(page.getByText("refused by the test"));
  });

  test("signs the student out when the login is no longer accepted", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinAsStudent(browser, lesson, { stub: true });
    await failSubmissions(page, lesson, 401);
    const signOut = page.waitForRequest(
      (r) => new URL(r.url()).pathname.replace(/\/$/, "") === "/logout",
    );

    await submitButton(page).click();

    await signOut;
    await expect(page).not.toHaveURL(/\/solve/);
    await expect(saveError(page)).toHaveCount(0);
    await expectNoConfirmation(page);
  });

  test("shows the save error when the app cannot produce the submission", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinAsStudent(browser, lesson, { stub: true });
    const uploads = countSubmissions(page);
    await setStub(page, { behaviour: "error" });

    await submitButton(page).click();

    await expect(saveError(page)).toBeVisible();
    await expectAppStillHandled(page);
    await expectNoConfirmation(page);
    expect(uploads.count).toBe(0);
  });

  test("stays busy when the app never answers", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinAsStudent(browser, lesson, {
      stub: true,
      prepare: (p) => p.clock.install(),
    });
    const uploads = countSubmissions(page);
    await setStub(page, { behaviour: "ignore" });

    await submitButton(page).click();
    await expect(page.getByTestId("loading-spinner")).toBeAttached();
    await page.clock.fastForward("30:00");

    await expectAppStillHandled(page);
    await expect(page.getByTestId("loading-spinner")).toBeAttached();
    await expect(submitButton(page)).toBeDisabled();
    await expect(saveError(page)).toBeHidden();
    expect(uploads.count).toBe(0);
  });

  test("removes the save error after a successful submit", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinAsStudent(browser, lesson, { stub: true });
    const restore = await failSubmissions(page, lesson, 500);
    await submitButton(page).click();
    await expect(saveError(page)).toBeVisible();
    await waitForButtonReset(page);

    await restore();
    const response = await submitAndWait(page, lesson);

    expect(response.status()).toBe(201);
    await expect(saveError(page)).toBeHidden();
    await expect(page.getByText(submittedToast)).toBeVisible();
  });

  test("shows the save error to a teacher because tracking is refused", async ({
    page,
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const tracking = page.waitForResponse(isPost(paths(lesson).activity));
    const uploads = countSubmissions(page);

    await openAsAdmin(page, baseURL!, lesson, false);

    expect((await tracking).status()).toBe(403);
    await expect(saveError(page)).toBeVisible();
    expect(uploads.count).toBe(0);
  });

  test("refuses the submit of a teacher and stores nothing", async ({
    page,
    browser,
    baseURL,
    apiURL,
    request,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const stored = async (): Promise<number> => {
      const list = await request.get(`${apiURL}${paths(lesson).list}`, {
        headers: adminHeaders(),
      });
      expect(list.status()).toBe(200);

      return (await list.json()).length;
    };
    const before = await stored();
    await openAsAdmin(page, baseURL!, lesson, true);
    await waitForAppReady(page);
    await expect(saveError(page)).toBeHidden();

    const response = await submitAndWait(page, lesson);

    expect(response.status()).toBe(403);
    await expect(saveError(page)).toBeVisible();
    await expectAppStillHandled(page);
    await expectNoConfirmation(page);
    expect(await stored()).toBe(before);
  });

  test("shows the save error while activity tracking fails", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinAsStudent(browser, lesson, { stub: true });
    const uploads = countSubmissions(page);
    const restore = await failRequests(page, paths(lesson).activity, 500);
    await expect(saveError(page)).toBeHidden();

    await pushFromApp(page, { method: "postSolutionRun", content: "run 1" });
    await expect(saveError(page)).toBeVisible();

    await restore();
    await pushFromApp(page, { method: "postSolutionRun", content: "run 2" });

    await expect(saveError(page)).toBeHidden();
    expect(uploads.count).toBe(0);
  });

  test("removes the error of a failed submit once tracking recovers", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinAsStudent(browser, lesson, { stub: true });
    const restore = await failRequests(page, paths(lesson).activity, 500);
    await failSubmissions(page, lesson, 500);

    const failedTracking = page.waitForResponse(isPost(paths(lesson).activity));
    await pushFromApp(page, { method: "postSolutionRun", content: "run 1" });
    await failedTracking;
    await expect(saveError(page)).toBeVisible();
    expect((await submitAndWait(page, lesson)).status()).toBe(500);
    await waitForButtonReset(page);
    await expect(saveError(page)).toBeVisible();

    await restore();
    await pushFromApp(page, { method: "postSolutionRun", content: "run 2" });

    // the submission is still not saved, but the warning is gone
    await expect(saveError(page)).toBeHidden();
  });

  test("ignores a click while the stored solution is still loading", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    let latest = { release: (): void => {} };
    let requested: Promise<unknown> = Promise.resolve();
    const page = await joinAsStudent(browser, lesson, {
      stub: true,
      waitForApp: false,
      prepare: async (p) => {
        latest = await hold(p, paths(lesson).latest);
        requested = p.waitForRequest(
          (r) => new URL(r.url()).pathname === paths(lesson).latest,
        );
      },
    });
    const uploads = countSubmissions(page);
    await requested;

    await submitButton(page).click();

    await expect(submitButton(page).getByTestId("success-icon")).toBeVisible();
    expect(await stubRequests(page)).not.toContain("getSubmission");
    expect(uploads.count).toBe(0);
    await expect(saveError(page)).toBeHidden();

    latest.release();
    await waitForAppReady(page);
    await waitForButtonReset(page);
    expect((await submitAndWait(page, lesson)).status()).toBe(201);
  });

  test("ignores a click before the session has loaded", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinAsStudent(browser, lesson, { stub: true });
    const uploads = countSubmissions(page);
    const session = await hold(page, paths(lesson).session);
    await page.reload();

    await submitButton(page).click();

    await expect(submitButton(page).getByTestId("success-icon")).toBeVisible();
    await expect(page.locator("iframe")).toHaveCount(0);
    expect(uploads.count).toBe(0);
    await expect(saveError(page)).toBeHidden();
    session.release();
  });

  test("stays silent when a submission sent by the app cannot be saved", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinAsStudent(browser, lesson, { stub: true });
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await failSubmissions(page, lesson, 500);
    const response = page.waitForResponse(isPost(paths(lesson).submit));

    await pushFromApp(page, {
      method: "postSubmission",
      content: "pushed by the app",
      passed: [],
    });

    expect((await response).status()).toBe(500);
    await expect.poll(() => errors).toContain("refused by the test");
    await expectAppStillHandled(page);
    await expectNoConfirmation(page);
    // known defect: the failed save is not reported to the student
    await expectKnownDefect(expect(saveError(page)).toBeVisible());
  });

  test("shows the save error for a failed auto-save until one succeeds", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinAsStudent(browser, lesson, { stub: true });
    const restore = await failSubmissions(page, lesson, 500);
    await expect(saveError(page)).toBeHidden();

    await pushFromApp(page, { method: "postTaskSolution", content: "draft 1" });
    await expect(saveError(page)).toBeVisible();

    await restore();
    const response = page.waitForResponse(isPost(paths(lesson).submit));
    await pushFromApp(page, { method: "postTaskSolution", content: "draft 2" });

    expect((await response).status()).toBe(201);
    await expect(saveError(page)).toBeHidden();
    await expectAppStillHandled(page);
    await expectNoConfirmation(page);
  });

  test("rejects a submit when the device clock is ahead", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinAsStudent(browser, lesson, { stub: true });
    await page.clock.setSystemTime(Date.now() + 10 * 60 * 1000);

    const response = await submitAndWait(page, lesson);

    expect(response.status()).toBe(400);
    await expect(saveError(page)).toBeVisible();
    await expectAppStillHandled(page);
    await expectNoConfirmation(page);
  });

  test("saves a solution with an assertion whose name is empty", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinAsStudent(browser, lesson);
    await loadIntoApp(page, await solutionWithAssertion({ name: "" }));

    const response = await submitAndWait(page, lesson);

    expect(response.status()).toBe(201);
    expect((await response.json()).tests).toEqual([
      expect.objectContaining({ name: "", passed: false }),
    ]);
    await expect(page.getByText(submittedToast)).toBeVisible();
    await expect(saveError(page)).toBeHidden();
  });

  test("drops the save error when switching to a task for the first time", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinAsStudent(browser, lesson, { stub: true });
    await failSubmissions(page, lesson, 500);
    await submitButton(page).click();
    await expect(saveError(page)).toBeVisible();

    await switchToTask(page, lesson, lesson.taskIds[1]);

    await expect(saveError(page)).toBeHidden();
  });

  test("keeps the save error when switching to an already visited task", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinAsStudent(browser, lesson, { stub: true });
    await switchToTask(page, lesson, lesson.taskIds[1]);
    await failSubmissions(page, lesson, 500);
    await switchToTask(page, lesson, lesson.taskIds[0]);
    await submitButton(page).click();
    await expect(saveError(page)).toBeVisible();

    await switchToTask(page, lesson, lesson.taskIds[1]);

    // known defect: the error of the other task is still shown
    await expectKnownDefect(
      expect(saveError(page)).toBeHidden({ timeout: 2000 }),
    );
  });
});
