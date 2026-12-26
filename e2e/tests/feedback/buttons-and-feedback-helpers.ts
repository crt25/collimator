/* eslint-disable @typescript-eslint/explicit-function-return-type */
import {
  APIRequestContext,
  Browser,
  BrowserContext,
  Locator,
  Page,
} from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { SessionListPageModel } from "../sessions/session-list-page-model";
import {
  createStoredTask,
  openCreateForm,
  unique,
} from "../task/task-form-fields-helpers";
import {
  createStoredClass,
  createStoredLesson,
} from "../sessions/session-form-fields-helpers";
import type { Lesson } from "../task/solve-submit-helpers";

export {
  BridgeApp,
  routeBridgeApp,
  appFrame,
} from "../task/embedded-app-bridge-helpers";
export { EditorDialogs } from "../task/task-editor-dialogs-helpers";
export { openCreateForm, unique };
export { holdRequests, failRequests } from "../task/task-form-submit-helpers";
export { holdAnswer, watchConsole } from "../robustness/data-loading-helpers";
export { freezeClock, passSeconds } from "../robustness/data-loading-helpers";
export { createStoredClass, createStoredLesson, createStoredTask };
export { shareButton, shareModal } from "../sessions/session-list-helpers";
export {
  closeStudents,
  getLesson,
  joinAsStudent,
  loadIntoApp,
  passingSolution,
  paths,
  submitAndWait,
} from "../task/solve-submit-helpers";

export const icons = ["loading-spinner", "success-icon", "failure-icon"];

/** The three markers a button shows while it works and after it has finished. */
export const spinnerIn = (button: Locator): Locator =>
  button.getByTestId("loading-spinner");
export const successIn = (button: Locator): Locator =>
  button.getByTestId("success-icon");
export const failureIn = (button: Locator): Locator =>
  button.getByTestId("failure-icon");

/**
 * Remembers every test id of the list which has been in the page at any moment,
 * also when it is gone again before the test can look. Register before the page
 * is loaded.
 */
export const watchTestIds = async (
  page: Page,
  ids: string[],
): Promise<{ seen: () => Promise<string[]> }> => {
  await page.addInitScript((watched) => {
    const target = window as unknown as { seenIds: Record<string, boolean> };
    target.seenIds = {};
    const look = () => {
      for (const id of watched) {
        if (document.querySelector(`[data-testid="${id}"]`)) {
          target.seenIds[id] = true;
        }
      }
    };
    new MutationObserver(look).observe(document, {
      subtree: true,
      childList: true,
    });
  }, ids);

  return {
    seen: () =>
      page.evaluate(() =>
        Object.keys(
          (window as unknown as { seenIds: Record<string, boolean> }).seenIds ??
            {},
        ),
      ),
  };
};

/** The color the browser draws the text of an element with. */
export const colorOf = (locator: Locator): Promise<string> =>
  locator.evaluate((element) => getComputedStyle(element).color);

/**
 * The alerts of the page. They carry no role (the one element with the role
 * "alert" of a page is the announcer of the router), so they are found by the
 * class of the component.
 */
export const alerts = (page: Page): Locator =>
  page.locator(".chakra-alert__root");

/**
 * A class with a lesson that anyone with the link can join, holding the given
 * number of tasks (the task of the solve specs), created through the API.
 */
export const makeLesson = async (
  browser: Browser,
  baseURL: string,
  request: APIRequestContext,
  apiURL: string,
  options: { tasks?: number; isAnonymous?: boolean } = {},
): Promise<Lesson> => {
  const stamp = unique("feedback");
  const classId = await createStoredClass(request, apiURL, `${stamp} class`);
  const taskIds: number[] = [];
  for (let index = 0; index < (options.tasks ?? 1); index++) {
    taskIds.push(
      await createStoredTask(request, apiURL, {
        title: `${stamp} task ${index}`,
        description: "A description.",
      }),
    );
  }
  const { sessionId } = await createStoredLesson(request, apiURL, {
    classId,
    title: `${stamp} lesson`,
    taskIds,
    isAnonymous: options.isAnonymous ?? true,
  });

  const context = await browser.newContext();
  try {
    await useAdminUser(context);
    const page = await context.newPage();
    await page.goto(`${baseURL}/class/${classId}/session`);
    const list = await SessionListPageModel.create(page);
    const link = await list.getSessionLink(sessionId);

    return { classId, sessionId, taskIds, link };
  } finally {
    await context.close();
  }
};

export { sessionPath } from "../robustness/data-loading-helpers";

/** The page of a student who has not joined yet, in a context of its own. */
export const openJoinLink = async (
  browser: Browser,
  link: string,
  prepare?: (page: Page) => Promise<void>,
): Promise<Page> => {
  const context = await browser.newContext();
  openStudentContexts.push(context);
  const page = await context.newPage();
  await prepare?.(page);
  await page.goto(link);

  return page;
};

const openStudentContexts: BrowserContext[] = [];

export const closeJoiners = async () => {
  for (const context of openStudentContexts.splice(0)) {
    await context.close();
  }
};

export {
  adminId,
  chooseTeacher,
  classesPath,
  countRequests,
  pristineHint,
  uniqueName,
  waitForCreate,
} from "../classes/class-create-helpers";
export { chooseFrench } from "../task/solve-load-helpers";
export { openDetail } from "../classes/class-update-helpers";
export { addReferenceSolution } from "../task/task-form-submit-helpers";

export { classPath } from "../robustness/data-loading-helpers";
export { bridgeStubHtml } from "../task/embedded-app-bridge-stub-app";

/**
 * Whether a text or a test id was in the page at any moment (also when it was
 * gone again before the test looked). Register before the page is loaded.
 */
export const watchPage = async (
  page: Page,
  needles: { texts?: string[]; roles?: string[] },
): Promise<{ seen: () => Promise<string[]> }> => {
  await page.addInitScript((watched) => {
    const target = window as unknown as { seenThings: Record<string, true> };
    target.seenThings = {};
    const look = () => {
      const text = document.body?.innerText ?? "";
      for (const needle of watched.texts ?? []) {
        if (text.includes(needle)) {
          target.seenThings[`text:${needle}`] = true;
        }
      }
      for (const role of watched.roles ?? []) {
        if (document.querySelector(`[role="${role}"]`)) {
          target.seenThings[`role:${role}`] = true;
        }
      }
    };
    new MutationObserver(look).observe(document, {
      subtree: true,
      childList: true,
      characterData: true,
    });
  }, needles);

  return {
    seen: () =>
      page.evaluate(() =>
        Object.keys(
          (window as unknown as { seenThings?: Record<string, true> })
            .seenThings ?? {},
        ),
      ),
  };
};

/** Makes the login of the contexts a teacher who created nothing in the database. */
export const actAsOtherTeacher = (context: BrowserContext) =>
  context.addInitScript(() => {
    const raw = window.localStorage.getItem("authenticationState");
    if (raw) {
      const state = JSON.parse(raw);
      state.role = "TEACHER";
      state.userId = state.userId + 1000;
      window.localStorage.setItem("authenticationState", JSON.stringify(state));
    }
  });
