/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { Page } from "@playwright/test";
import { expect, test } from "../../helpers";
import {
  at,
  closeStudents,
  failRequests,
  getLesson,
  joinAsStudent,
  Lesson,
  paths,
  saveError,
} from "./solve-submit-helpers";
import {
  dispatchOnline,
  dropRequests,
  recordActivityRequests,
  run,
  startedRequests,
  switchToTask,
  waitForRequests,
} from "./student-activity-tracking-helpers";

const joinRecording = (
  browser: Parameters<typeof joinAsStudent>[0],
  lesson: Lesson,
) =>
  joinAsStudent(browser, lesson, {
    stub: true,
    prepare: recordActivityRequests,
  });

const leaveSolvePage = async (page: Page) => {
  await page.evaluate(() => {
    (
      window as unknown as {
        next: { router: { push: (url: string) => void } };
      }
    ).next.router.push("/");
  });
  await expect(page).not.toHaveURL(/\/solve/);
};

test.describe("activities which could not be sent are kept and sent again", () => {
  test.afterEach(async () => {
    await closeStudents();
  });

  test("sends the activity of a failed send first, then the new one, in one request", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinRecording(browser, lesson);
    const restore = await failRequests(page, paths(lesson).activity, 500);

    await run(page, "A");
    await waitForRequests(page, 1);
    await expect(saveError(page)).toBeVisible();
    await restore();
    await run(page, "B");

    const [failed, replay] = await waitForRequests(page, 2);
    expect(failed.status).toBe(500);
    expect(replay.status).toBe(204);
    expect(replay.files).toEqual(["A", "B"]);
    expect(replay.activities.map((a) => a.type)).toEqual([
      "TASK_RUN_SOLUTION",
      "TASK_RUN_SOLUTION",
    ]);
    await expect(saveError(page)).toBeHidden();
  });

  test("keeps counting after a failed send and drops the kept activity once it went through", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinRecording(browser, lesson);
    const restore = await failRequests(page, paths(lesson).activity, 500);

    await run(page, "A");
    await waitForRequests(page, 1);
    await restore();
    await run(page, "B");
    await waitForRequests(page, 2);
    await run(page, "C");

    const requests = await waitForRequests(page, 3);
    expect(requests[1].activities.map((a) => a.happenedAtCounter)).toEqual([
      1, 2,
    ]);
    // nothing is sent twice after a send went through
    expect(requests[2].files).toEqual(["C"]);
    expect(requests[2].activities.map((a) => a.happenedAtCounter)).toEqual([3]);
  });

  test("sends all kept activities together, in order, after several failed sends", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinRecording(browser, lesson);
    const restore = await failRequests(page, paths(lesson).activity, 500);

    await run(page, "A");
    await waitForRequests(page, 1);
    await run(page, "B");
    await waitForRequests(page, 2);
    await restore();
    await run(page, "C");

    const requests = await waitForRequests(page, 3);
    expect(requests.map((request) => request.files)).toEqual([
      ["A"],
      ["A", "B"],
      ["A", "B", "C"],
    ]);
    expect(requests.map((request) => request.status)).toEqual([500, 500, 204]);
    expect(requests[2].activities.map((a) => a.happenedAtCounter)).toEqual([
      1, 2, 3,
    ]);
  });

  test("keeps the time of an activity when it is sent again", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinRecording(browser, lesson);
    const restore = await failRequests(page, paths(lesson).activity, 500);

    await run(page, "A");
    await waitForRequests(page, 1);
    await restore();
    await run(page, "B");

    const [failed, replay] = await waitForRequests(page, 2);
    expect(replay.activities[0].happenedAt).toBe(
      failed.activities[0].happenedAt,
    );
    expect(
      new Date(replay.activities[1].happenedAt).getTime(),
    ).toBeGreaterThanOrEqual(
      new Date(replay.activities[0].happenedAt).getTime(),
    );
  });

  test("keeps an activity when the network drops and warns the student", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinRecording(browser, lesson);
    const restore = await dropRequests(page, lesson);

    await run(page, "A");

    const [dropped] = await waitForRequests(page, 1);
    expect(dropped.status).toBe(0);
    await expect(saveError(page)).toBeVisible();
    await restore();
    await run(page, "B");
    const requests = await waitForRequests(page, 2);
    expect(requests[1].files).toEqual(["A", "B"]);
    await expect(saveError(page)).toBeHidden();
  });

  test("sends the kept activities by itself when the device is back online", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinRecording(browser, lesson);

    await page.context().setOffline(true);
    await run(page, "A");
    await waitForRequests(page, 1);
    await expect(saveError(page)).toBeVisible();
    await page.context().setOffline(false);

    const requests = await waitForRequests(page, 2);
    expect(requests.map((request) => request.status)).toEqual([0, 204]);
    expect(requests[1].files).toEqual(["A"]);
    await expect(saveError(page)).toBeHidden();
  });

  test("sends nothing when the device is back online and nothing is kept", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinRecording(browser, lesson);
    await run(page, "A");
    await waitForRequests(page, 1);

    expect(await dispatchOnline(page)).toBe(0);

    await run(page, "B");
    const requests = await waitForRequests(page, 2);
    expect(requests).toHaveLength(2);
    expect(requests[1].files).toEqual(["B"]);
  });

  test("keeps the activities and the warning when the replay fails again", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinRecording(browser, lesson);
    const restore = await failRequests(page, paths(lesson).activity, 500);
    await run(page, "A");
    await waitForRequests(page, 1);

    expect(await dispatchOnline(page)).toBe(1);

    const failedAgain = await waitForRequests(page, 2);
    expect(failedAgain[1].files).toEqual(["A"]);
    expect(failedAgain[1].status).toBe(500);
    await expect(saveError(page)).toBeVisible();
    await restore();
    await run(page, "B");
    const requests = await waitForRequests(page, 3);
    expect(requests[2].files).toEqual(["A", "B"]);
    await expect(saveError(page)).toBeHidden();
  });

  test("removes the warning when the replay on coming online succeeds", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinRecording(browser, lesson);
    const restore = await failRequests(page, paths(lesson).activity, 500);
    await run(page, "A");
    await waitForRequests(page, 1);
    await expect(saveError(page)).toBeVisible();
    await restore();

    expect(await dispatchOnline(page)).toBe(1);

    const requests = await waitForRequests(page, 2);
    expect(requests[1].files).toEqual(["A"]);
    expect(requests[1].status).toBe(204);
    await expect(saveError(page)).toBeHidden();
  });

  test("loses an activity which is sent while the replay of the kept ones is on its way and fails", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinRecording(browser, lesson);
    const restoreFirst = await failRequests(page, paths(lesson).activity, 500);
    await run(page, "A");
    await waitForRequests(page, 1);
    await restoreFirst();

    // the first request from now on, the replay, waits until it is let go
    let calls = 0;
    let letGo = (): void => {};
    const gate = new Promise<void>((resolve) => (letGo = resolve));
    const matches = at(paths(lesson).activity);
    await page.route(matches, async (route) => {
      calls++;
      if (calls === 1) {
        await gate;
      }
      await route.fulfill({
        status: 500,
        contentType: "application/json",
        headers: { "Access-Control-Allow-Origin": "*" },
        body: JSON.stringify({ message: "refused by the test" }),
      });
    });
    expect(await dispatchOnline(page)).toBe(1);
    await run(page, "B");
    await waitForRequests(page, 2);
    letGo();
    await waitForRequests(page, 3);
    await page.unroute(matches);

    await run(page, "C");

    const requests = await waitForRequests(page, 4);
    const files = requests[3].files;
    expect(requests[3].status).toBe(204);
    expect(files[0]).toBe("A");
    expect(files.at(-1)).toBe("C");
    // known defect: B went out while the replay was on its way, failed, and is
    // forgotten once the replay fails and puts back its own batch
    expect(() => expect(files).toEqual(["A", "B", "C"])).toThrow();
  });

  test("sends the activities kept in one task together with the next one of another task", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinRecording(browser, lesson);
    const restore = await failRequests(page, paths(lesson).activity, 500);
    await run(page, "A in task 1");
    await waitForRequests(page, 1);
    await restore();

    await switchToTask(page, lesson, lesson.taskIds[1]);
    await run(page, "B in task 2");

    const requests = await waitForRequests(page, 2);
    expect(requests[1].status).toBe(204);
    expect(requests[1].files).toEqual(["A in task 1", "B in task 2"]);
    expect(requests[1].activities.map((a) => a.taskId)).toEqual([
      lesson.taskIds[0],
      lesson.taskIds[1],
    ]);
    // one count over both tasks
    expect(requests[1].activities.map((a) => a.happenedAtCounter)).toEqual([
      1, 2,
    ]);
  });

  test("forgets the kept activities when the page is loaded again", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinRecording(browser, lesson);
    const restore = await failRequests(page, paths(lesson).activity, 500);
    await run(page, "A");
    await waitForRequests(page, 1);
    await restore();

    await page.reload();
    await page.waitForFunction(() =>
      (window as unknown as { appMessages: string[] }).appMessages.some(
        (method) => method === "loadTask" || method === "loadSubmission",
      ),
    );
    await run(page, "B");

    const requests = await waitForRequests(page, 1);
    expect(requests).toHaveLength(1);
    expect(requests[0].files).toEqual(["B"]);
    expect(requests[0].activities.map((a) => a.happenedAtCounter)).toEqual([1]);
  });

  test("does not send kept activities when the device comes online after the student has left the page", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinRecording(browser, lesson);
    await failRequests(page, paths(lesson).activity, 500);
    await run(page, "A");
    await waitForRequests(page, 1);
    // the control: on the page, coming online sends the kept activity
    expect(await dispatchOnline(page)).toBe(1);
    await waitForRequests(page, 2);
    const started = await startedRequests(page);

    await leaveSolvePage(page);

    expect(await dispatchOnline(page)).toBe(0);
    expect(await startedRequests(page)).toBe(started);
  });

  for (const status of [400, 403, 409]) {
    test(`keeps an activity the server refused with ${status} and sends it again with every later one`, async ({
      browser,
      baseURL,
    }, testInfo) => {
      const lesson = await getLesson(browser, baseURL!, testInfo);
      const page = await joinRecording(browser, lesson);
      const restore = await failRequests(page, paths(lesson).activity, status);

      await run(page, "A");
      await waitForRequests(page, 1);
      await run(page, "B");
      await waitForRequests(page, 2);
      await run(page, "C");

      const requests = await waitForRequests(page, 3);
      expect(requests.map((request) => request.status)).toEqual([
        status,
        status,
        status,
      ]);
      expect(requests.map((request) => request.files)).toEqual([
        ["A"],
        ["A", "B"],
        ["A", "B", "C"],
      ]);
      await expect(saveError(page)).toBeVisible();
      await restore();
      await run(page, "D");
      const last = (await waitForRequests(page, 4))[3];
      expect(last.files).toEqual(["A", "B", "C", "D"]);
      expect(last.status).toBe(204);
      await expect(saveError(page)).toBeHidden();
    });
  }

  test("signs the student out when the login is no longer accepted by the tracking", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinRecording(browser, lesson);
    await failRequests(page, paths(lesson).activity, 401);
    const signOut = page.waitForRequest(
      (r) => new URL(r.url()).pathname.replace(/\/$/, "") === "/logout",
    );

    await run(page, "A");

    await signOut;
    await expect(page).not.toHaveURL(/\/solve/);
  });

  test("raises an error of the page for every send which fails (known quirk)", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinRecording(browser, lesson);
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await failRequests(page, paths(lesson).activity, 500);

    await run(page, "A");

    await waitForRequests(page, 1);
    await expect(saveError(page)).toBeVisible();
    // nobody handles the rejection of the failed send
    await expect.poll(() => errors.length).toBeGreaterThan(0);
  });

  test("accepts an activity from a device clock which is ten minutes ahead, while a submit from it is refused (known quirk)", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinRecording(browser, lesson);
    await page.clock.setSystemTime(Date.now() + 10 * 60 * 1000);

    await run(page, "A");

    const [request] = await waitForRequests(page, 1);
    expect(request.status).toBe(204);
  });
});
