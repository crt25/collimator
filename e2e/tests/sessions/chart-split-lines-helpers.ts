import { Page } from "@playwright/test";
import { expect } from "../../helpers";
import { nicknameFor } from "./analysis-page-helpers";
import {
  chartBox,
  crossesOf,
  lettersOf,
  openWithLines,
  plotOf,
  readLines,
  readPicture,
  splitsOf,
  type Circle,
  type Plot,
  type Student,
} from "./chart-rendering-helpers";

export { expect };
export { groupsOf } from "./chart-axes-helpers";
export {
  groupHeadings,
  groupingCheckbox,
  toggleGrouping,
} from "./analysis-page-helpers";
export {
  chartBox,
  clickCross,
  crossesOf,
  lettersOf,
  plotOf,
  pointAt,
  readLines,
  readPicture,
  splitsOf,
  type Student,
} from "./chart-rendering-helpers";

/** Four students on a diagonal: 1 to 4 statements and 3 to 0 passed tests. */
export const four: Student[] = [
  { statements: 1, tests: [true, true, true] },
  { statements: 2, tests: [true, true, false] },
  { statements: 3, tests: [true, false, false] },
  { statements: 4, tests: [false, false, false] },
];

/** One student in each corner of the plot: 1 or 5 statements, 2 or 0 passed tests. */
export const corners: Student[] = [
  { statements: 1, tests: [true, true] },
  { statements: 5, tests: [true, true] },
  { statements: 1, tests: [] },
  { statements: 5, tests: [] },
];

/** Three students in a row at 1, 3 and 5 statements. */
export const row: Student[] = [
  { statements: 1, tests: [true] },
  { statements: 3, tests: [true] },
  { statements: 5, tests: [false] },
];

/** The nicknames of the students of a list, by their order. */
export const namesOf = (students: Student[]): string[] =>
  students.map((_, index) => nicknameFor(1001 + index));

export type Place = { x: number; y: number };

export type Geometry = {
  plot: Plot;
  /** The circles of the picture from the left to the right. */
  circles: Circle[];
  /** The height of the canvas, from which the strip below the plot is found. */
  height: number;
};

/**
 * Opens the chart of the students with the recorder of the lines and waits for
 * all circles. Returns the plot area and the circles in pixels of the canvas.
 */
export const openSplitChart = async (
  page: Page,
  baseURL: string,
  request: Parameters<typeof openWithLines>[2],
  apiURL: string,
  students: Student[],
): Promise<Geometry> => {
  await openWithLines(page, baseURL, request, apiURL, students);
  await expect
    .poll(async () => (await readPicture(page)).circles.length)
    .toBe(students.length);
  const box = await chartBox(page);

  return {
    plot: plotOf((await readLines(page)).lines),
    circles: [...(await readPicture(page)).circles].sort(
      (a, b) => a.x - b.x || a.y - b.y,
    ),
    height: box.height,
  };
};

/** Where in the strip below the plot a press starts a vertical split. */
export const xStrip = (geometry: Geometry, x: number): Place => ({
  x,
  y: geometry.height - 8,
});

/** Where in the strip left of the plot a press starts a horizontal split. */
export const yStrip = (y: number): Place => ({ x: 8, y });

/** The middle between two numbers, in whole pixels (a mouse event has no fractions). */
export const middle = (a: number, b: number): number => Math.round((a + b) / 2);

/** A place in the corner below and left of the plot, outside both strips of the axis lines. */
export const cornerBelow = (geometry: Geometry): Place => ({
  x: 12,
  y: geometry.height - 12,
});

/** A place in the corner above and left of the plot. */
export const cornerAbove: Place = { x: 12, y: 3 };

const absolute = async (page: Page, place: Place): Promise<Place> => {
  const box = await chartBox(page);

  return { x: box.x + place.x, y: box.y + place.y };
};

/** Presses a mouse button at a place of the canvas (the pointer is moved there first). */
export const press = async (
  page: Page,
  place: Place,
  button: "left" | "right" | "middle" = "left",
): Promise<void> => {
  const target = await absolute(page, place);
  await page.mouse.move(target.x, target.y);
  await page.mouse.down({ button });
};

/** Moves the pointer to a place of the canvas in a few steps. */
export const moveTo = async (
  page: Page,
  place: Place,
  steps = 6,
): Promise<void> => {
  const target = await absolute(page, place);
  await page.mouse.move(target.x, target.y, { steps });
};

/** Releases the button. */
export const release = (
  page: Page,
  button: "left" | "right" | "middle" = "left",
): Promise<void> => page.mouse.up({ button });

/** A whole drag: press, move in steps, release. */
export const drag = async (
  page: Page,
  from: Place,
  to: Place,
  options: { button?: "left" | "right" | "middle"; steps?: number } = {},
): Promise<void> => {
  await press(page, from, options.button);
  await moveTo(page, to, options.steps);
  await release(page, options.button);
};

/** The box of the pixels drawn on the overlay of the split plugin, or null when it is empty. */
export type Ink = { left: number; right: number; top: number; bottom: number };

export const overlayInk = (page: Page): Promise<Ink | null> =>
  page
    .locator("canvas.canvas-split-overlay")
    .evaluate((canvas: HTMLCanvasElement) => {
      const { data, width, height } = canvas
        .getContext("2d")!
        .getImageData(0, 0, canvas.width, canvas.height);
      let left = Number.POSITIVE_INFINITY;
      let right = -1;
      let top = Number.POSITIVE_INFINITY;
      let bottom = -1;
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          if (data[(y * width + x) * 4 + 3] > 0) {
            left = Math.min(left, x);
            right = Math.max(right, x);
            top = Math.min(top, y);
            bottom = Math.max(bottom, y);
          }
        }
      }

      return right < 0 ? null : { left, right, top, bottom };
    });

/** The x of every split line of the picture, rounded, left to right. */
export const verticalXs = async (page: Page): Promise<number[]> =>
  (await splitsOf(page))
    .filter((line) => line.x1 === line.x2)
    .map((line) => line.x1);

/** The y of every horizontal split line of the picture, rounded, top to bottom. */
export const horizontalYs = async (page: Page): Promise<number[]> =>
  (await splitsOf(page))
    .filter((line) => line.y1 === line.y2)
    .map((line) => line.y1)
    .sort((a, b) => a - b);

/** Waits until the picture shows exactly this many split lines and delete labels. */
export const expectLines = async (page: Page, count: number): Promise<void> => {
  await expect.poll(async () => (await splitsOf(page)).length).toBe(count);
  await expect.poll(async () => (await crossesOf(page)).length).toBe(count);
};

/** The letters of the groups on the chart, left to right. */
export const letterTexts = async (page: Page): Promise<string[]> =>
  (await lettersOf(page)).map((letter) => letter.text);
