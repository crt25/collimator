/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { APIRequestContext, Browser, Page } from "@playwright/test";
import { expect } from "../../helpers";
import {
  adminHeaders,
  at,
  isPost,
  joinAsStudent,
  Lesson,
  paths,
  pushFromApp,
  reloadStub,
} from "./solve-submit-helpers";
import { loadStubAppHtml } from "./solve-load-stub-app";
import { getSessionsControllerUpdateV0Url } from "@/api/collimator/generated/endpoints/sessions/sessions";
import { getTasksControllerDownloadOneV0Url } from "@/api/collimator/generated/endpoints/tasks/tasks";

export type StubPlan = {
  behaviour: Partial<
    Record<"loadTask" | "loadSubmission" | "setLocale", "error" | "ignore">
  >;
  /** only the next document follows the plan */
  once?: boolean;
};

export type AppEntry = {
  method: string;
  done: boolean;
  language?: string;
  task?: string;
  taskHash?: string;
  submission?: string;
};

export const routeStub = (page: Page) =>
  page.route("**/scratch/solve*", (route) =>
    route.fulfill({ contentType: "text/html", body: loadStubAppHtml }),
  );

/** Makes the first document of the app follow the plan. */
export const planFirstDocument = (page: Page, plan: StubPlan) =>
  page.addInitScript((value) => {
    if (
      window.location.pathname.endsWith("/scratch/solve") &&
      !window.sessionStorage.getItem("stubPlanned")
    ) {
      window.sessionStorage.setItem("stubPlanned", "yes");
      window.sessionStorage.setItem("stubPlan", value);
    }
  }, JSON.stringify(plan));

export const joinWithStub = (
  browser: Browser,
  lesson: Lesson,
  options: {
    waitForApp?: boolean;
    plan?: StubPlan;
    prepare?: (page: Page) => Promise<unknown>;
  } = {},
): Promise<Page> =>
  joinAsStudent(browser, lesson, {
    waitForApp: options.waitForApp,
    prepare: async (page) => {
      await routeStub(page);
      if (options.plan) {
        await planFirstDocument(page, options.plan);
      }
      await options.prepare?.(page);
    },
  });

const appFrame = (page: Page) => {
  const frame = page
    .frames()
    .find((candidate) => candidate.url().includes("/scratch/solve"));

  if (!frame) {
    throw new Error("the app frame is not available");
  }

  return frame;
};

type StubWindow = {
  stub: {
    documentId: string;
    behaviour: StubPlan["behaviour"];
    content: string;
    log: AppEntry[];
    send: (method: string, params: unknown) => void;
  };
};

export const documentId = (page: Page) =>
  appFrame(page).evaluate(
    () => (window as unknown as StubWindow).stub.documentId,
  );

/** What the current document of the app has received. */
export const appLog = (page: Page): Promise<AppEntry[]> =>
  appFrame(page).evaluate(() => (window as unknown as StubWindow).stub.log);

/** The tasks and solutions loaded into the current document of the app. */
export const appLoads = async (page: Page): Promise<AppEntry[]> =>
  (await appLog(page)).filter(
    (entry) =>
      entry.done &&
      (entry.method === "loadTask" || entry.method === "loadSubmission"),
  );

/** `method` or `method:solution`, in the order the app received them. */
export const loadSummary = async (page: Page): Promise<string[]> =>
  (await appLoads(page)).map((entry) =>
    entry.submission === undefined
      ? entry.method
      : `${entry.method}:${entry.submission}`,
  );

export const expectLoads = (page: Page, expected: string[]) =>
  expect.poll(() => loadSummary(page)).toEqual(expected);

export const setBehaviour = (page: Page, behaviour: StubPlan["behaviour"]) =>
  appFrame(page).evaluate((value) => {
    (window as unknown as StubWindow).stub.behaviour = value;
  }, behaviour);

export const setContent = (page: Page, content: string) =>
  appFrame(page).evaluate((value) => {
    (window as unknown as StubWindow).stub.content = value;
  }, content);

/** Makes the documents loaded from now on follow the plan. */
export const planNextDocuments = (page: Page, plan: StubPlan) =>
  appFrame(page).evaluate((value) => {
    window.sessionStorage.setItem("stubPlan", value);
  }, JSON.stringify(plan));

