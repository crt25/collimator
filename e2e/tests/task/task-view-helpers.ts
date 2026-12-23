/* eslint-disable @typescript-eslint/explicit-function-return-type */
import {
  APIRequestContext,
  Frame,
  Locator,
  Page,
  TestInfo,
} from "@playwright/test";
import { expect } from "../../helpers";
import { createStoredTask, unique } from "./task-form-fields-helpers";
import { downloadPath, taskPath } from "./task-form-submit-helpers";
import { TaskListPageModel } from "./task-list-page-model";
import { viewStubAppHtml } from "./task-view-stub-app";

export const loadFailedText =
  "An error occurred while loading this content. Please try again later.";
export const unreachableText =
  "The server could not be reached. Please check your internet connection and try again.";
export const appFailedText = "Failed to load the app. Please try again later.";

export type ViewTask = { id: number; title: string; description: string };

const cache = new Map<string, Promise<ViewTask>>();

/** One stored task per spec file and worker; the tests only read it. */
export const getTask = (
  request: APIRequestContext,
  apiURL: string,
  testInfo: TestInfo,
): Promise<ViewTask> => {
  let task = cache.get(testInfo.file);

  if (!task) {
    const title = unique("view task");
    const description = `Description of ${title}`;
    task = createStoredTask(request, apiURL, { title, description }).then(
      (id) => ({ id, title, description }),
    );
    cache.set(testInfo.file, task);
  }

  return task;
};

export const viewPath = (taskId: number | string) => `/task/${taskId}/view`;

export type StubPlan = {
  behaviour: Partial<
    Record<
      "getHeight" | "loadTask" | "loadSubmission" | "setLocale",
      "error" | "ignore" | "hold"
    >
  >;
};

export type AppEntry = {
  method: string;
  done: boolean;
  language?: string;
  task?: string;
  taskHash?: string;
};

type StubWindow = {
  stub: {
    documentId: string;
    heightRequests: number;
    height: number;
    log: AppEntry[];
    releaseHeight: () => void;
    send: (method: string, params: unknown) => void;
  };
};

export const routeViewStub = (page: Page) =>
  page.route("**/scratch/solve*", (route) =>
    route.fulfill({ contentType: "text/html", body: viewStubAppHtml }),
  );

/** Makes the first document of the app follow the plan. */
export const planFirstDocument = (page: Page, plan: StubPlan) =>
  page.addInitScript(
    (value) => {
      if (
        window.location.pathname.endsWith("/scratch/solve") &&
        !window.sessionStorage.getItem("stubPlanned")
      ) {
        window.sessionStorage.setItem("stubPlanned", "yes");
        window.sessionStorage.setItem("stubPlan", value);
      }
    },
    JSON.stringify({ ...plan, once: true }),
  );

export const appFrame = (page: Page): Frame => {
  const frame = page
    .frames()
    .find((candidate) =>
      /\/scratch\/solve|crtMode=solve/.test(candidate.url()),
    );

  if (!frame) {
    throw new Error("the app frame is not available");
  }

  return frame;
};

export const documentId = (page: Page) =>
  appFrame(page).evaluate(
    () => (window as unknown as StubWindow).stub.documentId,
  );

export const appLog = (page: Page): Promise<AppEntry[]> =>
  appFrame(page).evaluate(() => (window as unknown as StubWindow).stub.log);

/** The log of the app, empty while no document of the app is there yet. */
const finishedEntries = async (page: Page): Promise<AppEntry[]> => {
  try {
    return (await appLog(page)).filter((entry) => entry.done);
  } catch {
    return [];
  }
};

/** The tasks loaded into the current document of the app. */
export const taskLoads = async (page: Page): Promise<AppEntry[]> =>
  (await finishedEntries(page)).filter((entry) => entry.method === "loadTask");

/** `method:language` of every finished request of the app, in order. */
export const requestSummary = async (page: Page): Promise<string[]> =>
  (await finishedEntries(page)).map((entry) =>
    entry.language ? `${entry.method}:${entry.language}` : entry.method,
  );

/** Goes to another page of the app and from there to the address, by the router. */
export const navigateInApp = async (
  page: Page,
  baseURL: string,
  address: string,
  beforePush?: () => void,
) => {
  await page.goto(`${baseURL}/task`);
  await TaskListPageModel.create(page);
  beforePush?.();
  await page.evaluate(
    (target) =>
      (
        window as unknown as {
          next: { router: { push: (url: string) => void } };
        }
      ).next.router.push(target),
    address,
  );
  await page.waitForURL((url) => url.pathname === address);
};

