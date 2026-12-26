/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { Locator, Page } from "@playwright/test";
import { expect } from "../../helpers";
import { breaks } from "./analysis-ast-mapping-helpers";
import {
  callStatement,
  declaration,
  openEntries,
  program,
  type Entry,
  type Node,
} from "./criteria-builtin-and-tests-helpers";
import { manyIfs, manyLoops } from "./criteria-control-flow-helpers";
import { readDrawn } from "./analysis-filter-state-helpers";
import { boxOf, moveOnChart, readBox } from "./chart-tooltip-helpers";

export { expect };
import {
  chooseOption,
  comparisonTag,
  groupHeadings,
  groupSection,
} from "./analysis-page-helpers";

export {
  analysesBody,
  analysisLesson,
  chooseOption,
  comparisonTag,
  groupHeadings,
  groupSection,
  nicknameFor,
  openWith,
  toggleGrouping,
} from "./analysis-page-helpers";
export {
  clickAxisStrip,
  openStudents,
  readDrawn,
  selectValue,
  type Student,
} from "./analysis-filter-state-helpers";
export { chooseFrench } from "../task/solve-load-helpers";
export { readBox } from "./chart-tooltip-helpers";
export { openEntries, type Entry };

/** What one analysis of the data set holds: the number of each kind of node. */
export type Shape = {
  ifs: number;
  loops: number;
  /** Calls of the declared function `f`. */
  custom: number;
  /** Calls of `print`, which the program does not declare. */
  builtin: number;
  /** Declared functions (the first is `f`). */
  declared: number;
  /** Plain statements. */
  plain: number;
  passed: number;
  failed: number;
};

/**
 * Three analyses which differ on every axis, so that a swapped or misrouted
 * axis shows: the numbers of each kind of node are all different.
 */
export const shapes: Shape[] = [
  {
    ifs: 1,
    loops: 3,
    custom: 2,
    builtin: 4,
    declared: 1,
    plain: 1,
    passed: 2,
    failed: 1,
  },
  {
    ifs: 2,
    loops: 1,
    custom: 0,
    builtin: 0,
    declared: 2,
    plain: 2,
    passed: 1,
    failed: 0,
  },
  {
    ifs: 0,
    loops: 2,
    custom: 1,
    builtin: 2,
    declared: 3,
    plain: 3,
    passed: 3,
    failed: 2,
  },
];

const times = (count: number, make: () => Node): Node[] =>
  Array.from({ length: count }, make);

/** The program of a shape. */
export const programOfShape = (shape: Shape): Node[] =>
  program(
    [
      ...manyIfs(shape.ifs),
      ...manyLoops(shape.loops),
      ...times(shape.custom, () => callStatement("f")),
      ...times(shape.builtin, () => callStatement("print")),
      ...breaks(shape.plain),
    ],
    Array.from({ length: shape.declared }, (_, index) =>
      declaration(index === 0 ? "f" : `g${index}`),
    ),
  );

/** The analysis of a shape, with the tests it passed and failed. */
export const entryOfShape = (shape: Shape): Entry => ({
  program: programOfShape(shape),
  tests: [
    ...Array.from({ length: shape.passed }, () => true),
    ...Array.from({ length: shape.failed }, () => false),
  ],
});

/** The axis criteria in the order of the lists, with their English names. */
export const axes = [
  { value: "condition", name: "If" },
  { value: "expression", name: "Expression" },
  { value: "customFunctionCall", name: "Custom Function Calls" },
  { value: "builtInFunctionCall", name: "Built-in Function Calls" },
  { value: "functionDeclaration", name: "Function Declaration" },
  { value: "test", name: "Passed Tests" },
  { value: "loop", name: "Loop" },
  { value: "statement", name: "Statement" },
] as const;

export type AxisValue = (typeof axes)[number]["value"];

/** Opens the page for the three shapes (students 1001 to 1003). */
export const openShapes = (
  page: Page,
  baseURL: string,
  request: Parameters<typeof openEntries>[2],
  apiURL: string,
  list: Shape[] = shapes,
) => openEntries(page, baseURL, request, apiURL, list.map(entryOfShape));

/** The select of an axis: its root (it carries the test id). */
export const axisSelect = (page: Page, axis: "x" | "y"): Locator =>
  page.getByTestId(`analysis-${axis}-axis`);

export const axisTrigger = (page: Page, axis: "x" | "y"): Locator =>
  axisSelect(page, axis).locator("[data-part='trigger']");

/** What the select of the axis shows as its value. */
export const axisText = (page: Page, axis: "x" | "y"): Locator =>
  axisSelect(page, axis).locator("[data-part='value-text']");

/** The open list of options. */
export const openList = (page: Page): Locator =>
  page.locator("[data-part='content'][data-state='open']");

/**
 * Closes the open list with Escape. The key is pressed again until the list
 * is gone: a key pressed before the list has taken the focus is lost.
 */
export const closeList = async (page: Page): Promise<void> => {
  await expect(async () => {
    if ((await openList(page).count()) > 0) {
      await page.keyboard.press("Escape");
    }
    await expect(openList(page)).toHaveCount(0, { timeout: 1000 });
  }).toPass({ timeout: 15000 });
};