export const sendFromApp = (page: Page, method: string, params: unknown) =>
  appFrame(page).evaluate(
    ([name, value]) => {
      (window as unknown as StubWindow).stub.send(name as string, value);
    },
    [method, params] as const,
  );

/** Reloads the app and waits for its new document. */
export const reloadApp = async (page: Page) => {
  const previous = await documentId(page);
  await reloadStub(page);

  await expect(async () => {
    const current = await documentId(page);
    expect(current).not.toBe(previous);
  }).toPass();
};

/** Sends work from the app, as its auto-save does, and waits for the answer. */
export const pushWork = async (
  page: Page,
  lesson: Lesson,
  content: string,
  taskId?: number,
) => {
  const response = page.waitForResponse(isPost(paths(lesson, taskId).submit));
  await pushFromApp(page, { method: "postTaskSolution", content });

  return (await response).status();
};

/** Stores a solution of the student, then opens the page afresh. */
export const storeAndReload = async (
  page: Page,
  lesson: Lesson,
  ...contents: string[]
) => {
  for (const content of contents) {
    expect(await pushWork(page, lesson, content)).toBe(201);
  }

  await page.reload();
  await expect
    .poll(() => loadSummary(page).catch(() => []))
    .not.toHaveLength(0);
};

export const countRequests = (page: Page, path: string) => {
  const counter = { count: 0 };
  page.on("request", (request) => {
    if (
      request.method() === "GET" &&
      new URL(request.url()).pathname === path
    ) {
      counter.count++;
    }
  });

  return counter;
};

/** Holds every request to the path until it is released. */
export const holdRequests = async (page: Page, path: string) => {
  let release = (): void => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(at(path), async (route) => {
    await held;
    // leave the answer to the routes set before
    await route.fallback();
  });

  return { release };
};

export const taskFilePath = (taskId: number) =>
  getTasksControllerDownloadOneV0Url(taskId);

/** Gives every task a file of its own, so a load names the task it is for. */
export const markTaskFiles = async (page: Page, lesson: Lesson) => {
  for (const taskId of lesson.taskIds) {
    await page.route(at(taskFilePath(taskId)), (route) =>
      route.fulfill({
        contentType: "application/octet-stream",
        headers: { "Access-Control-Allow-Origin": "*" },
        body: `task file ${taskId}`,
      }),
    );
  }
};

/** Opens another task through the session menu and closes the menu again. */
export const switchToTask = async (
  page: Page,
  lesson: Lesson,
  taskId: number,
) => {
  await page.getByTestId("toggle-session-menu-button").click();
  await page.getByTestId(`task-${taskId}-title`).click();
  await page.waitForURL((url) => url.pathname === paths(lesson, taskId).solve);
  await page.getByTestId("close-session-menu-button").click();
  await expect(page.getByTestId("session-name")).toBeHidden();
};

/**
 * Comes back to the window until the lesson is requested. A focus shortly after
 * the last request is not followed by a new one.
 */
export const refocus = async (page: Page, lesson: Lesson) => {
  await expect(async () => {
    const response = page.waitForResponse(
      (candidate) =>
        candidate.request().method() === "GET" &&
        new URL(candidate.url()).pathname === paths(lesson).session,
      { timeout: 1000 },
    );
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await response;
  }).toPass();
};

/** The teacher renames the lesson. */
export const renameLesson = async (
  request: APIRequestContext,
  apiURL: string,
  lesson: Lesson,
) => {
  const response = await request.patch(
    `${apiURL}${getSessionsControllerUpdateV0Url(lesson.classId, lesson.sessionId)}`,
    {
      headers: adminHeaders(),
      data: {
        title: `renamed lesson ${Date.now()}`,
        description: "A description.",
        isAnonymous: true,
        taskIds: lesson.taskIds,
      },
    },
  );

  expect(response.ok()).toBe(true);
};

export const toasts = (page: Page) =>
  page.getByRole("button", { name: "Dismiss notification" });

export const chooseFrench = async (page: Page) => {
  await page.getByRole("button", { name: "English" }).click();
  await page.getByRole("menuitem", { name: "Français" }).click();
  await expect(page.getByRole("button", { name: "Français" })).toBeVisible();
};
