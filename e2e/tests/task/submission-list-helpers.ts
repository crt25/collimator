/* eslint-disable @typescript-eslint/explicit-function-return-type */
import {
  APIRequestContext,
  Browser,
  Locator,
  Page,
  Response,
} from "@playwright/test";
import { expect } from "../../helpers";
import { useAdminUser } from "../../authentication-helpers";
import { SessionListPageModel } from "../sessions/session-list-page-model";
import {
  createStoredClass,
  createStoredLesson,
  createStoredTasks,
} from "../sessions/session-form-fields-helpers";
import {
  adminHeaders,
  dismissConfirmation,
  Lesson,
  loadIntoApp,
  paths,
  setStub,
  StubTest,
  submitAndWait,
  submitButton,
} from "./solve-submit-helpers";
import {
  getSolutionsControllerFindCurrentAnalysesV0Url,
  getSolutionsControllerPatchStudentReferenceSolutionsV0Url,
} from "@/api/collimator/generated/endpoints/solutions/solutions";
import { getAuthenticationControllerLoginAnonymousStudentV0Url } from "@/api/collimator/generated/endpoints/authentication/authentication";

export const emptyText = "There are no students yet.";
export const cannotDecryptText = "Unable to decrypt identity";
export const removeLabel = "Remove all previously starred solutions";
export const removeToast = "Previously starred solutions removed.";
export const removeErrorToast =
  "There was an error removing previously starred solutions. Please try again!";

export const passing: StubTest = {
  identifier: "id-pass",
  name: "passes",
  contextName: "one",
};
export const failing: StubTest = {
  identifier: "id-fail",
  name: "fails",
  contextName: "two",
};

/** The address of the page under test. */
export const listPath = (lesson: Lesson, taskId = lesson.taskIds[0]) =>
  `/class/${lesson.classId}/session/${lesson.sessionId}/task/${taskId}/student`;

/** The address of the page of one student's solution. */
export const solutionPath = (
  lesson: Lesson,
  studentId: number,
  taskId = lesson.taskIds[0],
) => `${listPath(lesson, taskId)}/${studentId}`;

/** The anonymous students and nicknames the teacher page shows for them. */
export const studentIdOf = async (page: Page): Promise<number> => {
  const id = await page.evaluate(() => {
    const state = JSON.parse(localStorage.getItem("authenticationState")!);

    return state.studentId as number;
  });

  return id;
};

/** The nickname the student's own header shows: the teacher page uses the same. */
export const nicknameOf = async (page: Page): Promise<string> => {
  const text = await page
    .getByText(/^Student: \S+/)
    .first()
    .innerText();

  return text.replace(/^Student:\s*/, "").trim();
};

/** A teacher's page on the list of one task of the lesson. */
export const openList = async (
  page: Page,
  baseURL: string,
  lesson: Lesson,
  taskId = lesson.taskIds[0],
) => {
  await useAdminUser(page.context());
  await page.goto(`${baseURL}${listPath(lesson, taskId)}`);
};

export const progressList = (page: Page) =>
  page.getByTestId("task-instance-progress-list");

const escapeRegExp = (text: string) =>
  text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * The row of one student, found by the nickname the first cell starts with (the
 * text of a row has no space between its cells).
 */
export const rowOf = (page: Page, nickname: string): Locator =>
  progressList(page)
    .getByRole("row")
    .filter({
      has: page
        .getByRole("cell")
        .filter({ hasText: new RegExp(`^${escapeRegExp(nickname)}(\\s|$)`) }),
    });

export const bodyRows = (page: Page): Locator =>
  progressList(page).locator("tbody tr");

export const nameCell = (row: Locator) => row.getByRole("cell").nth(0);
export const progressCell = (row: Locator) => row.getByRole("cell").nth(1);
export const currentCell = (row: Locator) => row.getByRole("cell").nth(2);
export const previousCell = (row: Locator) => row.getByRole("cell").nth(3);

/** The star of the current version: the only button of its cell. */
export const starButton = (row: Locator) =>
  currentCell(row).getByRole("button");

export const removeButton = (row: Locator) =>
  previousCell(row).getByRole("button", { name: removeLabel });

export const detailsButton = (page: Page, studentId: number) =>
  page.getByTestId(`class-${studentId}-details-button`);

export const confirmationModal = (page: Page) =>
  page.getByTestId("confirmation-modal");

/**
 * Stores one submission of a student with the stub app: the tests are the ones
 * the stub reports, the file is made unique.
 */
