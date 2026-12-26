import { Locator, Page } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect } from "../../helpers";
import { routeBridgeApp } from "../task/embedded-app-bridge-helpers";
import { analysisDto, referenceDto } from "./progress-overview-helpers";
import {
  analysesBody,
  analysisLesson,
  answerAnalyses,
  chooseSubtask,
  nicknameFor,
  subtaskSelect,
} from "./analysis-page-helpers";
import { routeFiles } from "./code-comparison-helpers";
import { stranger, stranger2, type Node } from "./code-distance-ast";
import type { Lesson } from "../task/solve-submit-helpers";
import type {
  CurrentAnalysesDto,
  CurrentStudentAnalysisDto,
  ReferenceAnalysisDto,
} from "@/api/collimator/generated/models";

export { expect };
export { analysesBody, chooseSubtask, nicknameFor, subtaskSelect };
export { expectKnownDefect } from "../task/task-form-fields-helpers";
export { analysisLesson, routeFiles };

export type Kind = "pairs" | "solutions";

/** The analysis page of a lesson as seen by the admin. */
export type Spec = {
  /** The id of the student: it decides the nickname shown. */
  id: number;
  ast: Node[];
  /** The id of the solution (unique per analysis, the page keys by it). */
  solutionId?: number;
  starred?: boolean;
  latest?: boolean;
};

export const studentOf = (
  lesson: Lesson,
  spec: Spec,
): CurrentStudentAnalysisDto => ({
  ...analysisDto({
    lesson,
    studentId: spec.id,
    tests: [true],
    isLatest: spec.latest,
  }),
  genericAst: JSON.stringify(spec.ast),
  studentSolutionId: spec.solutionId ?? 20000 + spec.id,
  isStudentSolution: true,
  isReferenceSolution: spec.starred ?? false,
});

export const referenceOf = (
  lesson: Lesson,
  ast: Node[],
): ReferenceAnalysisDto => ({
  ...referenceDto(lesson),
  genericAst: JSON.stringify(ast),
});

/** The body of the answer for students 1001, 1002, ... with the given programs. */
export const bodyOf = (
  lesson: Lesson,
  programs: Node[][],
  references: Node[][] = [],
  firstId = 1001,
): CurrentAnalysesDto =>
  analysesBody(
    programs.map((ast, index) =>
      studentOf(lesson, { id: firstId + index, ast }),
    ),
    references.map((ast) => referenceOf(lesson, ast)),
  );

export const pagePathOf = (lesson: Lesson, kind: Kind): string =>
  `/class/${lesson.classId}/session/${lesson.sessionId}/task/${lesson.taskIds[0]}/dissimilar-${kind}`;

const labels: Record<Kind, string> = {
  pairs: "Number of dissimilar pairs",
  solutions: "Number of dissimilar solutions",
};

export const numberField = (page: Page, kind: Kind): Locator =>
  page.getByLabel(labels[kind]);

export const tooManyText = (page: Page): Locator =>
  page.getByText("Too many combinations to calculate dissimilar pairs.");

export type Opened = {
  lesson: Lesson;
  files: Awaited<ReturnType<typeof routeFiles>>;
  answered: Awaited<ReturnType<typeof answerAnalyses>>;
  /** The id of the student for the hash of each student solution. */
  idOfHash: Map<string, number>;
  /** The hashes of the reference solutions. */
  referenceHashes: string[];
};

/**
 * Opens a dissimilar page of a new lesson which gets the analyses `body`
 * builds. The embedded app is a stand-in and the files of the solutions are
 * texts of their own, so the downloads show which solutions were opened.
 * `prepare` runs before the page is opened. With `waitForField` false the page
 * is not waited for (for pages which show no form).
 */
export const openDistance = async (
  page: Page,
  baseURL: string,
  request: Parameters<typeof analysisLesson>[0],
  apiURL: string,
  kind: Kind,
  body: (lesson: Lesson) => CurrentAnalysesDto,
  options: {
    prepare?: (lesson: Lesson) => void | Promise<void>;
    waitForField?: boolean;
  } = {},
): Promise<Opened> => {
  const lesson = await analysisLesson(request, apiURL);
  await useAdminUser(page.context());
  await routeBridgeApp(page);
  const files = await routeFiles(page, lesson);
  await options.prepare?.(lesson);
  const sent = body(lesson);
  const answered = await answerAnalyses(page, lesson, sent);
  await page.goto(`${baseURL}${pagePathOf(lesson, kind)}`);
  if (options.waitForField ?? true) {
    await numberField(page, kind).waitFor();
  }

  return {
    lesson,
    files,
    answered,
    idOfHash: new Map(
      sent.studentAnalyses.map((entry) => [
        entry.solutionHash,
        entry.studentId,
      ]),
    ),
    referenceHashes: sent.referenceAnalyses.map((entry) => entry.solutionHash),
  };
};

