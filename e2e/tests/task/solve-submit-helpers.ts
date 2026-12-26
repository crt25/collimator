/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { readFileSync } from "fs";
import {
  Browser,
  BrowserContext,
  Locator,
  Page,
  Response,
  TestInfo,
} from "@playwright/test";
import { expect } from "../../helpers";
import { adminFile, useAdminUser } from "../../authentication-helpers";
import { adminUser } from "../../setup/seeding/user";
import { createClass } from "../classes/class-management";
import { JoinAnonymousSessionPageModel } from "../sessions/join-anonymous-session-page-model";
import { SessionListPageModel } from "../sessions/session-list-page-model";
import { createSession } from "../sessions/session-management";
import { SolveTaskPageModel } from "../sessions/solve-task-page-model";
import checkXPositionWithAssertion from "../sessions/tasks/scratch/check-x-position-with-assertion";
import { createTask } from "./task-management";
import { stubAppHtml } from "./solve-submit-stub-app";
import { getSessionsControllerFindOneV0Url } from "@/api/collimator/generated/endpoints/sessions/sessions";
import {
  getSolutionsControllerCreateStudentSolutionV0Url,
  getSolutionsControllerDownloadLatestStudentSolutionV0Url,
  getSolutionsControllerFindAllStudentSolutionsV0Url,
} from "@/api/collimator/generated/endpoints/solutions/solutions";
import { getStudentActivityControllerTrackV0Url } from "@/api/collimator/generated/endpoints/student-activity/student-activity";

export const task = checkXPositionWithAssertion;

export const solvedToast = "Your successfully solved this task.";
export const submittedToast = "The solution was submitted successfully.";

const solveUrl = /\/class\/\d+\/session\/\d+\/task\/\d+\/solve/;

export type Lesson = {
  classId: number;
  sessionId: number;
  // in the order of the session: a joining student starts with the first one
  taskIds: number[];
  link: string;
};

export const createLesson = async (
  browser: Browser,
  baseUrl: string,
): Promise<Lesson> => {
  const context = await browser.newContext();

  try {
    await useAdminUser(context);
    const page = await context.newPage();
    const suffix = Date.now();

    const { id: classId } = await createClass(baseUrl, page, {
      name: `submit class ${suffix}`,
      teacherId: adminUser.id,
    });

    const createdTasks: number[] = [];
    for (const number of [1, 2]) {
      const { id } = await createTask(baseUrl, page, {
        title: `submit task ${number} ${suffix}`,
        description: "A description.",
        template: task,
      });
      createdTasks.push(id);
    }

    const { id: sessionId, taskIds } = await createSession(baseUrl, page, {
      classId,
      name: `submit session ${suffix}`,
      description: "A description.",
      taskIds: createdTasks,
      isAnonymous: true,
    });

    await page.goto(`${baseUrl}/class/${classId}/session`);
    const list = await SessionListPageModel.create(page);
    const link = await list.getSessionLink(sessionId);

    return { classId, sessionId, taskIds, link };
  } finally {
    await context.close();
  }
};

let cachedLesson: { file: string; lesson: Promise<Lesson> } | null = null;

/**
 * One lesson per spec file and worker. Every test joins it as a new student, so
 * tests do not see each other's submissions.
 */
export const getLesson = (
  browser: Browser,
  baseUrl: string,
  testInfo: TestInfo,
): Promise<Lesson> => {
  if (cachedLesson?.file !== testInfo.file) {
    cachedLesson = {
      file: testInfo.file,
      lesson: createLesson(browser, baseUrl),
    };
  }

  return cachedLesson.lesson;
};

export const paths = (lesson: Lesson, taskId = lesson.taskIds[0]) => ({
  submit: getSolutionsControllerCreateStudentSolutionV0Url(
    lesson.classId,
    lesson.sessionId,
    taskId,
  ),
  list: getSolutionsControllerFindAllStudentSolutionsV0Url(
    lesson.classId,
    lesson.sessionId,
    taskId,
  ),
  latest: getSolutionsControllerDownloadLatestStudentSolutionV0Url(
    lesson.classId,
    lesson.sessionId,
    taskId,
  ),
  session: getSessionsControllerFindOneV0Url(lesson.classId, lesson.sessionId),
  activity: getStudentActivityControllerTrackV0Url(),
  solve: `/class/${lesson.classId}/session/${lesson.sessionId}/task/${taskId}/solve`,
});