export const submitStub = async (
  page: Page,
  lesson: Lesson,
  options: {
    passed?: StubTest[];
    failed?: StubTest[];
    taskId?: number;
    content?: string;
  } = {},
): Promise<Response> => {
  const { passed = [], failed = [], taskId, content } = options;
  await setStub(page, {
    passedTests: passed,
    failedTests: failed,
    content: content ?? `stub solution ${Date.now()} ${Math.random()}`,
  });

  const response = await submitAndWait(page, lesson, taskId);
  // the button keeps the result for a moment: seeing it tells when it is ready
  await expect(
    submitButton(page).locator("[data-testid$='-icon']"),
  ).toBeVisible();

  return response;
};

/**
 * Submits a solution file with the real app of a student, so the backend
 * analyses it afterwards. Returns what the backend stored.
 */
export const submitRealSolution = async (
  page: Page,
  lesson: Lesson,
  solution: Buffer,
  taskId?: number,
): Promise<{ studentId: number; hash: string }> => {
  await loadIntoApp(page, solution);
  const upload = await (await submitAndWait(page, lesson, taskId)).json();
  await expect(
    submitButton(page).locator("[data-testid$='-icon']"),
  ).toBeVisible();

  return { studentId: upload.studentId, hash: upload.solution.hash };
};

/**
 * Lets the submit button take the next click and clears the confirmation: the
 * button ignores clicks while it shows the result, and a confirmation covers it.
 */
export const readyForNextSubmit = async (page: Page) => {
  await expect(
    submitButton(page).locator("[data-testid$='-icon']"),
  ).toHaveCount(0);
  const close = page.getByRole("button", { name: "Dismiss notification" });
  if ((await close.count()) > 0) {
    await dismissConfirmation(page);
  }
};

/** Opens another task of the lesson in the student's page. */
export const goToTask = async (
  page: Page,
  baseURL: string,
  lesson: Lesson,
  taskId: number,
) => {
  await page.goto(`${baseURL}${paths(lesson, taskId).solve}`);
  await page.waitForFunction(() =>
    (window as unknown as { appMessages: string[] }).appMessages.some(
      (method) => method === "loadTask" || method === "loadSubmission",
    ),
  );
};

export type StoredAnalysis = {
  studentId: number;
  solutionHash: string;
  isLatest: boolean;
  isReferenceSolution: boolean;
};

/** The analyses of the task, as the backend answers the teacher's page. */
export const readAnalyses = (
  page: Page,
  lesson: Lesson,
  taskId = lesson.taskIds[0],
): Promise<StoredAnalysis[]> =>
  page.evaluate(
    async ({ url }) => {
      const state = JSON.parse(localStorage.getItem("authenticationState")!);
      const response = await fetch(url, {
        headers: { Authorization: `Bearer ${state.authenticationToken}` },
      });

      if (response.status !== 200) {
        return [];
      }

      const body = (await response.json()) as {
        studentAnalyses: StoredAnalysis[];
      };

      return body.studentAnalyses;
    },
    {
      url: getSolutionsControllerFindCurrentAnalysesV0Url(
        lesson.classId,
        lesson.sessionId,
        taskId,
      ),
    },
  );

/**
 * Waits until the backend has analysed the solution with this hash as the
 * latest one of the student: the analysis is made after the upload.
 */
export const waitForAnalysis = (
  page: Page,
  lesson: Lesson,
  studentId: number,
  solutionHash: string,
  taskId = lesson.taskIds[0],
) =>
  expect
    .poll(
      async () =>
        (await readAnalyses(page, lesson, taskId)).some(
          (analysis) =>
            analysis.studentId === studentId &&
            analysis.solutionHash === solutionHash &&
            analysis.isLatest,
        ),
      {
        message: "the backend did not analyse the solution",
        timeout: 30_000,
      },
    )
    .toBe(true);

export const referencePath = (
  lesson: Lesson,
  studentId: number,
  taskId = lesson.taskIds[0],
) =>
  getSolutionsControllerPatchStudentReferenceSolutionsV0Url(
    lesson.classId,
    lesson.sessionId,
    taskId,
    studentId,
  );

/** Stars or unstars solutions of a student through the API, as the teacher. */
export const patchReference = async (
  request: APIRequestContext,
  apiURL: string,
  lesson: Lesson,
  studentId: number,
  solutionHashes: string[],
  isReference: boolean,
) => {
  const response = await request.patch(
    `${apiURL}${referencePath(lesson, studentId)}`,
    {
      headers: adminHeaders(),
      data: { isReference, solutionHashes },
    },
  );
  expect(response.ok()).toBe(true);
};

/** Counts the requests which leave the page for a method and a path. */
export const countRequestsTo = (page: Page, method: string, path: string) => {
  const counter = { count: 0, bodies: [] as unknown[] };
  page.on("request", (request) => {
    if (
      request.method() === method &&
      new URL(request.url()).pathname === path
    ) {
      counter.count++;
      counter.bodies.push(request.postDataJSON());
    }
  });

  return counter;
};

