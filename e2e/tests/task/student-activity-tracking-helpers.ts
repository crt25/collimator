/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { Page } from "@playwright/test";
import { expect } from "../../helpers";
import { ScratchEditorFramePageModel } from "./scratch-editor-frame-page-model";
import { Lesson, paths } from "./solve-submit-helpers";

export type SentActivity = {
  type: string;
  sessionId: number;
  taskId: number;
  appActivity: { type: string; data: Record<string, unknown> } | null;
  happenedAt: string;
  happenedAtCounter: number;
};

export type SentRequest = {
  activities: SentActivity[];
  // the text of each uploaded file, in the order of the upload
  files: string[];
  // null while the request is in flight, 0 when it never got an answer
  status: number | null;
};

/**
 * Records the content and the outcome of every request that reports student
 * activity. Pass it to `joinAsStudent` as `prepare`.
 */
export const recordActivityRequests = async (page: Page) => {
  await page.addInitScript(() => {
    const target = window as unknown as {
      sentActivities: SentRequest[];
      activityFetchStarts: number;
      storedBodies: string[];
    };
    target.sentActivities = [];
    target.activityFetchStarts = 0;
    target.storedBodies = [];
    const original = window.fetch.bind(window);

    window.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url =
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.href
            : input.url;

      if (url.includes("/solutions/student/latest")) {
        const response = await original(input, init);
        target.storedBodies.push(await response.clone().text());

        return response;
      }

      if (!url.includes("/student-activity")) {
        return original(input, init);
      }

      target.activityFetchStarts++;

      const form =
        input instanceof Request
          ? await input.clone().formData()
          : (init?.body as FormData);
      const entry: SentRequest = {
        activities: JSON.parse(String(form.get("activities"))),
        files: await Promise.all(
          form.getAll("solutions").map((file) => (file as File).text()),
        ),
        status: null,
      };
      target.sentActivities.push(entry);

      try {
        const response = await original(input, init);
        entry.status = response.status;

        return response;
      } catch (error) {
        entry.status = 0;
        throw error;
      }
    }) as typeof fetch;
  });
};

export const sentRequests = (page: Page): Promise<SentRequest[]> =>
  page.evaluate(
    () =>
      (window as unknown as { sentActivities: SentRequest[] }).sentActivities,
  );

/** Waits until `count` requests have an outcome and returns all requests. */
export const waitForRequests = async (page: Page, count: number) => {
  await expect
    .poll(
      async () =>
        (await sentRequests(page)).filter((sent) => sent.status !== null)
          .length,
    )
    .toBeGreaterThanOrEqual(count);

  return sentRequests(page);
};

const stubFrame = (page: Page) => {
  const frame = page
    .frames()
    .find((candidate) => candidate.url().includes("/scratch/solve"));

  if (!frame) {
    throw new Error("the app frame is not available");
  }

  return frame;
};

export type AppActivityMessage =
  | { method: "postTaskStarted"; content: string; locale: string }
  | { method: "postSolutionRun"; content: string }
  | {
      method: "postStudentAppActivity";
      content: string;
      action: string;
      data: Record<string, unknown>;
    };

/** Pushes one of the three activity messages from the app to the platform. */
export const pushActivity = (page: Page, message: AppActivityMessage) =>
  stubFrame(page).evaluate((toSend) => {
    const { stub } = window as unknown as {
      stub: { send: (method: string, params: unknown) => void };
    };
    const blob = new Blob([toSend.content], { type: "application/json" });

    if (toSend.method === "postTaskStarted") {
      stub.send(toSend.method, { solution: blob, locale: toSend.locale });
    } else if (toSend.method === "postStudentAppActivity") {
      stub.send(toSend.method, {
        action: toSend.action,
        data: toSend.data,
        solution: blob,
      });
    } else {
      stub.send(toSend.method, blob);
    }
  }, message);

export const run = (page: Page, content: string) =>
  pushActivity(page, { method: "postSolutionRun", content });

export const activityPath = (lesson: Lesson) => paths(lesson).activity;

/**
 * Fires the browser's online event and returns how many requests for activity
 * the page started while handling it (the handler starts them synchronously).
 */
export const dispatchOnline = (page: Page): Promise<number> =>
  page.evaluate(() => {
    const target = window as unknown as { activityFetchStarts: number };
    const before = target.activityFetchStarts;
    window.dispatchEvent(new Event("online"));

    return target.activityFetchStarts - before;
  });

/** The files the page was given as the latest stored solution. */
export const storedBodies = (page: Page): Promise<string[]> =>
  page.evaluate(
    () => (window as unknown as { storedBodies: string[] }).storedBodies,
  );

export const startedRequests = (page: Page): Promise<number> =>
  page.evaluate(
    () =>
      (window as unknown as { activityFetchStarts: number })
        .activityFetchStarts,
  );

/** Lets the network fail for the requests of the activity. */
export const dropRequests = async (page: Page, lesson: Lesson) => {
  const matches = (url: URL) => url.pathname === paths(lesson).activity;
  await page.route(matches, (route) => route.abort());

  return () => page.unroute(matches);
};

/** Moves to another task of the lesson through the menu of the session. */
export const switchToTask = async (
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

/** Drags the first block of the palette of the real app into its workspace. */
export const dragBlockIntoWorkspace = async (page: Page) => {
  const editor = await ScratchEditorFramePageModel.create(page);
  const block = editor.frame
    .locator(".blocklyFlyout g.blocklyDraggable")
    .filter({ hasText: "move" })
    .first();
  const box = (await block.boundingBox())!;

  await page.mouse.move(box.x + 85, box.y + 24);
  await page.mouse.down();
  await page.mouse.move(box.x + 200, box.y + 100, { steps: 10 });
  await page.mouse.move(450, 300, { steps: 10 });
  await page.mouse.up();
};