/** Releases the held height once the app has been asked for it. */
export const releaseHeight = async (page: Page) => {
  await expect
    .poll(async () => {
      try {
        return await appFrame(page).evaluate(
          () => (window as unknown as StubWindow).stub.heightRequests,
        );
      } catch {
        return 0;
      }
    })
    .toBeGreaterThan(0);
  await appFrame(page).evaluate(() =>
    (window as unknown as StubWindow).stub.releaseHeight(),
  );
};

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
  await appFrame(page).evaluate(() => window.location.reload());

  await expect(async () => {
    expect(await documentId(page)).not.toBe(previous);
  }).toPass();
};

/** Opens the page with the stub as the app. */
export const openWithStub = async (
  page: Page,
  baseURL: string,
  taskId: number | string,
  plan?: StubPlan,
) => {
  await routeViewStub(page);
  if (plan) {
    await planFirstDocument(page, plan);
  }
  await page.goto(`${baseURL}${viewPath(taskId)}`);
};

export const toasts = (page: Page) =>
  page.getByRole("button", { name: "Dismiss notification" });

export const spinner = (page: Page): Locator => page.getByRole("progressbar");
export const heading = (page: Page, text: string): Locator =>
  page
    .getByRole("paragraph")
    .filter({ hasText: new RegExp(`^${escape(text)}$`) });
export const breadcrumb = (page: Page): Locator =>
  page.getByRole("navigation", { name: "breadcrumb" });
export const tab = (page: Page, name: string): Locator =>
  page.getByRole("tab", { name, exact: true });

function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Rewrites one property of the task as the server answers it. */
export const rewriteTask = (
  page: Page,
  taskId: number,
  change: (task: Record<string, unknown>, request: number) => void,
) => {
  let requests = 0;

  return page.route(
    (url) => url.pathname === taskPath(taskId),
    async (route) => {
      if (route.request().method() !== "GET") {
        return route.fallback();
      }
      const response = await route.fetch();
      const body = await response.json();
      change(body, requests++);
      await route.fulfill({ response, json: body });
    },
  );
};

/** Serves these bytes as the task file; `bytes(n)` gets the number of the request. */
export const serveTaskFile = (
  page: Page,
  taskId: number,
  bytes: (request: number) => string,
) => {
  const counter = { count: 0 };

  return page
    .route(
      (url) => url.pathname === downloadPath(taskId),
      (route) =>
        route.fulfill({
          contentType: "application/octet-stream",
          headers: { "Access-Control-Allow-Origin": "*" },
          body: bytes(counter.count++),
        }),
    )
    .then(() => counter);
};

export const countGets = (page: Page, path: string) => {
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

/**
 * Comes back to the window until the path is requested again; a focus shortly
 * after the last request is not followed by a new one.
 */
export const refocus = async (page: Page, path: string) => {
  await expect(async () => {
    const response = page.waitForResponse(
      (candidate) =>
        candidate.request().method() === "GET" &&
        new URL(candidate.url()).pathname === path,
      { timeout: 1000 },
    );
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await response;
  }).toPass();
};

export const chooseFrench = async (page: Page) => {
  await page.getByRole("button", { name: "English" }).click();
  await page.getByRole("menuitem", { name: "Français" }).click();
  await expect(page.getByRole("button", { name: "Français" })).toBeVisible();
};

const pushedParams: Record<string, string> = {
  postMessage:
    "{ title: 'pushed title', message: 'pushed text', type: 'error' }",
  postTaskSolution: "{ solution: new Blob(['pushed work']) }",
  postSubmission:
    "{ file: new Blob(['pushed submission']), passedTests: [], failedTests: [] }",
};

/** The app pushes these messages and the platform has answered all of them. */
export const pushFromAppAndWait = (page: Page, methods: string[]) =>
  appFrame(page).evaluate(
    async ([names, params]) => {
      const { stub } = window as unknown as StubWindow;
      const answered = new Set<string>();
      const done = new Promise<void>((resolve) => {
        window.addEventListener("message", (event) => {
          const data = event.data;
          if (data && names.includes(data.method) && "result" in data) {
            answered.add(data.method);
            if (answered.size === names.length) {
              resolve();
            }
          }
        });
      });

      for (const name of names) {
        stub.send(name, new Function(`return (${params[name]})`)());
      }
      await done;
    },
    [methods, pushedParams] as const,
  );

/** Records which requests of the app the platform answered, and how. */
export const recordAnswers = (page: Page) =>
  page.addInitScript(() => {
    const target = window as unknown as { answers: string[] };
    target.answers = [];
    window.addEventListener("message", (event) => {
      const data = event.data;
      if (
        data?.jsonrpc &&
        data.method &&
        ("result" in data || "error" in data)
      ) {
        target.answers.push(
          `${data.method}:${"error" in data ? "error" : "ok"}`,
        );
      }
    });
  });

export const answers = (page: Page): Promise<string[]> =>
  page.evaluate(() => (window as unknown as { answers: string[] }).answers);

/** The title of the browser tab: the name of the product, then "Task" and the title. */
export const tabTitle = (title: string): RegExp =>
  new RegExp(`^\\S+ - Task - ${escape(title)}$`);