/**
 * A student with a stored submission, made through the API without a browser:
 * a new anonymous login, then the upload of a file with the given tests.
 */
export const submitThroughApi = async (
  request: APIRequestContext,
  apiURL: string,
  lesson: Lesson,
  options: { passed?: boolean; taskId?: number } = {},
): Promise<number> => {
  const { passed = true, taskId = lesson.taskIds[0] } = options;
  const login = await request.post(
    `${apiURL}${getAuthenticationControllerLoginAnonymousStudentV0Url()}`,
    { data: { classId: lesson.classId, sessionId: lesson.sessionId } },
  );
  expect(login.ok()).toBe(true);
  const { authenticationToken, studentId } = await login.json();

  const form = new FormData();
  form.append(
    "tests",
    JSON.stringify([
      { identifier: "id-api", name: "api test", contextName: "api", passed },
    ]),
  );
  form.append(
    "file",
    new Blob([`api solution ${studentId}`], { type: "application/json" }),
    "solution.json",
  );
  form.append("happenedAt", new Date().toISOString());

  const upload = await fetch(`${apiURL}${paths(lesson, taskId).submit}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${authenticationToken}` },
    body: form,
  });
  expect(upload.status, await upload.text()).toBe(201);

  return studentId as number;
};

/**
 * A lesson of its own, made through the API: a class, two tasks and a lesson
 * with them, in this order. Tests which need exact lists or many students use
 * one each, so they do not depend on each other.
 */
export const freshLesson = async (
  browser: Browser,
  baseUrl: string,
  request: APIRequestContext,
  apiURL: string,
  options: { isAnonymous?: boolean } = {},
): Promise<Lesson> => {
  const suffix = `${Date.now()} ${Math.random().toString(36).slice(2, 6)}`;
  const classId = await createStoredClass(
    request,
    apiURL,
    `list class ${suffix}`,
  );
  const taskIds = await createStoredTasks(request, apiURL, [
    `list task 1 ${suffix}`,
    `list task 2 ${suffix}`,
  ]);
  const { sessionId } = await createStoredLesson(request, apiURL, {
    classId,
    title: `list lesson ${suffix}`,
    taskIds,
    isAnonymous: options.isAnonymous ?? true,
  });

  return {
    classId,
    sessionId,
    taskIds,
    link: await joinLink(browser, baseUrl, classId, sessionId),
  };
};

// The address of the join page differs between lessons only by the ids: the
// key is that of the teacher. It is read once, from the share button of the
// first lesson (the clipboard of a browser is slow and can hang), per address.
const joinKeys = new Map<string, Promise<string>>();

const joinLink = async (
  browser: Browser,
  baseUrl: string,
  classId: number,
  sessionId: number,
): Promise<string> => {
  let key = joinKeys.get(baseUrl);
  if (!key) {
    key = (async () => {
      const context = await browser.newContext();
      try {
        await useAdminUser(context);
        const page = await context.newPage();
        await page.goto(`${baseUrl}/class/${classId}/session`);
        const list = await SessionListPageModel.create(page);
        await page.bringToFront();
        const link = await list.getSessionLink(sessionId);

        return new URL(link).searchParams.get("key")!;
      } finally {
        await context.close();
      }
    })();
    key.catch(() => joinKeys.delete(baseUrl));
    joinKeys.set(baseUrl, key);
  }

  return `${baseUrl}/class/${classId}/session/${sessionId}/join?key=${await key}`;
};

let namedLesson: { key: string; lesson: Promise<Lesson> } | null = null;

/** One lesson which is not anonymous per spec file and project. */
export const getNamedLesson = (
  browser: Browser,
  baseUrl: string,
  request: APIRequestContext,
  apiURL: string,
  testInfo: { file: string; project: { name: string } },
): Promise<Lesson> => {
  const key = `${testInfo.project.name} ${testInfo.file}`;
  if (namedLesson?.key !== key) {
    namedLesson = {
      key,
      lesson: freshLesson(browser, baseUrl, request, apiURL, {
        isAnonymous: false,
      }),
    };
  }

  return namedLesson.lesson;
};

/** The row of the student with this id: the one with its details button. */
export const rowOfId = (page: Page, studentId: number): Locator =>
  progressList(page)
    .getByRole("row")
    .filter({ has: detailsButton(page, studentId) });

/**
 * Tells the page that the window has the focus again until the locator shows:
 * the data library asks again at most once in a few seconds.
 */
export const refocusUntilVisible = async (page: Page, locator: Locator) => {
  await expect(async () => {
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(locator).toBeVisible({ timeout: 1500 });
  }, "the page did not show the new data after the window got the focus").toPass(
    {
      intervals: [500, 1000],
      timeout: 25_000,
    },
  );
};

export { expect };
