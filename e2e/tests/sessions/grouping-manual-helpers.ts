/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { Page } from "@playwright/test";
import { expect } from "../../helpers";
import {
  clickCross,
  crossesOf,
  lettersOf,
  openWithLines,
  readLines,
  readPicture,
  splitsOf,
  clickYStrip,
  type Circle,
  type Student,
} from "./chart-rendering-helpers";
import { groupHeadings } from "./analysis-page-helpers";
import { groupsOf } from "./chart-axes-helpers";
import { clickAxisStrip } from "./analysis-filter-state-helpers";
import { nicknameFor } from "./analysis-page-helpers";
import type { ReferenceAnalysisDto } from "@/api/collimator/generated/models";
import type { Lesson } from "../task/solve-submit-helpers";

export { expect };
export {
  chooseOption,
  comparisonTag,
  groupSection,
  groupHeadings as headings,
} from "./analysis-page-helpers";
export {
  groupingCheckbox,
  toggleGrouping,
  computingNote,
  chooseSubtask,
  subtaskClear,
  referenceAnalysis,
  studentAnalysis,
  analysesBody,
} from "./analysis-page-helpers";
export { groupHeadings } from "./analysis-page-helpers";
export {
  crossesOf,
  lettersOf,
  readPicture,
  splitsOf,
  clickCross,
  type Student,
} from "./chart-rendering-helpers";
export { groupsOf } from "./chart-axes-helpers";
export { looksOf, named, legendOf, type Circle } from "./chart-points-helpers";
export { hover, placesAfter, readBox } from "./chart-tooltip-helpers";
export { openChart, studentsOf } from "./chart-points-helpers";

/** A student at the place (x, y) of the default axes: x statements, y passed tests. */
export const at = (x: number, y: number, failed = 0): Student => ({
  statements: x,
  tests: [
    ...Array.from({ length: y }, () => true),
    ...Array.from({ length: failed }, () => false),
  ],
});

/** The nickname of the student with the number (0 for the first). */
export const nameOf = (index: number): string => nicknameFor(1001 + index);

/** The nicknames of a list of students, in order. */
export const namesOf = (students: unknown[]): string[] =>
  students.map((_, index) => nameOf(index));

/** The nickname of the first student at each place; a map from the number. */
export const pick = (names: string[], ...numbers: number[]): string[] =>
  numbers.map((number) => names[number]);

/** Where the places of the chart lie in pixels: a linear map of both axes. */
export type Scale = {
  /** The pixel of the canvas for a value of the x axis. */
  px: (value: number) => number;
  /** The pixel of the canvas for a value of the y axis. */
  py: (value: number) => number;
  circles: Circle[];
};

/**
 * Finds out where the values lie in pixels from the circles the chart drew:
 * the points are sorted by x and then by y, as the circles are. Needs two
 * different x values and two different y values.
 */
export const scaleOf = (
  students: { statements?: number; tests?: boolean[] }[],
  circles: Circle[],
): Scale => {
  const keyOf = (student: { statements?: number; tests?: boolean[] }) => ({
    x: student.statements ?? 1,
    y: (student.tests ?? [true]).filter(Boolean).length,
  });
  const unique = [
    ...new Map(
      students.map((student) => {
        const key = keyOf(student);

        return [`${key.x}/${key.y}`, key] as const;
      }),
    ).values(),
  ].sort((a, b) => a.x - b.x || a.y - b.y);
  expect(circles).toHaveLength(unique.length);
  const first = unique.reduce((a, b) => (b.x < a.x ? b : a));
  const lastX = unique.reduce((a, b) => (b.x > a.x ? b : a));
  const low = unique.reduce((a, b) => (b.y < a.y ? b : a));
  const high = unique.reduce((a, b) => (b.y > a.y ? b : a));
  const circleOf = (key: { x: number; y: number }): Circle =>
    circles[
      unique.findIndex((other) => other.x === key.x && other.y === key.y)
    ];
  const [cx0, cx1] = [circleOf(first), circleOf(lastX)];
  const [cy0, cy1] = [circleOf(low), circleOf(high)];

  return {
    circles,
    px: (value) =>
      Math.round(
        cx0.x + ((value - first.x) * (cx1.x - cx0.x)) / (lastX.x - first.x),
      ),
    py: (value) =>
      Math.round(
        cy0.y + ((value - low.y) * (cy1.y - cy0.y)) / (high.y - low.y),
      ),
  };
};

export type Opened = {
  scale: Scale;
  names: string[];
  lesson: Lesson;
  answered: Awaited<ReturnType<typeof openWithLines>>["answered"];
};

/**
 * Opens the chart of the students (and the reference solutions) with the
 * recorder of lines, waits for all circles and finds out the scale.
 */
export const openGrid = async (
  page: Page,
  baseURL: string,
  request: Parameters<typeof openWithLines>[2],
  apiURL: string,
  students: Student[],
  references?: Parameters<typeof openWithLines>[5],
): Promise<Opened> => {
  const { lesson, answered } = await openWithLines(
    page,
    baseURL,
    request,
    apiURL,
    students,
    references,
  );
  const places = new Set(
    students.map(
      (student) =>
        `${student.statements ?? 1}/${(student.tests ?? [true]).filter(Boolean).length}`,
    ),
  ).size;
  await expect
    .poll(async () => (await readPicture(page)).circles.length)
    .toBe(places);
  const circles = [...(await readPicture(page)).circles].sort(
    (a, b) => a.x - b.x || b.y - a.y,
  );

  return {
    scale: scaleOf(students, circles),
    names: namesOf(students),
    lesson,
    answered,
  };
};

/** Adds a vertical split at a value of the x axis, with a click below the plot. */
export const cutX = async (
  page: Page,
  scale: Scale,
  value: number,
): Promise<void> => {
  const before = (await splitsOf(page)).length;
  await clickAxisStrip(page, scale.px(value));
  await expect.poll(async () => (await splitsOf(page)).length).toBe(before + 1);
};

/** Adds a horizontal split at a value of the y axis, with a click beside the plot. */
export const cutY = async (
  page: Page,
  scale: Scale,
  value: number,
): Promise<void> => {
  const before = (await splitsOf(page)).length;
  await clickYStrip(page, scale.py(value));
  await expect.poll(async () => (await splitsOf(page)).length).toBe(before + 1);
};

/** The groups the page shows, by label, with the names of the given students. */
export const expectGroups = async (
  page: Page,
  names: string[],
  want: Record<string, string[]>,
): Promise<void> => {
  await expect(groupHeadings(page)).toHaveCount(Object.keys(want).length);
  await expect.poll(() => groupsOf(page, names)).toEqual(want);
};

/** The letters drawn into the chart, sorted. */
export const lettersDrawn = async (page: Page): Promise<string[]> =>
  (await lettersOf(page)).map((letter) => letter.text).sort();

/** The number of split lines and delete labels, waited for. */
export const expectSplits = async (
  page: Page,
  count: number,
): Promise<void> => {
  await expect.poll(async () => (await splitsOf(page)).length).toBe(count);
  await expect.poll(async () => (await crossesOf(page)).length).toBe(count);
};

export { readLines };

/** Removes the split whose delete label is the nth from the left. */
export const removeSplit = async (page: Page, index: number): Promise<void> => {
  const crosses = await crossesOf(page);
  await clickCross(page, crosses[index]);
};

export type { ReferenceAnalysisDto };
