import { createHash } from "crypto";
import { expect, test } from "../../helpers";
import {
  adminHeaders,
  at,
  closeStudents,
  countSubmissions,
  dismissConfirmation,
  expectAppStillHandled,
  expectNoConfirmation,
  expectNotShown,
  getLesson,
  isPost,
  joinAsStudent,
  loadIntoApp,
  passingSolution,
  paths,
  pushFromApp,
  reloadStub,
  saveError,
  setStub,
  solutionWithAssertion,
  solvedToast,
  stubRequests,
  submitAndWait,
  submitButton,
  submittedToast,
  waitForAppReady,
  waitForButtonReset,
} from "./solve-submit-helpers";

const passing = { identifier: "id-pass", name: "passes", contextName: "one" };
const failing = { identifier: "id-fail", name: "fails", contextName: "two" };

test.describe("submitting a solution", () => {
  test.afterEach(async () => {
    await closeStudents();
  });

  test("stores a solution whose tests all pass and congratulates", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinAsStudent(browser, lesson);
    await loadIntoApp(page, await passingSolution());
    const uploads = countSubmissions(page);

    const response = await submitAndWait(page, lesson);

    expect(response.status()).toBe(201);
    const { tests } = await response.json();
    expect(tests).toEqual([expect.objectContaining({ passed: true })]);
    await expect(page.getByText(solvedToast)).toBeVisible();
    await expect(page.getByTestId("success-icon")).toBeVisible();
    await expect(saveError(page)).toBeHidden();
    expect(uploads.count).toBe(1);
  });

  test("stores a solution with a failing test and confirms neutrally", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinAsStudent(browser, lesson);
    await loadIntoApp(page, await solutionWithAssertion({}));

    const response = await submitAndWait(page, lesson);

    expect(response.status()).toBe(201);
    const { tests } = await response.json();
    expect(tests.some((t: { passed: boolean }) => !t.passed)).toBe(true);
    await expect(page.getByText(submittedToast)).toBeVisible();
    await expectNotShown(page.getByText(solvedToast));
  });

  test("confirms a solution without tests neutrally", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinAsStudent(browser, lesson, { stub: true });

    const response = await submitAndWait(page, lesson);

    expect(response.status()).toBe(201);
    expect((await response.json()).tests).toEqual([]);
    await expect(page.getByText(submittedToast)).toBeVisible();
    await expectNotShown(page.getByText(solvedToast));
  });

  test("stores passed and failed tests with their names and flags", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinAsStudent(browser, lesson, { stub: true });
    await setStub(page, { passedTests: [passing], failedTests: [failing] });

    const response = await submitAndWait(page, lesson);

    const { tests } = await response.json();
    expect(tests).toHaveLength(2);
    expect(tests).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ ...passing, passed: true }),
        expect.objectContaining({ ...failing, passed: false }),
      ]),
    );
    await expect(page.getByText(submittedToast)).toBeVisible();
    await expectNotShown(page.getByText(solvedToast));
  });

  test("stores the file of the app, stamped with the time of the submit", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinAsStudent(browser, lesson, { stub: true });
    const content = `known bytes ${Date.now()}`;
    await setStub(page, { content });

    const before = Date.now();
    const response = await submitAndWait(page, lesson);
    const after = Date.now();

    const body = await response.json();
    expect(body.solution.hash).toBe(
      createHash("sha256").update(content).digest("base64url"),
    );
    const happenedAt = new Date(body.happenedAt).getTime();
    expect(happenedAt).toBeGreaterThanOrEqual(before);
    expect(happenedAt).toBeLessThanOrEqual(after);
  });

  test("keeps both submissions when a student submits twice", async ({
    browser,
    baseURL,
    apiURL,
    request,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinAsStudent(browser, lesson, { stub: true });

    await setStub(page, { content: "first version" });
    const first = await (await submitAndWait(page, lesson)).json();
    // a click while the button still shows the result is ignored
    await waitForButtonReset(page);
    await dismissConfirmation(page);

    await setStub(page, { content: "second version" });
    const second = await (await submitAndWait(page, lesson)).json();

    expect(second.solution.hash).not.toBe(first.solution.hash);
    const list = await request.get(`${apiURL}${paths(lesson).list}`, {
      headers: adminHeaders(),
    });
    const own = (await list.json()).filter(
      (s: { studentId: number }) => s.studentId === first.studentId,
    );
    expect(own.map((s: { id: number }) => s.id).sort()).toEqual(
      [first.id, second.id].sort(),
    );
    expect(new Date(second.happenedAt).getTime()).toBeGreaterThan(
      new Date(first.happenedAt).getTime(),
    );
  });

  test("shows a spinner and ignores clicks while a submission is in flight", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinAsStudent(browser, lesson, { stub: true });
    const uploads = countSubmissions(page);

    let release = (): void => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route(at(paths(lesson).submit), async (route) => {
      await held;
      await route.continue();
    });

    await submitButton(page).click();
    await expect(page.getByTestId("loading-spinner")).toBeAttached();
    await expect(submitButton(page)).toBeDisabled();
    await submitButton(page).dispatchEvent("click");
    release();

    await expect(page.getByText(submittedToast)).toBeVisible();
    await expectAppStillHandled(page);
    expect(uploads.count).toBe(1);
    expect(
      (await stubRequests(page)).filter((m) => m === "getSubmission"),
    ).toHaveLength(1);
  });

  for (const { confirmation, solution, progress } of [
    { confirmation: submittedToast, solution: "50", progress: "Opened" },
    { confirmation: solvedToast, solution: "10", progress: "Complete" },
  ]) {
    test(`opens the task list from the confirmation, showing ${progress}`, async ({
      browser,
      baseURL,
    }, testInfo) => {
      const lesson = await getLesson(browser, baseURL!, testInfo);
      const page = await joinAsStudent(browser, lesson);
      // the join page has just loaded the progress, and the task list would show
      // that copy again if opened within a moment: reload to drop it
      await page.reload();
      await waitForAppReady(page);
      await loadIntoApp(
        page,
        await solutionWithAssertion({ expected: solution }),
      );
      await submitAndWait(page, lesson);
      await expect(page.getByText(confirmation)).toBeVisible();

      await page.getByRole("button", { name: "Open Task List" }).click();

      await expect(page.getByTestId("session-name")).toBeVisible();
      await expect(
        page
          .getByRole("row")
          .filter({ has: page.getByTestId(`task-${lesson.taskIds[0]}-title`) }),
      ).toContainText(progress);
    });
  }

  test("drops the submit silently when the app reloads while producing it", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinAsStudent(browser, lesson, { stub: true });
    const uploads = countSubmissions(page);
    await setStub(page, { behaviour: "ignore" });

    await submitButton(page).click();
    await expect(page.getByTestId("loading-spinner")).toBeAttached();
    await reloadStub(page);

    await expect(page.getByTestId("loading-spinner")).toHaveCount(0);
    // the button reports success although nothing was sent
    await waitForButtonReset(page);
    await expect(submitButton(page)).toBeEnabled();
    await expect(saveError(page)).toBeHidden();
    await expectNoConfirmation(page);
    expect(uploads.count).toBe(0);

    // the next click submits
    await expect
      .poll(async () => (await stubRequests(page)).includes("loadTask"))
      .toBe(true);
    const response = await submitAndWait(page, lesson);
    expect(response.status()).toBe(201);
    expect(uploads.count).toBe(1);
  });

  test("saves a submission the app sends on its own and confirms it", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinAsStudent(browser, lesson, { stub: true });
    const response = page.waitForResponse(isPost(paths(lesson).submit));

    await pushFromApp(page, {
      method: "postSubmission",
      content: "pushed by the app",
      passed: [passing],
    });

    expect((await response).status()).toBe(201);
    expect((await (await response).json()).tests).toEqual([
      expect.objectContaining({ ...passing, passed: true }),
    ]);
    await expect(page.getByText(solvedToast)).toBeVisible();
  });

  test("stores a work in progress without tests and without a confirmation", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinAsStudent(browser, lesson, { stub: true });
    const response = page.waitForResponse(isPost(paths(lesson).submit));
    const content = `work in progress ${Date.now()}`;

    await pushFromApp(page, { method: "postTaskSolution", content });

    expect((await response).status()).toBe(201);
    const body = await (await response).json();
    expect(body.tests).toEqual([]);
    expect(body.solution.hash).toBe(
      createHash("sha256").update(content).digest("base64url"),
    );
    await expectAppStillHandled(page);
    await expectNoConfirmation(page);
    await expect(saveError(page)).toBeHidden();
  });
});
