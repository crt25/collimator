/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { Locator, Page, Route } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect } from "../../helpers";
import {
  BridgeApp,
  BridgeEntry,
  routeBridgeApp,
} from "../task/embedded-app-bridge-helpers";
import { taskFilePath } from "../task/solve-load-helpers";
import { referencePath } from "../task/submission-list-helpers";
import {
  analysisLesson,
  analysisPageOf,
  answerAnalyses,
  comparisonTag,
  recordChartCircles,
  subtaskSelect,
  studentAnalysis,
  type Part,
} from "./analysis-page-helpers";
import type { Lesson } from "../task/solve-submit-helpers";
import type { CurrentAnalysesDto } from "@/api/collimator/generated/models";

export { expect };
export {
  analysesBody,
  analysisLesson,
  answerAnalyses,
  chooseOption,
  chooseSubtask,
  comparisonTag,
  groupHeadings,
  groupSection,
  groupingCheckbox,
  heading,
  nicknameFor,
  referenceAnalysis,
  studentAnalysis,
  toggleGrouping,
  type Part,
} from "./analysis-page-helpers";
export {
  addFilter,
  criteria,
  press,
  thumbs,
  readOut,
} from "../form/form-checkbox-and-ranges-helpers";
export { chooseFrench } from "../task/solve-load-helpers";
export { expectKnownDefect } from "../task/task-form-fields-helpers";
export { expandButton, modal } from "../task/student-solution-view-helpers";

/** The text the stand-in for the show app receives as the file of a solution. */
export const fileOf = (hash: string): string => `file of ${hash}`;

/** The text the stand-in receives as the file of the task. */
export const taskFileOf = (taskId: number): string => `task file ${taskId}`;

/** What the page asked for and how the downloads of the solutions are answered. */
export type Files = {
  /** The hashes of the solutions which were downloaded, in order. */
  downloads: string[];
  /** The number of downloads of the file of the task. */
  taskDownloads: () => number;
  /** Answers the download of this solution with an error from now on. */
  fail: (hash: string) => void;
  /** Answers the download of the task file with an error from now on. */
  failTask: () => void;
  /** Holds the download of this solution until the function is called. */
  hold: (hash: string) => () => void;
};

const solutionDownload = /\/solutions\/([^/]+)\/download$/;

const withCors = { "Access-Control-Allow-Origin": "*" };

/**
 * Serves the file of the task and the files of the solutions with texts of
 * their own (the forged analyses name hashes which the backend does not
 * know). Call before the page is opened.
 */
export const routeFiles = async (
  page: Page,
  lesson: Lesson,
): Promise<Files> => {
  const failing = new Set<string>();
  const gates = new Map<string, Promise<void>>();
  const downloads: string[] = [];
  let taskCount = 0;
  let taskFails = false;

  await page.route(
    (url) => url.pathname === taskFilePath(lesson.taskIds[0]),
    (route) => {
      taskCount++;
      if (taskFails) {
        return route.fulfill({
          status: 500,
          contentType: "application/json",
          headers: withCors,
          body: "{}",
        });
      }

      return route.fulfill({
        contentType: "application/octet-stream",
        headers: withCors,
        body: taskFileOf(lesson.taskIds[0]),
      });
    },
  );
  await page.route(
    (url) => solutionDownload.test(url.pathname),
    async (route: Route) => {
      const hash = solutionDownload.exec(
        new URL(route.request().url()).pathname,
      )![1];
      downloads.push(hash);
      await gates.get(hash);
      if (failing.has(hash)) {
        return route.fulfill({
          status: 500,
          contentType: "application/json",
          headers: withCors,
          body: "{}",
        });
      }

      return route.fulfill({
        contentType: "application/octet-stream",
        headers: withCors,
        body: fileOf(hash),
      });
    },
  );

  return {
    downloads,
    taskDownloads: () => taskCount,
    fail: (hash) => failing.add(hash),
    failTask: () => {
      taskFails = true;
    },
    hold: (hash) => {
      let release = (): void => {};
      gates.set(
        hash,
        new Promise<void>((resolve) => {
          release = resolve;
        }),
      );

      return release;
    },
  };
};

