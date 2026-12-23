import { createHash } from "crypto";
import { Page } from "@playwright/test";
import { expect, test } from "../../helpers";
import {
  closeStudents,
  failRequests,
  getLesson,
  joinAsStudent,
  Lesson,
  paths,
  saveError,
} from "./solve-submit-helpers";
import {
  BridgeApp,
  parts,
  push,
  routeBridgeApp,
} from "./embedded-app-bridge-helpers";

type Activity = {
  type: string;
  taskId: number;
  sessionId: number;
  appActivity: { type: string; data: Record<string, unknown> } | null;
};

type Tracked = { activities: Activity[]; body: string };

/** The activity uploads which leave the page. */
const trackUploads = (page: Page, lesson: Lesson): Tracked[] => {
  const seen: Tracked[] = [];
  page.on("request", (request) => {
    if (
      request.method() === "POST" &&
      new URL(request.url()).pathname === paths(lesson).activity
    ) {
      const body = request.postDataBuffer()?.toString("latin1") ?? "";
      seen.push({ activities: JSON.parse(parts(body).activities), body });
    }
  });

  return seen;
};

const join = async (
  browser: Parameters<typeof joinAsStudent>[0],
  lesson: Lesson,
): Promise<{ page: Page; app: BridgeApp }> => {
  let app!: BridgeApp;
  const page = await joinAsStudent(browser, lesson, {
    prepare: async (prepared) => {
      app = await routeBridgeApp(prepared);
    },
  });

  return { page, app };
};

test.describe("the messages of the app on the solve page", () => {
  test.afterEach(async () => {
    await closeStudents();
  });

  test("shows a message of the app with its title, its text and its type, and answers it", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const { page } = await join(browser, lesson);

    const answer = await push(
      page,
      "postMessage",
      "{ title: 'the title', message: 'the text', type: 'error' }",
    );

    expect(answer).toEqual({ method: "postMessage", outcome: "ok" });
    const toast = page
      .locator('[data-scope="toast"][data-part="root"]')
      .filter({ hasText: "the title" });
    await expect(toast).toHaveCount(1);
    await expect(toast.locator('[data-part="title"]')).toHaveText("the title");
    await expect(toast.locator('[data-part="description"]')).toHaveText(
      "the text",
    );
    await expect(toast).toHaveAttribute("data-type", "error");
  });

  test("records a run of the solution as an activity of that kind, with its work", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const { page } = await join(browser, lesson);
    const uploads = trackUploads(page, lesson);

    const answer = await push(
      page,
      "postSolutionRun",
      "new Blob(['work of a run'])",
    );

    expect(answer.outcome).toBe("ok");
    await expect.poll(() => uploads.length).toBe(1);
    expect(uploads[0].activities).toEqual([
      expect.objectContaining({
        type: "TASK_RUN_SOLUTION",
        sessionId: lesson.sessionId,
        taskId: lesson.taskIds[0],
        appActivity: null,
      }),
    ]);
    expect(uploads[0].body).toContain("work of a run");
  });

  test("records the start of the task as an activity which carries the language", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const { page } = await join(browser, lesson);
    const uploads = trackUploads(page, lesson);

    await push(
      page,
      "postTaskStarted",
      "{ solution: new Blob(['work at the start']), locale: 'fr' }",
    );

    await expect.poll(() => uploads.length).toBe(1);
    expect(uploads[0].activities).toEqual([
      expect.objectContaining({
        type: "TASK_STARTED",
        sessionId: lesson.sessionId,
        taskId: lesson.taskIds[0],
        appActivity: { type: "task-started", data: { locale: "fr" } },
      }),
    ]);
    expect(uploads[0].body).toContain("work at the start");
  });

  test("records an activity of the app with its action and its data", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const { page } = await join(browser, lesson);
    const uploads = trackUploads(page, lesson);

    await push(
      page,
      "postStudentAppActivity",
      "{ action: 'moved-sprite', data: { a: 1, b: 'two' }, solution: new Blob(['work of an activity']) }",
    );

    await expect.poll(() => uploads.length).toBe(1);
    expect(uploads[0].activities).toEqual([
      expect.objectContaining({
        type: "TASK_APP_ACTIVITY",
        sessionId: lesson.sessionId,
        taskId: lesson.taskIds[0],
        appActivity: { type: "moved-sprite", data: { a: 1, b: "two" } },
      }),
    ]);
    expect(uploads[0].body).toContain("work of an activity");
  });

  test("stores what the app sends as a submission and as a task solution", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const { page } = await join(browser, lesson);
    const stamp = Date.now();
    const submission = `submission ${stamp}`;
    const solution = `solution ${stamp}`;
    const isUpload = (response: {
      request: () => { method: () => string };
      url: () => string;
    }): boolean =>
      response.request().method() === "POST" &&
      new URL(response.url()).pathname === paths(lesson).submit;

    const first = page.waitForResponse(isUpload);
    await push(
      page,
      "postSubmission",
      `{ file: new Blob(['${submission}']), passedTests: [{ identifier: 'i1', name: 'passes', contextName: 'c' }], failedTests: [] }`,
    );
    const stored = await first;
    const second = page.waitForResponse(isUpload);
    await push(
      page,
      "postTaskSolution",
      `{ solution: new Blob(['${solution}']) }`,
    );
    const draft = await second;

    expect(stored.status()).toBe(201);
    expect((await stored.json()).solution.hash).toBe(
      createHash("sha256").update(submission).digest("base64url"),
    );
    expect((await stored.json()).tests).toEqual([
      expect.objectContaining({ name: "passes", passed: true }),
    ]);
    expect(draft.status()).toBe(201);
    expect((await draft.json()).solution.hash).toBe(
      createHash("sha256").update(solution).digest("base64url"),
    );
    expect((await draft.json()).tests).toEqual([]);
  });

  test("keeps handling messages after the tracking of an activity failed", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const { page } = await join(browser, lesson);
    await failRequests(page, paths(lesson).activity, 500);
    await expect(saveError(page)).toBeHidden();

    const run = await push(page, "postSolutionRun", "new Blob(['lost work'])");
    const message = await push(
      page,
      "postMessage",
      "{ title: 'marker after the failure', message: '', type: 'info' }",
    );

    expect(run.outcome).toBe("ok");
    expect(message.outcome).toBe("ok");
    await expect(page.getByText("marker after the failure")).toBeVisible();
    await expect(saveError(page)).toBeVisible();
  });
});