/** Opens the select of the axis and reads the options: [value, text]. */
export const optionsOf = async (
  page: Page,
  axis: "x" | "y",
): Promise<string[][]> => {
  await axisTrigger(page, axis).click();
  await expect(openList(page)).toBeVisible();
  const options = await openList(page)
    .locator("[data-testid^='select-option-']")
    .evaluateAll((items) =>
      items.map((item) => [
        item.getAttribute("data-testid")!.replace("select-option-", ""),
        item.textContent?.trim() ?? "",
      ]),
    );
  await closeList(page);

  return options;
};

/** A point of the chart as the tooltip names it. */
export type Seen = {
  xName: string;
  x: number;
  yName: string;
  y: number;
  names: string[];
};

/**
 * Hovers every circle of the chart in turn (the tooltip of the one before is
 * waited out first) and collects what the box shows for it, by left to right.
 */
export const sweepBoxes = async (
  page: Page,
  places?: { x: number; y: number }[],
): Promise<Seen[]> => {
  const drawn = places ?? (await readDrawn(page));
  const found = new Map<string, Seen>();
  for (const place of drawn) {
    await expect(async () => {
      await page.mouse.move(1, 1);
      await expect(boxOf(page)).toHaveCSS("opacity", "0", { timeout: 2000 });
      await moveOnChart(page, place);
      await expect(boxOf(page)).toHaveCSS("opacity", "1", { timeout: 2000 });
    }).toPass({ timeout: 15000 });
    const state = await readBox(page);
    for (const point of state.points) {
      const names = point.groups.flatMap(
        (group) => group.students?.titles ?? [],
      );
      found.set(`${point.x[1]}/${point.y[1]}/${names.join()}`, {
        xName: point.x[0],
        x: Number(point.x[1]),
        yName: point.y[0],
        y: Number(point.y[1]),
        names,
      });
    }
  }

  return [...found.values()].sort((a, b) => a.x - b.x || a.y - b.y);
};

/** Where the chart puts every student: nickname -> [x, y]. */
export const placesNow = async (
  page: Page,
): Promise<Record<string, number[]>> => {
  const places: Record<string, number[]> = {};
  for (const point of await sweepBoxes(page)) {
    for (const name of point.names) {
      places[name] = [point.x, point.y];
    }
  }

  return places;
};

/**
 * The value of each axis for the three analyses of `shapes` (students 1001 to
 * 1003): ifs, expressions (one for the condition of each if and loop), calls
 * of `f`, calls of `print`, declarations, passed tests, loops, and statements
 * (the declarations count as statements: 11 + 1, 5 + 2, 8 + 3).
 */
export const expected: Record<AxisValue, number[]> = {
  condition: [1, 2, 0],
  expression: [4, 3, 2],
  customFunctionCall: [2, 0, 1],
  builtInFunctionCall: [4, 0, 2],
  functionDeclaration: [1, 2, 3],
  test: [2, 1, 3],
  loop: [3, 1, 2],
  statement: [12, 7, 11],
};

const nameOfAxis = (value: AxisValue): string =>
  axes.find((axis) => axis.value === value)!.name;

/**
 * Waits until the chart shows the three students on the given axes, each with
 * the number of that axis, and the box names the axes.
 */
export const expectSeen = async (
  page: Page,
  xAxis: AxisValue,
  yAxis: AxisValue,
  nicknames: string[],
): Promise<void> => {
  const want = nicknames
    .map((name, index) => ({
      xName: nameOfAxis(xAxis),
      x: expected[xAxis][index],
      yName: nameOfAxis(yAxis),
      y: expected[yAxis][index],
      names: [name],
    }))
    .sort((a, b) => a.x - b.x || a.y - b.y);
  await expect
    .poll(async () => sweepBoxes(page), { timeout: 30000 })
    .toEqual(want);
};

/** Chooses the criterion on the axis unless the select shows it already. */
export const put = async (
  page: Page,
  axis: "x" | "y",
  value: AxisValue,
): Promise<void> => {
  const name = nameOfAxis(value);
  if ((await axisText(page, axis).innerText()) !== name) {
    await chooseOption(page, `analysis-${axis}-axis`, value);
  }
  await expect(axisText(page, axis)).toHaveText(name);
};

/** A criterion which is neither of the two given (to keep an axis out of the way). */
export const aside = (...taken: AxisValue[]): AxisValue =>
  (["condition", "expression", "loop"] as const).find(
    (value) => !taken.includes(value),
  )!;

/** The students of a group, for every group heading of the page: label -> names. */
export const groupsOf = async (
  page: Page,
  names: string[],
): Promise<Record<string, string[]>> => {
  const labels = (await groupHeadings(page).allInnerTexts()).map((text) =>
    text.replace("Group: ", ""),
  );
  const groups: Record<string, string[]> = {};
  for (const label of labels) {
    const section = groupSection(page, label);
    groups[label] = [];
    for (const name of names) {
      if ((await comparisonTag(section, name).count()) > 0) {
        groups[label].push(name);
      }
    }
  }

  return groups;
};
