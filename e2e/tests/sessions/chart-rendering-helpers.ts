/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { Page } from "@playwright/test";
import { expect } from "../../helpers";
import {
  chartBox,
  openChart,
  readPicture,
  recordPicture,
  type Circle,
  type Student,
} from "./chart-points-helpers";

export { expect };
export {
  chartBox,
  openChart,
  readPicture,
  recordPicture,
  referenceAnalysis,
  studentAnalysis,
  type Circle,
  type Student,
} from "./chart-points-helpers";

/** A straight line which the chart drew, in pixels of the canvas. */
export type Line = {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  width: number;
  colour: string;
};

/** A text which the chart drew, with the font and the colour it used. */
export type Written = {
  text: string;
  x: number;
  y: number;
  size: number;
  colour: string;
  align: string;
  baseline: string;
};

/**
 * Records the lines and the texts of the last picture of the chart, with
 * their widths, fonts and colours (the annotations are drawn as such).
 * Call before the page is opened.
 */
export const recordLines = async (page: Page): Promise<void> => {
  await page.addInitScript(() => {
    type Log = { lines: unknown[]; texts: unknown[]; frames: number };
    const holder = window as unknown as { lineLog: Log };
    holder.lineLog = { lines: [], texts: [], frames: 0 };
    const proto = CanvasRenderingContext2D.prototype;
    const isChart = (context: CanvasRenderingContext2D): boolean =>
      context.canvas.dataset.pcSection === "canvas";
    let start: number[] = [0, 0];
    // a point in pixels of the page window of the canvas, with the transform of the context
    const place = (
      context: CanvasRenderingContext2D,
      x: number,
      y: number,
    ): number[] => {
      const matrix = context.getTransform();
      const ratio = context.canvas.width / context.canvas.clientWidth;

      return [
        (matrix.a * x + matrix.c * y + matrix.e) / ratio,
        (matrix.b * x + matrix.d * y + matrix.f) / ratio,
      ];
    };

    const clearRect = proto.clearRect;
    proto.clearRect = function (x, y, width, height): void {
      if (isChart(this) && width > 100) {
        holder.lineLog = {
          lines: [],
          texts: [],
          frames: holder.lineLog.frames + 1,
        };
      }

      return clearRect.call(this, x, y, width, height);
    };

    const moveTo = proto.moveTo;
    proto.moveTo = function (x, y): void {
      start = place(this, x, y);

      return moveTo.call(this, x, y);
    };

    const lineTo = proto.lineTo;
    proto.lineTo = function (x, y): void {
      const end = place(this, x, y);
      if (isChart(this)) {
        holder.lineLog.lines.push({
          x1: start[0],
          y1: start[1],
          x2: end[0],
          y2: end[1],
          width: this.lineWidth,
          colour: String(this.strokeStyle),
        });
      }
      start = end;

      return lineTo.call(this, x, y);
    };

    const fillText = proto.fillText;
    proto.fillText = function (text, x, y, maxWidth): void {
      if (isChart(this)) {
        holder.lineLog.texts.push({
          text,
          x: place(this, x, y)[0],
          y: place(this, x, y)[1],
          size: Number(/(\d+(?:\.\d+)?)px/.exec(this.font)?.[1] ?? 0),
          colour: String(this.fillStyle),
          align: this.textAlign,
          baseline: this.textBaseline,
        });
      }

      return maxWidth === undefined
        ? fillText.call(this, text, x, y)
        : fillText.call(this, text, x, y, maxWidth);
    };

    // every circle ever drawn since the history was last cleared
    const history = window as unknown as {
      arcHistory: number[][];
      markerLog: unknown[];
    };
    history.arcHistory = [];
    history.markerLog = [];
    const arc = proto.arc;
    proto.arc = function (
      x,
      y,
      radius,
      ...rest: [number, number, boolean?]
    ): void {
      if (isChart(this) && radius > 3) {
        history.arcHistory.push([x, y, radius]);
      }

      return arc.call(this, x, y, radius, ...rest);
    };

    // the pixels of the images (stars and reference symbols) drawn as points
    const drawImage = proto.drawImage as (...args: unknown[]) => void;
    proto.drawImage = function (...args: unknown[]): void {
      const [image] = args as [HTMLCanvasElement];
      if (isChart(this) && image instanceof HTMLCanvasElement) {
        const { data } = image
          .getContext("2d")!
          .getImageData(0, 0, image.width, image.height);
        const rows: string[] = [];
        for (let row = 0; row < image.height; row++) {
          let line = "";
          for (let column = 0; column < image.width; column++) {
            line +=
              data[(row * image.width + column) * 4 + 3] > 100 ? "#" : ".";
          }
          rows.push(line);
        }
        history.markerLog.push({
          width: image.width,
          height: image.height,
          rows,
        });
      }

      return drawImage.apply(this, args);
    };
  });
};

/** The lines and texts of the picture the chart shows now. */
export const readLines = (
  page: Page,
): Promise<{ lines: Line[]; texts: Written[]; frames: number }> =>
  page.evaluate(
    () =>
      (
        window as unknown as {
          lineLog: { lines: Line[]; texts: Written[]; frames: number };
        }
      ).lineLog,
  );

/** Opens the chart of students and records the lines too. */
export const openWithLines = async (
  page: Page,
  baseURL: string,
  request: Parameters<typeof openChart>[2],
  apiURL: string,
  students: Student[],
  references?: Parameters<typeof openChart>[5],
) => {
  await recordLines(page);

  return openChart(page, baseURL, request, apiURL, students, references);
};