/** The students whose solutions were downloaded so far, once each, ascending. */
export const downloadedIds = (opened: Opened): number[] =>
  [
    ...new Set(
      opened.files.downloads
        .map((hash) => opened.idOfHash.get(hash))
        .filter((id): id is number => id !== undefined),
    ),
  ].sort((a, b) => a - b);

/** Fails when two ids of a test would show the same nickname. */
export const checkDistinctNames = (ids: number[]): void => {
  const names = ids.map((id) => nicknameFor(id));
  expect(new Set(names).size, `nicknames of ${ids.join(", ")}`).toBe(
    names.length,
  );
};

/**
 * The students shown in the result, in the order of the page (the ids which
 * are asked for; the same student can be shown several times).
 */
export const shownIds = async (
  page: Page,
  ids: number[],
): Promise<number[]> => {
  const byName = new Map(ids.map((id) => [nicknameFor(id), id]));
  const found = await page.evaluate(
    (names) => {
      const wanted = new Set(names);

      return [...document.querySelectorAll("span")]
        .map((element) => element.textContent?.trim() ?? "")
        .filter((text) => wanted.has(text));
    },
    [...byName.keys()],
  );

  return found.map((name) => byName.get(name)!);
};

/** The pairs of the pairs page as `a-b` texts in the order of the page. */
export const shownPairs = async (
  page: Page,
  ids: number[],
): Promise<string[]> => {
  const shown = await shownIds(page, ids);

  return Array.from({ length: Math.floor(shown.length / 2) }, (_, index) =>
    [shown[2 * index], shown[2 * index + 1]].join("-"),
  );
};

/** A pair written as the text `shownPairs` gives. */
export const pair = (first: number, second: number): string =>
  `${first}-${second}`;

/** The pair with its ids in ascending order (the order of a pair is tested apart). */
export const unordered = (texts: string[]): string[] =>
  texts
    .map((text) =>
      text
        .split("-")
        .map(Number)
        .sort((a, b) => a - b)
        .join("-"),
    )
    .sort();

/** Sets the number of the form and waits for the page to take it. */
export const setNumber = async (
  page: Page,
  kind: Kind,
  value: number | string,
): Promise<void> => {
  const field = numberField(page, kind);
  await field.fill(String(value));
};

/**
 * Two programs and two strangers (students 1001 to 1004): the strangers differ
 * from everything and from each other, so five pairs always show and the pair
 * of the first two programs is the only one which depends on the test.
 */
export const withStrangers = (first: Node[], second: Node[]): Node[][] => [
  first,
  second,
  stranger(),
  stranger2(),
];

export const strangerPairs = [
  "1001-1003",
  "1001-1004",
  "1002-1003",
  "1002-1004",
  "1003-1004",
];

export const idsOfFour = [1001, 1002, 1003, 1004];

/**
 * Opens the pairs page for two programs and two strangers and waits until all
 * pairs are listed. The pair of the two programs shows when their distance is
 * above 0 and not otherwise; the five pairs with the strangers always show.
 */
export const comparePrograms = async (
  page: Page,
  baseURL: string,
  request: Parameters<typeof analysisLesson>[0],
  apiURL: string,
  first: Node[],
  second: Node[],
  expected: "pair" | "no pair",
): Promise<Opened> => {
  const opened = await openDistance(
    page,
    baseURL,
    request,
    apiURL,
    "pairs",
    (lesson) => bodyOf(lesson, withStrangers(first, second)),
  );
  await numberField(page, "pairs").fill("9");
  const all =
    expected === "pair" ? ["1001-1002", ...strangerPairs] : strangerPairs;
  await expect
    .poll(async () => unordered(await shownPairs(page, idsOfFour)))
    .toEqual([...all].sort());

  return opened;
};
