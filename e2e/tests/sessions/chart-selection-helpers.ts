/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { Page } from "@playwright/test";
import { expect } from "../../helpers";
import {
  openWithLines,
  plotOf,
  readLines,
  type Plot,
} from "./chart-rendering-helpers";
import {
  chartBox,
  readPicture,
  type Circle,
  type Student,
} from "./chart-points-helpers";
import {
  moveTo,
  press,
  release,
  type Place,
} from "./chart-split-lines-helpers";

export { expect };
export {
  chartBox,
  readPicture,
  type Circle,
  type Student,
} from "./chart-points-helpers";
export { plotOf, readLines, type Plot } from "./chart-rendering-helpers";
export {
  groupHeadings,
  groupingCheckbox,
  toggleGrouping,
} from "./analysis-page-helpers";
export {
  crossesOf,
  expectLines,
  middle,
  moveTo,
  press,
  release,
  splitsOf,
  verticalXs,
  xStrip,
  yStrip,
  type Place,
} from "./chart-split-lines-helpers";

/**
 * Five students from the left to the right: the first and the last fix the
 * axes (their points lie on the edge of the plot, where a press is refused),
 * the three between them lie inside the plot, each at another height.
 */
export const row: Student[] = [
  { statements: 1, tests: [false, false, false] },
  { statements: 3, tests: [true, true, false] },
  { statements: 5, tests: [true, false, false] },
  { statements: 7, tests: [true, true, false] },
  { statements: 9, tests: [true, true, true] },
];

/**
 * Four students from the left to the right: the first and the last fix the
 * axes, the second and the third lie inside the plot.
 */
export const four: Student[] = [
  { statements: 1, tests: [false, false, false] },
  { statements: 3, tests: [true, true, false] },
  { statements: 5, tests: [true, false, false] },
  { statements: 7, tests: [true, true, true] },
];

/** What the chart shows: the plot area and the circles in pixels of the canvas. */
export type Geometry = {
  plot: Plot;
  /** From the left to the right, the higher one first at the same x. */
  circles: Circle[];
  /** The height of the canvas. */
  height: number;
};

/** The geometry of the chart as it is drawn now. */
export const geometryNow = async (page: Page): Promise<Geometry> => ({
  plot: plotOf((await readLines(page)).lines),
  circles: (await readPicture(page)).circles,
  height: (await chartBox(page)).height,
});

/**
 * Opens the chart of the students (answered by the stub, so that the places
 * of the points are known) and waits until `points` circles are drawn.
 */
export const openSelectable = async (
  page: Page,
  baseURL: string,
  request: Parameters<typeof openWithLines>[2],
  apiURL: string,
  students: Student[],
  options: {
    points?: number;
    references?: Parameters<typeof openWithLines>[5];
  } = {},
) => {
  const opened = await openWithLines(
    page,
    baseURL,
    request,
    apiURL,
    students,
    options.references,
  );
  await expect
    .poll(async () => (await readPicture(page)).circles.length)
    .toBe(options.points ?? students.length);

  return { ...opened, geometry: await geometryNow(page) };
};

/** How each circle is bordered, from the left to the right. */
export type Border = "black" | "yellow" | "none";

export const bordersOf = async (page: Page): Promise<Border[]> =>
  (await readPicture(page)).circles.map((circle) => {
    if (circle.borderWidth !== 5) {
      return "none";
    }

    return circle.border === "0,0,0,1.00"
      ? "black"
      : circle.border === "241,196,15,1.00"
        ? "yellow"
        : "none";
  });

/** Waits until exactly the circles with these indexes have the black border. */
export const expectBlack = async (
  page: Page,
  indexes: number[],
  count: number,
): Promise<void> => {
  const want: Border[] = Array.from({ length: count }, (_, index) =>
    indexes.includes(index) ? "black" : "none",
  );
  await expect.poll(() => bordersOf(page)).toEqual(want);
};

/**
 * Takes the mouse off the chart and waits until its tooltip is gone: a tooltip
 * of the last point under the mouse can cover the place of the next press.
 */
export const leaveChart = async (page: Page): Promise<void> => {
  await page.mouse.move(1, 1);
  await expect(
    page.getByTestId("analysis-chart").getByText("Number of Students"),
  ).toHaveCount(0);
};

const absolute = async (page: Page, place: Place): Promise<Place> => {
  const box = await chartBox(page);

  return { x: box.x + place.x, y: box.y + place.y };
};

/** Clicks a place of the canvas (the mouse comes from outside the chart). */
export const clickAt = async (
  page: Page,
  place: Place,
  options: { button?: "left" | "right" | "middle" } = {},
): Promise<void> => {
  await leaveChart(page);
  const target = await absolute(page, place);
  await page.mouse.click(target.x, target.y, options);
};

/** A drag from one place of the canvas to another, with the mouse coming from outside. */
export const dragAt = async (
  page: Page,
  from: Place,
  to: Place,
  steps = 6,
): Promise<void> => {
  await leaveChart(page);
  await press(page, from);
  await moveTo(page, to, steps);
  await release(page);
};

