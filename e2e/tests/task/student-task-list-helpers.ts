/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { Browser, BrowserContext, Page, Route } from "@playwright/test";
import { expect } from "../../helpers";
import { JoinAnonymousSessionPageModel } from "../sessions/join-anonymous-session-page-model";
import { Lesson, paths } from "./solve-submit-helpers";
import { taskRow } from "./student-workspace-helpers";
import { getSessionsControllerGetSessionProgressV0Url } from "@/api/collimator/generated/endpoints/sessions/sessions";

export const genericError =
  "An error occurred while loading this content. Please try again later.";
export const networkError =
  "The server could not be reached. Please check your internet connection and try again.";

export const progressPath = (lesson: Lesson) =>
  getSessionsControllerGetSessionProgressV0Url(
    lesson.classId,
    lesson.sessionId,
  );

const openContexts: BrowserContext[] = [];

export const closeVisitors = async () => {
  for (const context of openContexts.splice(0)) {
    await context.close();
  }
};

/** A new browser context which is closed by `closeVisitors`. */
export const newVisitorContext = async (browser: Browser) => {
  const context = await browser.newContext();
  openContexts.push(context);

  return context;
};

/**
 * A new student on the join page of the lesson. Nothing is clicked: the page
 * signs the student in by itself and shows the lesson with its task list.
 */
export const openJoinPage = async (
  browser: Browser,
  lesson: Lesson,
  prepare?: (page: Page) => Promise<unknown>,
): Promise<Page> => {
  const context = await newVisitorContext(browser);
  const page = await context.newPage();

  await prepare?.(page);
  await page.goto(lesson.link);
  await JoinAnonymousSessionPageModel.create(page);

  return page;
};

export type FakeTask = { id: number; title?: string };

/** A task of the lesson (its id) or a made-up one. */
export type ListedTask = FakeTask | number;

/** Fake tasks have ids which no real task has. A click on one is never made. */
export const fakeTaskId = (index: number) => 900001 + index;

export const fakeTasks = (count: number): FakeTask[] =>
  Array.from({ length: count }, (_, index) => ({
    id: fakeTaskId(index),
    title: `listed task ${index + 1}`,
  }));

const fetchAgain = async (route: Route, attempts = 3) => {
  for (let attempt = 1; ; attempt++) {
    try {
      return await route.fetch();
    } catch (error) {
      if (attempt >= attempts) {
        throw error;
      }
    }
  }
};

/** Gives the page a lesson whose tasks are the given ones. */
export const routeTasks = (
  page: Page,
  lesson: Lesson,
  tasks: ListedTask[] | (() => ListedTask[]),
) =>
  page.route(
    (url) => url.pathname === paths(lesson).session,
    async (route) => {
      // a reset connection of a loaded machine is asked again
      const response = await fetchAgain(route);
      const session = await response.json();
      const real: { id: number }[] = session.tasks;
      const wanted = typeof tasks === "function" ? tasks() : tasks;
      session.tasks = wanted.map((task) => {
        if (typeof task === "number") {
          return real.find((candidate) => candidate.id === task);
        }
        return { ...real[0], ...task };
      });
      await route.fulfill({ response, json: session });
    },
  );

export type ProgressEntry = { id: number; taskProgress: string };

/** Answers the progress request of the lesson with the given entries. */
export const routeProgress = async (
  page: Page,
  lesson: Lesson,
  entries: ProgressEntry[] | (() => ProgressEntry[]),
) => {
  const matches = (url: URL) => url.pathname === progressPath(lesson);
  await page.route(matches, (route) => {
    if (route.request().method() !== "GET") {
      return route.fallback();
    }

    return route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: { "Access-Control-Allow-Origin": "*" },
      body: JSON.stringify({
        id: lesson.sessionId,
        taskProgress: typeof entries === "function" ? entries() : entries,
      }),
    });
  });

  return () => page.unroute(matches);
};

/** The answer to the first progress request after this call. */
export const nextProgressAnswer = (page: Page, lesson: Lesson) =>
  page.waitForResponse(
    (response) =>
      response.request().method() === "GET" &&
      new URL(response.url()).pathname === progressPath(lesson),
  );

export const rowTitles = (page: Page): Promise<string[]> =>
  page.locator('[data-testid^="task-"][data-testid$="-title"]').allInnerTexts();

export const statusOf = (page: Page, taskId: number) =>
  taskRow(page, taskId).getByRole("cell").nth(1);

export const indicatorColour = (page: Page, taskId: number): Promise<string> =>
  taskRow(page, taskId)
    .locator(".chakra-status__indicator")
    .evaluate((element) => window.getComputedStyle(element).backgroundColor);

export const expectStatus = async (
  page: Page,
  taskId: number,
  text: string,
) => {
  await expect(statusOf(page, taskId)).toHaveText(text);
};

/** Counts the requests for the progress of the lesson. */
export const countProgressRequests = (page: Page, lesson: Lesson) => {
  const counter = { count: 0 };
  page.on("request", (request) => {
    if (
      request.method() === "GET" &&
      new URL(request.url()).pathname === progressPath(lesson)
    ) {
      counter.count++;
    }
  });

  return counter;
};
