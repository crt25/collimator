import { expect, test } from "../../helpers";
import {
  closeStudents,
  getLesson,
  joinAsStudent,
  saveError,
  submitAndWait,
} from "./solve-submit-helpers";
import {
  dragBlockIntoWorkspace,
  pushActivity,
  recordActivityRequests,
  run,
  sentRequests,
  startedRequests,
  storedBodies,
  waitForRequests,
} from "./student-activity-tracking-helpers";

test.describe("what a student does while solving is reported", () => {
  test.afterEach(async () => {
    await closeStudents();
  });

  test("reports a run of the solution with the file of the run and no app activity", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinAsStudent(browser, lesson, {
      stub: true,
      prepare: recordActivityRequests,
    });

    await run(page, "run 1");

    const [request, ...others] = await waitForRequests(page, 1);
    expect(others).toEqual([]);
    expect(request.status).toBe(204);
    expect(request.files).toEqual(["run 1"]);
    expect(request.activities).toEqual([
      expect.objectContaining({
        type: "TASK_RUN_SOLUTION",
        sessionId: lesson.sessionId,
        taskId: lesson.taskIds[0],
        appActivity: null,
      }),
    ]);
    await expect(saveError(page)).toBeHidden();
  });

  test("reports the start of a task with the language and the file it started with", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinAsStudent(browser, lesson, {
      stub: true,
      prepare: recordActivityRequests,
    });

    await pushActivity(page, {
      method: "postTaskStarted",
      content: "opening file",
      locale: "de",
    });
    await waitForRequests(page, 1);
    await pushActivity(page, {
      method: "postTaskStarted",
      content: "opening file again",
      locale: "en",
    });

    const requests = await waitForRequests(page, 2);
    expect(requests.map((request) => request.status)).toEqual([204, 204]);
    expect(requests.map((request) => request.files)).toEqual([
      ["opening file"],
      ["opening file again"],
    ]);
    expect(requests.flatMap((request) => request.activities)).toEqual([
      expect.objectContaining({
        type: "TASK_STARTED",
        appActivity: { type: "task-started", data: { locale: "de" } },
      }),
      expect.objectContaining({
        type: "TASK_STARTED",
        appActivity: { type: "task-started", data: { locale: "en" } },
      }),
    ]);
  });

  test("reports the start of the task on its own when the real app has loaded", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinAsStudent(browser, lesson, {
      prepare: recordActivityRequests,
    });

    const [request] = await waitForRequests(page, 1);

    expect(request.status).toBe(204);
    expect(request.activities).toEqual([
      expect.objectContaining({
        type: "TASK_STARTED",
        sessionId: lesson.sessionId,
        taskId: lesson.taskIds[0],
        appActivity: { type: "task-started", data: { locale: "en" } },
      }),
    ]);
    expect(request.files).toHaveLength(1);
    expect(request.files[0]).not.toBe("");
    await expect(saveError(page)).toBeHidden();
  });

  test("reports an action of the app with its name, its data and the file", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinAsStudent(browser, lesson, {
      stub: true,
      prepare: recordActivityRequests,
    });

    await pushActivity(page, {
      method: "postStudentAppActivity",
      content: "after create",
      action: "create",
      data: { blockId: "b1", nested: { x: 1 } },
    });

    const [request] = await waitForRequests(page, 1);
    expect(request.status).toBe(204);
    expect(request.files).toEqual(["after create"]);
    expect(request.activities).toEqual([
      expect.objectContaining({
        type: "TASK_APP_ACTIVITY",
        appActivity: {
          type: "create",
          data: { blockId: "b1", nested: { x: 1 } },
        },
      }),
    ]);
  });

  test("reports a block the student drags into the workspace of the real app", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinAsStudent(browser, lesson, {
      prepare: recordActivityRequests,
    });
    await waitForRequests(page, 1);

    await dragBlockIntoWorkspace(page);

    await expect
      .poll(async () =>
        (await sentRequests(page)).flatMap((request) =>
          request.activities.map((activity) => activity.appActivity?.type),
        ),
      )
      .toContain("create");
    const requests = await sentRequests(page);
    const created = requests.find((request) =>
      request.activities.some(
        (activity) => activity.appActivity?.type === "create",
      ),
    )!;
    expect(created.activities[0].type).toBe("TASK_APP_ACTIVITY");
    expect(created.activities[0].appActivity?.data).toEqual(
      expect.objectContaining({ blockType: "motion_movesteps" }),
    );
    expect(created.files[0]).not.toBe("");
    await expect
      .poll(async () => (await sentRequests(page)).map((r) => r.status))
      .not.toContain(null);
    await expect(saveError(page)).toBeHidden();
  });

  test("gives every kind of activity the ids of the session and the task of the page", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinAsStudent(browser, lesson, {
      stub: true,
      prepare: recordActivityRequests,
    });

    await run(page, "run");
    await waitForRequests(page, 1);
    await pushActivity(page, {
      method: "postTaskStarted",
      content: "start",
      locale: "en",
    });
    await waitForRequests(page, 2);
    await pushActivity(page, {
      method: "postStudentAppActivity",
      content: "change",
      action: "change",
      data: {},
    });

    const activities = (await waitForRequests(page, 3)).flatMap(
      (request) => request.activities,
    );
    expect(activities.map((activity) => activity.type)).toEqual([
      "TASK_RUN_SOLUTION",
      "TASK_STARTED",
      "TASK_APP_ACTIVITY",
    ]);
    for (const activity of activities) {
      expect(activity.sessionId).toBe(lesson.sessionId);
      expect(activity.taskId).toBe(lesson.taskIds[0]);
    }
  });

  test("stamps an activity with the client time of the moment it happened", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinAsStudent(browser, lesson, {
      stub: true,
      prepare: recordActivityRequests,
    });

    const before = await page.evaluate(() => Date.now());
    await run(page, "run 1");
    const after = await page.evaluate(() => Date.now());

    const [request] = await waitForRequests(page, 1);
    const { happenedAt } = request.activities[0];
    expect(happenedAt).toMatch(/^\d{4}-\d\d-\d\dT[\d:.]+Z$/);
    expect(new Date(happenedAt).getTime()).toBeGreaterThanOrEqual(before);
    expect(new Date(happenedAt).getTime()).toBeLessThanOrEqual(after);
  });

  test("numbers the activities of a page one after the other from one", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinAsStudent(browser, lesson, {
      stub: true,
      prepare: recordActivityRequests,
    });

    await run(page, "run");
    await waitForRequests(page, 1);
    await pushActivity(page, {
      method: "postTaskStarted",
      content: "start",
      locale: "en",
    });
    await waitForRequests(page, 2);
    await pushActivity(page, {
      method: "postStudentAppActivity",
      content: "change",
      action: "change",
      data: {},
    });

    const activities = (await waitForRequests(page, 3)).flatMap(
      (request) => request.activities,
    );
    expect(activities.map((activity) => activity.happenedAtCounter)).toEqual([
      1, 2, 3,
    ]);
  });

  test("stores the file of the latest activity as the latest solution of the student", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinAsStudent(browser, lesson, {
      stub: true,
      prepare: recordActivityRequests,
    });
    await run(page, "run 1");
    await waitForRequests(page, 1);
    await run(page, "run 2");
    await waitForRequests(page, 2);

    await page.reload();

    await expect.poll(() => storedBodies(page)).toEqual(["run 2"]);
  });

  test("reports only runs, starts and actions of the app: not a closing, not test results, not a submit", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinAsStudent(browser, lesson, {
      stub: true,
      prepare: recordActivityRequests,
    });

    await run(page, "run");
    await waitForRequests(page, 1);
    await pushActivity(page, {
      method: "postTaskStarted",
      content: "start",
      locale: "en",
    });
    await waitForRequests(page, 2);
    await pushActivity(page, {
      method: "postStudentAppActivity",
      content: "change",
      action: "change",
      data: {},
    });
    await waitForRequests(page, 3);
    expect((await submitAndWait(page, lesson)).status()).toBe(201);
    await page.evaluate(() => {
      (
        window as unknown as {
          next: { router: { push: (url: string) => void } };
        }
      ).next.router.push("/");
    });
    await expect(page).not.toHaveURL(/\/solve/);

    const types = (await waitForRequests(page, 3)).flatMap((request) =>
      request.activities.map((activity) => activity.type),
    );
    expect(types.sort()).toEqual([
      "TASK_APP_ACTIVITY",
      "TASK_RUN_SOLUTION",
      "TASK_STARTED",
    ]);
  });

  test("does not report an activity when a solution is submitted", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinAsStudent(browser, lesson, {
      stub: true,
      prepare: recordActivityRequests,
    });
    const started = await startedRequests(page);

    expect((await submitAndWait(page, lesson)).status()).toBe(201);

    expect(await startedRequests(page)).toBe(started);
  });
});
