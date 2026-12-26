import { APIRequestContext, Page } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect } from "../../helpers";
import {
  BridgeApp,
  BridgeEntry,
  routeBridgeApp,
} from "../task/embedded-app-bridge-helpers";
import {
  analysesBody,
  analysisLesson,
  answerAnalyses,
  nicknameFor,
  subtaskOptions,
  subtaskSelect,
  subtaskTrigger,
} from "./analysis-page-helpers";
import { fileOf, routeFiles } from "./code-comparison-helpers";
import {
  assign,
  base,
  call,
  lit,
  program,
  type Node,
} from "./code-distance-ast";
import {
  bodyOf,
  numberField,
  pagePathOf,
  pair,
  setNumber,
  shownPairs,
  studentOf,
  unordered,
} from "./code-distance-helpers";
import type { Lesson } from "../task/solve-submit-helpers";
import type { CurrentAnalysesDto } from "@/api/collimator/generated/models";

export { expect };
export {
  analysesBody,
  analysisLesson,
  answerAnalyses,
  fileOf,
  nicknameFor,
  numberField,
  pair,
  setNumber,
  shownPairs,
  studentOf,
  subtaskOptions,
  subtaskSelect,
  subtaskTrigger,
  unordered,
  bodyOf,
};
export {
  actor,
  base,
  call,
  flag,
  listener,
  lit,
  program,
  seq,
  stranger,
  stranger2,
  type Node,
} from "./code-distance-ast";
export {
  chooseSubtask,
  subtaskClear,
  subtaskValue,
  taskHeading,
} from "./analysis-page-helpers";

/** The ids of the students of the tests (1001, 1002, ...). */
export const ids = [1001, 1002, 1003, 1004, 1005, 1006];

/** The base program: two calls and an assignment. */
export const baseProgram = (): Node[] => program(...base());

/** The base program with the literal of the first call changed. */
export const withLiteral = (value: string): Node[] =>
  program(call("move", lit(value)), assign("x", lit("1")), call("say"));

export const pagePath = (lesson: Lesson): string => pagePathOf(lesson, "pairs");

export type Opened = {
  lesson: Lesson & { taskTitles: string[]; title: string };
  app: BridgeApp;
  files: Awaited<ReturnType<typeof routeFiles>>;
  answered: Awaited<ReturnType<typeof answerAnalyses>>;
  sent: CurrentAnalysesDto;
};

/**
 * Opens the page of the dissimilar pairs of a new lesson which gets the
 * analyses `body` builds. The embedded app is a stand-in which records what the
 * page asks it to show, and the files are texts of their own per solution.
 * `prepare` runs before the page is opened. Waits for the number field unless
 * `waitForField` is false.
 */
export const openPairs = async (
  page: Page,
  baseURL: string,
  request: APIRequestContext,
  apiURL: string,
  body: (lesson: Lesson) => CurrentAnalysesDto,
  options: {
    prepare?: (opened: Omit<Opened, "answered">) => void | Promise<void>;
    waitForField?: boolean;
  } = {},
): Promise<Opened> => {
  const lesson = await analysisLesson(request, apiURL);
  await useAdminUser(page.context());
  const app = await routeBridgeApp(page);
  const files = await routeFiles(page, lesson);
  const sent = body(lesson);
  await options.prepare?.({ lesson, app, files, sent });
  const answered = await answerAnalyses(page, lesson, sent);
  await page.goto(`${baseURL}${pagePath(lesson)}`);
  if (options.waitForField ?? true) {
    await numberField(page, "pairs").waitFor();
  }

  return { lesson, app, files, answered, sent };
};

/**
 * What each pane (inline app) of the page was last asked to show, in the order
 * of the page: the last `loadSubmission` its document received, or undefined.
 */
export const paneLoads = async (
  page: Page,
  app: BridgeApp,
): Promise<(BridgeEntry | undefined)[]> => {
  const frames = page.locator("iframe");
  const count = await frames.count();
  const loads: (BridgeEntry | undefined)[] = [];
  for (let index = 0; index < count; index++) {
    let documentId: string | undefined;
    try {
      const handle = await frames.nth(index).elementHandle();
      const frame = await handle?.contentFrame();
      documentId = await frame?.evaluate(
        () =>
          (window as unknown as { stub?: { documentId: string } }).stub
            ?.documentId,
      );
    } catch {
      documentId = undefined;
    }
    loads.push(
      documentId === undefined
        ? undefined
        : app.log
            .filter(
              (entry) =>
                entry.kind === "request" &&
                entry.method === "loadSubmission" &&
                entry.documentId === documentId,
            )
            .at(-1),
    );
  }

  return loads;
};

/** The files the panes show, in the order of the page. */
export const paneFiles = async (
  page: Page,
  app: BridgeApp,
): Promise<(string | undefined)[]> =>
  (await paneLoads(page, app)).map((entry) => entry?.submission);

/** The hash of the solution of the student with this id in the sent answer. */
export const hashOf = (sent: CurrentAnalysesDto, studentId: number): string =>
  sent.studentAnalyses.find((entry) => entry.studentId === studentId)!
    .solutionHash;

/** The files a list of students shows in the panes (two panes for each pair). */
export const filesOf = (
  sent: CurrentAnalysesDto,
  students: number[],
): string[] => students.map((id) => fileOf(hashOf(sent, id)));

/** Waits until the page lists exactly these pairs, in any order. */
export const expectPairs = async (
  page: Page,
  expected: string[],
): Promise<void> => {
  await expect
    .poll(async () => unordered(await shownPairs(page, ids)))
    .toEqual([...expected].sort());
};

/** The number of pairs the page lists now. */
export const rowCount = async (page: Page): Promise<number> =>
  (await shownPairs(page, ids)).length;

export { pair as pairOf };
