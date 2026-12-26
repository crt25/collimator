/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { APIRequestContext, Browser, Locator, Page } from "@playwright/test";
import { joinAsStudent, type Lesson } from "../task/solve-submit-helpers";
import {
  failing,
  freshLesson,
  openList as openSubmissionList,
  passing,
  submitStub,
  waitForAnalysis,
} from "../task/submission-list-helpers";
import { expect } from "../../helpers";
import { criteria } from "../form/form-checkbox-and-ranges-helpers";
import { analysisPath } from "./starred-solutions-helpers";
import { testDto } from "./progress-overview-helpers";
import {
  actor,
  analysisLesson,
  assignmentExpression,
  callExpression,
  callStatement,
  classDeclaration,
  condition,
  declaration,
  expressionStatement,
  lambda,
  listener,
  loop,
  referenceOf,
  sequence,
  studentOf,
  variable,
  variableDeclaration,
  type Node,
} from "./analysis-ast-mapping-helpers";
import {
  analysesBody,
  openWith,
  readTooltip,
  type ChartPoint,
} from "./analysis-page-helpers";
import { recordCircles } from "./analysis-filter-state-helpers";
import { selectValue } from "./criteria-control-flow-helpers";
import type { Criterion } from "../form/form-checkbox-and-ranges-helpers";

export {
  actor,
  analysisLesson,
  callExpression,
  callStatement,
  declaration,
  expressionStatement,
  listener,
  sequence,
  simple,
  variable,
  type Node,
} from "./analysis-ast-mapping-helpers";
export {
  addFilter,
  addFilterValue,
  bounds,
  chartTooltip,
  chooseFrench,
  chooseOption,
  expect,
  expectKnownDefect,
  filterHeading,
  focusUntil,
  formOf,
  limits,
  looks,
  nicknameFor,
  offeredFilters,
  openList,
  press,
  putOnX,
  putOnY,
  readOut,
  removeFilter,
  selectValue,
  solids,
  thumbs,
} from "./criteria-control-flow-helpers";
export { chooseFunction } from "../form/form-checkbox-and-ranges-helpers";
export { chooseSubtask, subtaskValue } from "./analysis-page-helpers";
export { openedOptions } from "./analysis-filter-state-helpers";

export const builtInCriterion: Criterion = criteria.builtInFunctionCall;
export const passedCriterion: Criterion = criteria.test;

/** One analysis: the program, and one flag for every test (default: one passed test). */
export type Entry = { program: Node[]; tests?: boolean[] };

type Fixtures = Parameters<typeof analysisLesson>[0];

/** A program of one actor with one listener holding the statements. */
export const program = (
  statements: Node[],
  declarations: Node[] = [],
): Node[] => [actor([listener(statements)], declarations)];

/** A program which calls the functions, a statement for every name in the list. */
export const calls = (...names: string[]): Node[] =>
  program(names.map((name) => callStatement(name)));

/** The name `name` called `count` times as statements. */
export const times = (name: string, count: number): string[] =>
  Array.from({ length: count }, () => name);

/** `n` tests of which `passed` are passed. */
export const flags = (passed: number, failed = 0): boolean[] => [
  ...Array.from({ length: passed }, () => true),
  ...Array.from({ length: failed }, () => false),
];

/**
 * Opens the analysis page of a new lesson in which every entry has been
 * analysed (students 1001, 1002, ...), the references after them, and which
 * records the circles of the chart.
 */
export const openEntries = async (
  page: Page,
  baseURL: string,
  request: Fixtures,
  apiURL: string,
  students: Entry[],
  references: Entry[] = [],
) => {
  const lesson = await analysisLesson(request, apiURL);
  await recordCircles(page);
  const answered = await openWith(
    page,
    baseURL,
    lesson,
    analysesBody(
      students.map((entry, index) => ({
        ...studentOf(lesson, 1001 + index, entry.program),
        tests: (entry.tests ?? [true]).map(testDto),
      })),
      references.map((entry, index) => ({
        ...referenceOf(lesson, entry.program, `model answer ${index + 1}`),
        tests: (entry.tests ?? [true]).map(testDto),
      })),
    ),
  );

  return { lesson, answered };
};

/** The place of every student on the chart: nickname -> [x, y]. */
export const placesOf = async (
  page: Page,
  sweep: (page: Page) => Promise<{ x: number; y: number; names: string[] }[]>,
): Promise<Record<string, number[]>> => {
  const places: Record<string, number[]> = {};
  for (const point of await sweep(page)) {
    for (const name of point.names) {
      places[name] = [point.x, point.y];
    }
  }

  return places;
};

/** The names of the options of the select of the function name, in their order. */
export const functionOptions = async (page: Page): Promise<string[]> => {
  const select = page.getByTestId("functionName");
  await select.locator('[data-part="trigger"]').click();
  const list = page.locator(
    '[data-scope="select"][data-part="content"][data-state="open"]',
  );
  await list.locator("[data-testid^='select-option-']").first().waitFor();
  const names = await list
    .locator("[data-testid^='select-option-']")
    .evaluateAll((items) =>
      items.map((item) => {
        const value = item
          .getAttribute("data-testid")!
          .replace("select-option-", "");

        return value === "" ? "Any function" : value;
      }),
    );
  await page.keyboard.press("Escape");
  await list.waitFor({ state: "hidden" });

  return names;
};