export type Opened = {
  lesson: Lesson;
  app: BridgeApp;
  files: Files;
  answered: Awaited<ReturnType<typeof answerAnalyses>>;
  /** The first answer to the request for the analyses. */
  sent: CurrentAnalysesDto;
};

/**
 * Opens the analysis page of a new lesson, which gets the analyses, with the
 * stand-in for the show app and the files routed. `prepare` runs after the
 * routes exist and before the page is opened.
 */
export const openComparison = async (
  page: Page,
  baseURL: string,
  request: Parameters<typeof analysisLesson>[0],
  apiURL: string,
  body: (lesson: Lesson) => CurrentAnalysesDto,
  prepare?: (opened: Omit<Opened, "answered" | "sent">) => void | Promise<void>,
): Promise<Opened> => {
  const lesson = await analysisLesson(request, apiURL);
  await useAdminUser(page.context());
  const app = await routeBridgeApp(page);
  const files = await routeFiles(page, lesson);
  await prepare?.({ lesson, app, files });
  await recordChartCircles(page);
  const sent = body(lesson);
  const answered = await answerAnalyses(page, lesson, sent);
  await page.goto(`${baseURL}${analysisPageOf(lesson)}`);
  await subtaskSelect(page).waitFor();

  return { lesson, app, files, answered, sent };
};

/** Students 1001, 1002, ... with the solution ids 9001, 9002, ... (or given ids). */
export const students = (
  lesson: Lesson,
  specs: {
    statements: number;
    tests?: boolean[];
    solutionId?: number;
    starred?: boolean;
    studentId?: number;
    parts?: Part[];
  }[],
) =>
  specs.map((spec, index) =>
    studentAnalysis(lesson, {
      studentId: spec.studentId ?? 1001 + index,
      solutionId: spec.solutionId ?? 9001 + index,
      parts: spec.parts ?? [{ statements: spec.statements }],
      tests: spec.tests,
      starred: spec.starred,
    }),
  );

/** The block of the students of a group (all groups together when there is one). */
export const studentBox = (page: Page): Locator =>
  page
    .getByRole("heading", { name: "Student solutions", exact: true })
    .locator("..");

export const referenceBox = (page: Page): Locator =>
  page
    .getByRole("heading", { name: "Reference solutions", exact: true })
    .locator("..");

/** The names on the tags of a block, in the order of the page. */
export const tagTexts = (box: Locator): Promise<string[]> =>
  box.locator("button").allInnerTexts();

/** The heading of the card of a solution: it holds the name. */
export const cardHeading = (page: Page, name: string): Locator =>
  page.locator("h2").filter({ hasText: name });

/** The whole card for the name (the heading is two levels below its box). */
export const cardOf = (page: Page, name: string): Locator =>
  cardHeading(page, name).locator("xpath=../../..");

/** The cross of a card. */
export const closeOf = (card: Locator): Locator =>
  card.locator("xpath=.//h2/../..").locator(":scope > button");

/** The names on the cards, in the order of the page (the grid after the groups). */
export const cardNames = (page: Page): Promise<string[]> =>
  page
    .getByRole("heading", { name: "Comparison", exact: true })
    .evaluate((title) =>
      [...title.parentElement!.lastElementChild!.querySelectorAll("h2")].map(
        (element) => element.textContent ?? "",
      ),
    );

/** The loads which the stand-in got, as `[hash of the file, language, subtask]`. */
export const loadsOf = (app: BridgeApp): BridgeEntry[] =>
  app.requests("loadSubmission");

/** The files the stand-in was asked to show, in order. */
export const shown = (app: BridgeApp): (string | undefined)[] =>
  loadsOf(app).map((entry) => entry.submission);

export const waitForShown = (app: BridgeApp, count: number) =>
  app.waitForRequests("loadSubmission", count);

/** Waits for a request of the page for the files of this many solutions. */
export const waitForDownloads = (files: Files, count: number) =>
  expect.poll(() => files.downloads.length).toBeGreaterThanOrEqual(count);

export const starPath = referencePath;

export { comparisonTag as tagOf };
