import { APIRequestContext, Locator, Page } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect } from "../../helpers";
import { BridgeApp, routeBridgeApp } from "../task/embedded-app-bridge-helpers";
import {
  analysesBody,
  analysisLesson,
  answerAnalyses,
  nicknameFor,
} from "./analysis-page-helpers";
import { routeFiles } from "./code-comparison-helpers";
import {
  actor,
  assign,
  base,
  call,
  flag,
  listener,
  lit,
  loop,
  program,
  seq,
  stranger,
  stranger2,
  variable,
  type Node,
} from "./code-distance-ast";
import { bodyOf, numberField, pagePathOf } from "./code-distance-helpers";
import type { Lesson } from "../task/solve-submit-helpers";
import type { CurrentAnalysesDto } from "@/api/collimator/generated/models";

export { expect };
export {
  analysesBody,
  analysisLesson,
  answerAnalyses,
  bodyOf,
  nicknameFor,
  numberField,
};
export {
  actor,
  assign,
  call,
  flag,
  listener,
  lit,
  program,
  seq,
  stranger,
  stranger2,
  type Node,
};
export {
  chooseSubtask,
  subtaskClear,
  subtaskOptions,
  subtaskSelect,
  subtaskTrigger,
  subtaskValue,
  taskHeading,
} from "./analysis-page-helpers";
export { fileOf, taskFileOf, chooseFrench } from "./code-comparison-helpers";
export { hashOf, paneFiles, paneLoads } from "./dissimilar-pairs-helpers";
export {
  setNumber,
  shownIds,
  studentOf,
  tooManyText,
  referenceOf,
} from "./code-distance-helpers";

/** The ids of the students of the tests (1001, 1002, ...). */
export const ids = Array.from({ length: 24 }, (_, index) => 1001 + index);

/** The base program: two calls and an assignment. */
export const baseProgram = (): Node[] => program(...base());

/** The base program with the literal of the first call changed. */
export const withLiteral = (value: string): Node[] =>
  program(call("move", lit(value)), assign("x", lit("1")), call("say"));

/** The base program with one more call: close to the base program. */
export const nearBase = (): Node[] => program(...base(), call("extra"));

/**
 * Four programs which tell the maximum of the smallest distance from the
 * maximum of the sum: with three to choose, the smallest distance picks the
 * students 1001, 1002 and 1004, the sum would pick 1001, 1002 and 1003.
 */
export const minVersusSum = (): Node[][] => [
  baseProgram(),
  stranger(),
  program(call("say"), assign("y", lit("2")), call("think")),
  program(loop(variable("a"), seq(call("move", lit("10")))), call("say")),
];

/** `count` programs which differ from each other in the name of a call. */
export const distinct = (count: number): Node[][] =>
  Array.from({ length: count }, (_, index) =>
    program(call(`call${index}`, lit(String(index)))),
  );

/** A program of two components, each with one call. */
export const components = (first: string, second: string): Node[] => [
  actor([listener(flag, seq(call(first)))], [], "c1"),
  actor([listener(flag, seq(call(second)))], [], "c2"),
];

export type Opened = {
  lesson: Lesson & { taskTitles: string[]; title: string };
  app: BridgeApp;
  files: Awaited<ReturnType<typeof routeFiles>>;
  answered: Awaited<ReturnType<typeof answerAnalyses>>;
  sent: CurrentAnalysesDto;
};

/**
 * Opens the dissimilar solutions page of a new lesson which gets the analyses
 * `body` builds. The embedded app is a stand-in which records what the page
 * asks it to show, and the files of the solutions are texts of their own.
 * `prepare` runs before the page is opened. Waits for the number field unless
 * `waitForField` is false.
 */
export const openSolutions = async (
  page: Page,
  baseURL: string,
  request: APIRequestContext,
  apiURL: string,
  body: (lesson: Lesson) => CurrentAnalysesDto,
  options: {
    prepare?: (opened: Omit<Opened, "answered">) => void | Promise<void>;
    waitForField?: boolean;
    isAnonymous?: boolean;
  } = {},
): Promise<Opened> => {
  const lesson = await analysisLesson(request, apiURL, {
    isAnonymous: options.isAnonymous,
  });
  await useAdminUser(page.context());
  const app = await routeBridgeApp(page);
  const files = await routeFiles(page, lesson);
  const sent = body(lesson);
  await options.prepare?.({ lesson, app, files, sent });
  const answered = await answerAnalyses(page, lesson, sent);
  await page.goto(`${baseURL}${pagePathOf(lesson, "solutions")}`);
  if (options.waitForField ?? true) {
    await numberField(page, "solutions").waitFor();
  }

  return { lesson, app, files, answered, sent };
};

export const solutionsPath = (lesson: Lesson): string =>
  pagePathOf(lesson, "solutions");

/** The field of the number of solutions. */
export const field = (page: Page): Locator => numberField(page, "solutions");

/** The cards of the page: one app (iframe) for each. */
export const panes = (page: Page): Locator => page.locator("iframe");