/** What the select of the function name shows. */
export const functionValue = (page: Page): Locator =>
  selectValue(page, "functionName");

// the positions in which the walk finds a call (one call of `name` in each)

/** One program for every position, with the number of built-in calls it holds. */
export const positions = (name: string): Record<string, [Node[], number]> => ({
  "an argument of a call": [
    program([callStatement("outer", [callExpression(name)])]),
    2,
  ],
  "a condition": [
    program([condition(callExpression(name), sequence([]), sequence([]))]),
    1,
  ],
  "a loop condition": [program([loop(callExpression(name), sequence([]))]), 1],
  "a loop body": [
    program([loop(variable(), sequence([callStatement(name)]))]),
    1,
  ],
  "the true branch of a condition": [
    program([
      condition(variable(), sequence([callStatement(name)]), sequence([])),
    ]),
    1,
  ],
  "the false branch of a condition": [
    program([
      condition(variable(), sequence([]), sequence([callStatement(name)])),
    ]),
    1,
  ],
  "the body of a declared function": [
    program([], [declaration("own", sequence([callStatement(name)]))]),
    1,
  ],
  "a lambda body": [
    program([expressionStatement(lambda(sequence([callStatement(name)])))]),
    1,
  ],
  "a class body": [
    program([classDeclaration(sequence([callStatement(name)]))]),
    1,
  ],
  "the value of an assignment": [
    program([
      expressionStatement(
        assignmentExpression(variable(), callExpression(name)),
      ),
    ]),
    1,
  ],
  "the value of a variable declaration": [
    program([variableDeclaration(callExpression(name))]),
    1,
  ],
});

/**
 * Hovers over every circle of the chart in turn and collects what the tooltip
 * shows for it. The tooltip of the circle before is waited out first: it fades,
 * and a read taken while it fades would show the earlier circle again for the
 * next one.
 */
export const sweepChart = async (page: Page): Promise<ChartPoint[]> => {
  const canvas = page.getByTestId("analysis-chart").getByRole("img");
  await canvas.evaluate((element) =>
    element.scrollIntoView({ block: "start" }),
  );
  const box = (await canvas.boundingBox())!;
  const circles = await page.evaluate(
    () => (window as unknown as { drawnCircles: number[][] }).drawnCircles,
  );
  const places = [
    ...new Map(
      circles.map(([x, y]) => [`${Math.round(x)}/${Math.round(y)}`, [x, y]]),
    ).values(),
  ];
  const found = new Map<string, ChartPoint>();
  for (const [x, y] of places) {
    await expect(async () => {
      await page.mouse.move(1, 1);
      await expect
        .poll(async () => (await readTooltip(page)).length, { timeout: 2000 })
        .toBe(0);
      await page.mouse.move(box.x + x, box.y + y);
      await expect
        .poll(async () => (await readTooltip(page)).length, { timeout: 2000 })
        .toBeGreaterThan(0);
    }).toPass({ timeout: 15000 });
    for (const point of await readTooltip(page)) {
      found.set(`${point.x}/${point.y}/${point.names.join()}`, point);
    }
  }

  return [...found.values()].sort((a, b) => a.x - b.x || a.y - b.y);
};

/** What one student of a real lesson submits through the stub app. */
export type Submission = {
  content: string;
  passed: number;
  failed: number;
};

/**
 * Like `openAnalysedProjects` of the control flow helpers, but every student
 * has the numbers of passed and failed tests of its submission. The page of the
 * teacher waits until the backend has analysed every solution and opens the
 * analysis page of the task.
 */
export const openSubmissions = async (
  page: Page,
  browser: Browser,
  baseURL: string,
  request: APIRequestContext,
  apiURL: string,
  submissions: Submission[],
): Promise<Lesson> => {
  const lesson = await freshLesson(browser, baseURL, request, apiURL);
  const stored: { studentId: number; hash: string }[] = [];
  for (const { content, passed, failed } of submissions) {
    const student = await joinAsStudent(browser, lesson, { stub: true });
    const response = await submitStub(student, lesson, {
      passed: Array.from({ length: passed }, (_, index) => ({
        ...passing,
        identifier: `id-pass-${index}`,
        name: `passes ${index}`,
      })),
      failed: Array.from({ length: failed }, (_, index) => ({
        ...failing,
        identifier: `id-fail-${index}`,
        name: `fails ${index}`,
      })),
      content,
    });
    const upload = await response.json();
    stored.push({ studentId: upload.studentId, hash: upload.solution.hash });
  }
  await openSubmissionList(page, baseURL, lesson);
  for (const { studentId, hash } of stored) {
    await waitForAnalysis(page, lesson, studentId, hash);
  }
  await recordCircles(page);
  await page.goto(`${baseURL}${analysisPath(lesson)}`);

  return lesson;
};

export { closeStudents } from "./criteria-control-flow-real-helpers";