export const circlesNow = async (page: Page): Promise<Circle[]> =>
  (await readPicture(page)).circles;

export { recordPicture as recordCircles };
export const boxOfChart = chartBox;

/** The plot area of the picture, found from the grid lines. */
export type Plot = { left: number; right: number; top: number; bottom: number };

/** The grid lines are the thin pale ones; the plot area is their extent. */
export const plotOf = (lines: Line[]): Plot => {
  const grid = lines.filter(
    (line) => line.width === 1 && line.colour === "rgba(0, 0, 0, 0.1)",
  );
  const vertical = grid.filter((line) => line.x1 === line.x2);
  const horizontal = grid.filter((line) => line.y1 === line.y2);

  return {
    left: Math.min(...vertical.map((line) => line.x1)),
    right: Math.max(...vertical.map((line) => line.x1)),
    top: Math.min(...horizontal.map((line) => line.y1)),
    bottom: Math.max(...horizontal.map((line) => line.y1)),
  };
};

/** A split line as the ends of its box, rounded to whole pixels. */
export type Split = { x1: number; y1: number; x2: number; y2: number };

/**
 * The split lines of the picture, as left, top, right and bottom end: the
 * annotation lines are the only ones with the width 2 inside the plot area.
 */
export const splitsOf = async (page: Page): Promise<Split[]> => {
  const { lines } = await readLines(page);
  const plot = plotOf(lines);

  return lines
    .filter((line) => line.width === 2 && line.x1 <= plot.right + 2)
    .map((line) => ({
      x1: Math.round(Math.min(line.x1, line.x2)),
      y1: Math.round(Math.min(line.y1, line.y2)),
      x2: Math.round(Math.max(line.x1, line.x2)),
      y2: Math.round(Math.max(line.y1, line.y2)),
    }))
    .sort((a, b) => a.x1 - b.x1 || a.y1 - b.y1);
};

/** The delete labels ("x") of the picture, with their place and colour. */
export const crossesOf = async (page: Page): Promise<Written[]> =>
  (await readLines(page)).texts
    .filter((text) => text.text === "x" && text.size === 25)
    .sort((a, b) => a.x - b.x || a.y - b.y);

/** The group letters of the picture (the other texts of size 25), left to right. */
export const lettersOf = async (page: Page): Promise<Written[]> =>
  (await readLines(page)).texts
    .filter((text) => text.text !== "x" && text.size === 25)
    .sort((a, b) => a.x - b.x || a.y - b.y);

/** Clicks in the strip left of the plot, where the y axis numbers stand: a horizontal split. */
export const clickYStrip = async (page: Page, y: number): Promise<void> => {
  const box = await chartBox(page);
  await page.mouse.click(box.x + 8, box.y + y);
};

/** Clicks the delete label at the place the picture shows it. */
export const clickCross = async (
  page: Page,
  place: { x: number; y: number },
): Promise<void> => {
  const box = await chartBox(page);
  await page.mouse.click(box.x + place.x, box.y + place.y);
};

/** Moves the mouse to a place of the picture, in a first step away from it. */
export const pointAt = async (
  page: Page,
  place: { x: number; y: number },
): Promise<void> => {
  const box = await chartBox(page);
  await page.mouse.move(box.x + 1, box.y + 1);
  await page.mouse.move(box.x + place.x, box.y + place.y);
};

/** The circles drawn since the history was cleared (centre and radius of each). */
export const arcsSeen = (page: Page): Promise<number[][]> =>
  page.evaluate(
    () => (window as unknown as { arcHistory: number[][] }).arcHistory,
  );

/** Forgets the circles drawn so far. */
export const clearArcs = (page: Page): Promise<void> =>
  page.evaluate(() => {
    (window as unknown as { arcHistory: number[][] }).arcHistory = [];
  });

/** The pixels (the rows of "#" and ".") of the marker images drawn since the last clear. */
export type Marker = { width: number; height: number; rows: string[] };

export const markersSeen = (page: Page): Promise<Marker[]> =>
  page.evaluate(() => (window as unknown as { markerLog: Marker[] }).markerLog);

export const clearMarkers = (page: Page): Promise<void> =>
  page.evaluate(() => {
    (window as unknown as { markerLog: Marker[] }).markerLog = [];
  });

/** How many pixels of the marker are filled. */
export const filledOf = (marker: Marker): number =>
  marker.rows.join("").split("#").length - 1;

/**
 * How many separate filled arcs the marker has on a ring around its centre
 * (a five spike star has five between the inner and the outer radius).
 */
export const arcsOnRing = (marker: Marker, radius: number): number => {
  const steps = 720;
  // the star is drawn about one pixel below the middle of its image
  const centreX = marker.width / 2;
  const centreY = marker.height / 2 + 1;
  const filled: boolean[] = [];
  for (let step = 0; step < steps; step++) {
    const angle = (step / steps) * 2 * Math.PI;
    const column = Math.round(centreX + radius * Math.cos(angle) - 0.5);
    const row = Math.round(centreY + radius * Math.sin(angle) - 0.5);
    filled.push(marker.rows[row]?.[column] === "#");
  }
  let runs = 0;
  for (let step = 0; step < steps; step++) {
    if (filled[step] && !filled[(step + steps - 1) % steps]) {
      runs++;
    }
  }

  return runs;
};