/** Runs `action` while a key is held down. */
export const holding = async (
  page: Page,
  key: "Shift" | "Control" | "Alt",
  action: () => Promise<void>,
): Promise<void> => {
  await page.keyboard.down(key);
  try {
    await action();
  } finally {
    await page.keyboard.up(key);
  }
};

/** A square box of `reach` pixels around the centres of the circles, as a drag. */
export const around = (
  from: Place,
  to: Place,
  reach = 25,
): { from: Place; to: Place } => ({
  from: {
    x: Math.min(from.x, to.x) - reach,
    y: Math.min(from.y, to.y) - reach,
  },
  to: { x: Math.max(from.x, to.x) + reach, y: Math.max(from.y, to.y) + reach },
});

/** A place in the plot area which is far from every circle (the one with the most room). */
export const emptySpot = (geometry: Geometry, inset = 25): Place => {
  const { plot, circles } = geometry;
  let best: Place = { x: plot.left + 30, y: plot.top + 30 };
  let room = -1;
  for (let x = plot.left + inset; x <= plot.right - inset; x += 10) {
    for (let y = plot.top + inset; y <= plot.bottom - inset; y += 10) {
      const nearest = Math.min(
        ...circles.map(
          (circle) => Math.hypot(circle.x - x, circle.y - y) - circle.r,
        ),
      );
      if (nearest > room) {
        room = nearest;
        best = { x, y };
      }
    }
  }

  return best;
};

/** The pixels drawn on the overlay of the selection (the box of the translucent rectangle). */
export type Rectangle = {
  left: number;
  right: number;
  top: number;
  bottom: number;
  /** The highest alpha value (0 to 255) found. */
  alpha: number;
};

export const selectionInk = (page: Page): Promise<Rectangle | null> =>
  page
    .locator("canvas.canvas-select-overlay")
    .evaluate((canvas: HTMLCanvasElement) => {
      const { data, width, height } = canvas
        .getContext("2d")!
        .getImageData(0, 0, canvas.width, canvas.height);
      let left = Number.POSITIVE_INFINITY;
      let right = -1;
      let top = Number.POSITIVE_INFINITY;
      let bottom = -1;
      let alpha = 0;
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const value = data[(y * width + x) * 4 + 3];
          if (value > 0) {
            left = Math.min(left, x);
            right = Math.max(right, x);
            top = Math.min(top, y);
            bottom = Math.max(bottom, y);
            alpha = Math.max(alpha, value);
          }
        }
      }

      return right < 0 ? null : { left, right, top, bottom, alpha };
    });

/** The overlay canvases of the selection inside the chart wrapper. */
export const overlays = (page: Page) =>
  page.getByTestId("analysis-chart").locator("canvas.canvas-select-overlay");

/** True when the rectangle matches the wanted edges (a pixel more or less). */
export const nearBox = (
  found: Rectangle | null,
  want: { left: number; right: number; top: number; bottom: number },
  slack = 2,
): boolean =>
  found !== null &&
  Math.abs(found.left - want.left) <= slack &&
  Math.abs(found.right - want.right) <= slack &&
  Math.abs(found.top - want.top) <= slack &&
  Math.abs(found.bottom - want.bottom) <= slack;

/** The place of the circle as a place of the canvas, moved by a shift. */
export const beside = (circle: Circle, dx = 0, dy = 0): Place => ({
  x: Math.round(circle.x + dx),
  y: Math.round(circle.y + dy),
});

/**
 * The place of a circle as the chart draws it now, moved by a shift. A
 * selected point is drawn larger and moves the whole picture by a few pixels,
 * so the place is read again before every action.
 */
export const placeOf = async (
  page: Page,
  index: number,
  dx = 0,
  dy = 0,
): Promise<Place> => beside((await geometryNow(page)).circles[index], dx, dy);

/** A place of the plot far from every circle, as the chart draws it now. */
export const emptyNow = async (page: Page, inset = 25): Promise<Place> =>
  emptySpot(await geometryNow(page), inset);

/** Clicks a place of the page outside the chart (the bottom left corner of the window). */
export const clickElsewhere = async (page: Page): Promise<void> => {
  const size = page.viewportSize()!;
  await page.mouse.click(5, size.height - 5);
};

/**
 * Drags a box between two corners given as shifts from the centres of two
 * circles, with the places read from the picture just before the drag.
 */
export const dragBetween = async (
  page: Page,
  from: { index: number; dx: number; dy: number },
  to: { index: number; dx: number; dy: number },
): Promise<void> => {
  const start = await placeOf(page, from.index, from.dx, from.dy);
  const end = await placeOf(page, to.index, to.dx, to.dy);
  await dragAt(page, start, end);
};

/** The errors the page reported while `action` ran. */
export const errorsDuring = async (
  page: Page,
  action: () => Promise<void>,
): Promise<string[]> => {
  const seen: string[] = [];
  const listener = (error: Error): void => {
    seen.push(error.message);
  };
  page.on("pageerror", listener);
  try {
    await action();
  } finally {
    page.off("pageerror", listener);
  }

  return seen;
};