export const at = (path: string) => (url: URL) => url.pathname === path;

export const isPost = (path: string) => (response: Response) =>
  response.request().method() === "POST" &&
  new URL(response.url()).pathname === path;

/** Records the RPC messages the platform receives from the embedded app. */
const recordAppMessages = () => {
  const target = window as unknown as { appMessages: string[] };
  target.appMessages = [];
  window.addEventListener("message", (event) => {
    if (event.data?.method) {
      target.appMessages.push(event.data.method);
    }
  });
};

export const waitForAppReady = (page: Page) =>
  page.waitForFunction(() =>
    (window as unknown as { appMessages: string[] }).appMessages.some(
      (method) => method === "loadTask" || method === "loadSubmission",
    ),
  );

/** Counts the solution uploads which leave the page. */
export const countSubmissions = (page: Page) => {
  const counter = { count: 0 };
  page.on("request", (request) => {
    if (
      request.method() === "POST" &&
      new URL(request.url()).pathname.endsWith("/solutions/student")
    ) {
      counter.count++;
    }
  });

  return counter;
};

const openContexts: BrowserContext[] = [];

export const closeStudents = async () => {
  for (const context of openContexts.splice(0)) {
    await context.close();
  }
};

export const joinAsStudent = async (
  browser: Browser,
  lesson: Lesson,
  options: {
    stub?: boolean;
    waitForApp?: boolean;
    prepare?: (page: Page) => Promise<void>;
  } = {},
): Promise<Page> => {
  const { stub = false, waitForApp = true, prepare } = options;
  const context = await browser.newContext();
  openContexts.push(context);
  const page = await context.newPage();

  await page.addInitScript(recordAppMessages);

  if (stub) {
    await page.route("**/scratch/solve*", (route) =>
      route.fulfill({ contentType: "text/html", body: stubAppHtml }),
    );
  }

  await prepare?.(page);
  await page.goto(lesson.link);

  const joinPage = await JoinAnonymousSessionPageModel.create(page);

  // joining does nothing until the student is signed in, so try again
  await expect(async () => {
    if (!solveUrl.test(page.url())) {
      await joinPage.joinSession();
      await page.waitForURL(solveUrl, { timeout: 5000 });
    }
  }).toPass();

  if (waitForApp) {
    await waitForAppReady(page);
  }

  return page;
};

export const openAsAdmin = async (
  page: Page,
  baseUrl: string,
  lesson: Lesson,
  stub: boolean,
) => {
  await useAdminUser(page.context());
  await page.addInitScript(recordAppMessages);

  if (stub) {
    await page.route("**/scratch/solve*", (route) =>
      route.fulfill({ contentType: "text/html", body: stubAppHtml }),
    );
  }

  await page.goto(`${baseUrl}${paths(lesson).solve}`);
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

export type StubTest = {
  identifier: string;
  name: string;
  contextName: string;
};

export const setStub = (
  page: Page,
  settings: {
    behaviour?: "result" | "error" | "ignore";
    content?: string;
    passedTests?: StubTest[];
    failedTests?: StubTest[];
  },
) =>
  stubFrame(page).evaluate((values) => {
    Object.assign((window as unknown as { stub: object }).stub, values);
  }, settings);

export const stubRequests = (page: Page): Promise<string[]> =>
  stubFrame(page).evaluate(
    () => (window as unknown as { stub: { requests: string[] } }).stub.requests,
  );

export const reloadStub = (page: Page) =>
  stubFrame(page).evaluate(() => {
    window.location.reload();
  });

export const pushFromApp = (
  page: Page,
  message:
    | { method: "postSubmission"; content: string; passed: StubTest[] }
    | { method: "postTaskSolution"; content: string }
    | { method: "postSolutionRun"; content: string }
    | { method: "postMessage"; title: string },
) =>
  stubFrame(page).evaluate((toSend) => {
    const { stub } = window as unknown as {
      stub: { send: (method: string, params: unknown) => void };
    };

    if (toSend.method === "postMessage") {
      stub.send(toSend.method, {
        title: toSend.title,
        message: "",
        type: "info",
      });
      return;
    }

    const blob = new Blob([toSend.content], { type: "application/json" });

    if (toSend.method === "postSubmission") {
      stub.send(toSend.method, {
        file: blob,
        passedTests: toSend.passed,
        failedTests: [],
      });
    } else if (toSend.method === "postTaskSolution") {
      stub.send(toSend.method, { solution: blob });
    } else {
      stub.send(toSend.method, blob);
    }
  }, message);

/**
 * The incorrect solution moves the sprite to x = 10 while the assertion expects
 * another value. Changing the expected value and the name of the assertion
 * gives the variants the tests need.
 */
export const solutionWithAssertion = async ({
  expected = "50",
  name,
}: {
  expected?: string;
  name?: string;
}): Promise<Buffer> => {
  const project = JSON.parse(
    (await task.solutions.incorrect[0]()).toString("utf-8"),
  );

  for (const target of project.targets) {
    for (const block of Object.values<{
      opcode: string;
      inputs: Record<string, unknown>;
    }>(target.blocks)) {
      if (block.opcode === "operator_equals") {
        block.inputs.OPERAND2 = [1, [10, expected]];
      }
      if (block.opcode === "assertions_noop_assert" && name !== undefined) {
        block.inputs.NAME = [1, [10, name]];
      }
    }
  }

  return Buffer.from(JSON.stringify(project));
};

export const passingSolution = () => solutionWithAssertion({ expected: "10" });

/**
 * A confirmation covers the submit button and does not expire while the pointer
 * rests on it, so close it before clicking again.
 */
export const dismissConfirmation = async (page: Page) => {
  const close = page.getByRole("button", { name: "Dismiss notification" });
  await close.click();
  await expect(close).toHaveCount(0);
};

/** Loads a solution into the real app. */
export const loadIntoApp = (page: Page, solution: Buffer) =>
  SolveTaskPageModel.create(page).loadSolution(task, async () => solution);

export const submitButton = (page: Page) =>
  page.getByTestId("submit-solution-button");

export const saveError = (page: Page) => page.getByTestId("save-error-message");

/** The button stays locked while it shows the result of the last click. */
export const waitForButtonReset = async (page: Page) => {
  const icon = submitButton(page).getByTestId("success-icon");
  await expect(icon).toBeVisible();
  await expect(icon).toBeHidden();
};

/** Clicks submit and returns the response to the solution upload. */
export const submitAndWait = async (
  page: Page,
  lesson: Lesson,
  taskId?: number,
): Promise<Response> => {
  const response = page.waitForResponse(isPost(paths(lesson, taskId).submit));
  await submitButton(page).click();

  return response;
};

/**
 * Answers every request to the path with the given status. Returns a function
 * which lets the requests through again.
 */
export const failRequests = async (
  page: Page,
  path: string,
  status: number,
) => {
  const matches = at(path);
  await page.route(matches, (route) =>
    route.fulfill({
      status,
      contentType: "application/json",
      headers: { "Access-Control-Allow-Origin": "*" },
      body: JSON.stringify({ message: "refused by the test" }),
    }),
  );

  return () => page.unroute(matches);
};

export const failSubmissions = (page: Page, lesson: Lesson, status: number) =>
  failRequests(page, paths(lesson).submit, status);

/**
 * A toast pushed by the app after the action under test. Once it shows, the
 * platform has handled everything the app sent before.
 */
export const expectAppStillHandled = async (page: Page) => {
  await pushFromApp(page, { method: "postMessage", title: "marker toast" });
  await expect(page.getByText("marker toast")).toBeVisible();
};

/**
 * Toasts disappear on their own, so a retrying assertion would wait until a
 * wrong one is gone. This looks once: call it after something which shows that
 * the platform has handled the action.
 */
export const expectNotShown = async (locator: Locator) => {
  expect(await locator.count()).toBe(0);
};

export const expectNoConfirmation = async (page: Page) => {
  await expectNotShown(page.getByText(submittedToast));
  await expectNotShown(page.getByText(solvedToast));
};

export const adminHeaders = () => {
  const storage = JSON.parse(readFileSync(adminFile, "utf-8"));
  const state = JSON.parse(storage.authenticationState);

  return { Authorization: `Bearer ${state.authenticationToken}` };
};
