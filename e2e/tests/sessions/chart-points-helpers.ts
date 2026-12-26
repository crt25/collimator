/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { Page } from "@playwright/test";
import { expect } from "../../helpers";
import {
  analysesBody,
  analysisLesson,
  analysisPageOf,
  answerAnalyses,
  studentAnalysis,
  subtaskSelect,
  type Part,
} from "./analysis-page-helpers";
import type { Lesson } from "../task/solve-submit-helpers";
import type {
  CurrentStudentAnalysisDto,
  ReferenceAnalysisDto,
} from "@/api/collimator/generated/models";

export { expect };
export {
  analysesBody,
  analysisLesson,
  referenceAnalysis,
  studentAnalysis,
} from "./analysis-page-helpers";

/** How a fill or a stroke looks: its colour and whether it is a pattern. */
export type Paint = {
  kind: "solid" | "pattern";
  rgba: string;
  /** For a pattern: the number of pixels of the strong colour (tells the shapes apart). */
  ink?: number;
};

/** A circle of the picture. */
export type Circle = {
  x: number;
  y: number;
  r: number;
  fill: Paint;
  border: string;
  borderWidth: number;
};

/** A symbol (star or reference) of the picture, drawn as an image. */
export type Shape = {
  x: number;
  y: number;
  width: number;
  height: number;
  /** The pixels of the image which are yellow or black and opaque. */
  yellow: number;
  black: number;
  /** The category colour which fills most of the symbol, and whether it is drawn solid. */
  fill: "green" | "orange" | "red" | "purple" | "none";
  opaque: boolean;
};

/** A label of the legend, with the box in front of it. */
export type LegendEntry = {
  text: string;
  x: number;
  y: number;
  box: Paint | null;
  struck: boolean;
};

export type Picture = {
  circles: Circle[];
  symbols: Shape[];
  legend: LegendEntry[];
  /** Every text of the picture (legend, numbers of the axes, group letters). */
  texts: string[];
};

/**
 * The chart is a canvas: this records what the picture of the chart is made of
 * (circles, images, the legend), with the colours at the time of drawing.
 * Call before the page is opened.
 */
export const recordPicture = async (page: Page): Promise<void> => {
  await page.addInitScript(() => {
    type Holder = {
      pictureLog: {
        circles: unknown[];
        symbols: unknown[];
        texts: unknown[];
        lastRect: unknown;
        lastMove: number[] | null;
      };
    };
    const holder = window as unknown as Holder;
    const fresh = () => ({
      circles: [] as unknown[],
      symbols: [] as unknown[],
      texts: [] as unknown[],
      lastRect: null as unknown,
      lastMove: null as number[] | null,
    });
    holder.pictureLog = fresh();
    const patterns = new WeakMap<object, HTMLCanvasElement>();
    const proto = CanvasRenderingContext2D.prototype;
    const isChart = (context: CanvasRenderingContext2D): boolean =>
      context.canvas.dataset.pcSection === "canvas";

    // the colour which most pixels of a pattern have, and how many have it
    const dominantOf = (
      canvas: HTMLCanvasElement,
    ): { rgba: string; ink: number } => {
      const context = canvas.getContext("2d")!;
      const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
      const counts = new Map<string, number>();
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] > 0) {
          const key = `${data[i]},${data[i + 1]},${data[i + 2]},${(data[i + 3] / 255).toFixed(2)}`;
          counts.set(key, (counts.get(key) ?? 0) + 1);
        }
      }
      const [rgba, ink] = [...counts].sort((a, b) => b[1] - a[1])[0] ?? [
        "none",
        0,
      ];

      return { rgba, ink };
    };

    const paint = (style: unknown) => {
      if (typeof style === "string") {
        const hex = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(style);
        if (hex) {
          const [r, g, b] = hex.slice(1).map((part) => parseInt(part, 16));

          return { kind: "solid", rgba: `${r},${g},${b},1.00` };
        }
        const rgb = /^rgba?\(([^)]*)\)$/.exec(style);
        if (rgb) {
          const [r, g, b, a = "1"] = rgb[1].split(/[ ,/]+/).filter(Boolean);

          return {
            kind: "solid",
            rgba: `${r},${g},${b},${Number(a).toFixed(2)}`,
          };
        }

        return { kind: "solid", rgba: style };
      }
      const source = patterns.get(style as object);
      const found = source ? dominantOf(source) : { rgba: "unknown", ink: 0 };

      return { kind: "pattern", ...found };
    };

    const createPattern = proto.createPattern;
    proto.createPattern = function (image, repetition) {
      const result = createPattern.call(this, image, repetition);
      if (result && image instanceof HTMLCanvasElement) {
        patterns.set(result, image);
      }

      return result;
    };

    const clearRect = proto.clearRect;
    proto.clearRect = function (x, y, width, height): void {
      if (isChart(this) && width > 100) {
        holder.pictureLog = fresh();
      }

      return clearRect.call(this, x, y, width, height);
    };

    const arc = proto.arc;
    proto.arc = function (
      x,
      y,
      radius,
      ...rest: [number, number, boolean?]
    ): void {
      if (isChart(this) && radius > 3) {
        holder.pictureLog.circles.push({
          x,
          y,
          r: radius,
          fill: paint(this.fillStyle),
          border: paint(this.strokeStyle).rgba,
          borderWidth: this.lineWidth,
        });
      }

      return arc.call(this, x, y, radius, ...rest);
    };

    const drawImage = proto.drawImage as (...args: unknown[]) => void;
    proto.drawImage = function (...args: unknown[]): void {
      const [image, x, y, width, height] = args as [
        HTMLCanvasElement,
        number,
        number,
        number,
        number,
      ];
      if (isChart(this) && image instanceof HTMLCanvasElement) {
        const { data } = image
          .getContext("2d")!
          .getImageData(0, 0, image.width, image.height);
        let yellow = 0;
        let black = 0;
        const known: Record<string, number[]> = {
          green: [39, 174, 96],
          orange: [243, 156, 18],
          red: [231, 76, 60],
          purple: [155, 89, 182],
        };
        const tally: Record<string, number> = {
          green: 0,
          orange: 0,
          red: 0,
          purple: 0,
        };
        let strongest = 0;
        for (let i = 0; i < data.length; i += 4) {
          const [r, g, b, a] = [data[i], data[i + 1], data[i + 2], data[i + 3]];
          if (a > 200 && r > 220 && g > 170 && g < 215 && b < 60) yellow++;
          if (a > 200 && r < 40 && g < 40 && b < 40) black++;
          if (a > 20) {
            for (const [name, rgb] of Object.entries(known)) {
              if (
                Math.abs(r - rgb[0]) <= 12 &&
                Math.abs(g - rgb[1]) <= 12 &&
                Math.abs(b - rgb[2]) <= 12
              ) {
                tally[name]++;
                strongest = Math.max(strongest, a);
              }
            }
          }
        }
        const dominant = Object.entries(tally).sort((p, q) => q[1] - p[1])[0];
        // the library moves the origin to the point before it draws the image
        const matrix = this.getTransform();
        const ratio = this.canvas.width / this.canvas.clientWidth;
        holder.pictureLog.symbols.push({
          x: (matrix.a * (x + width / 2) + matrix.e) / ratio,
          y: (matrix.d * (y + height / 2) + matrix.f) / ratio,
          width,
          height,
          yellow,
          black,
          fill: dominant[1] > 0 ? dominant[0] : "none",
          opaque: strongest > 200,
        });
      }

      return drawImage.apply(this, args);
    };

    const rect = proto.rect;
    proto.rect = function (x, y, width, height): void {
      if (isChart(this)) {
        holder.pictureLog.lastRect = {
          width,
          height,
          box: paint(this.fillStyle),
        };
      }

      return rect.call(this, x, y, width, height);
    };

    const fillText = proto.fillText;
    proto.fillText = function (text, x, y, maxWidth): void {
      if (isChart(this)) {
        holder.pictureLog.texts.push({
          text,
          x,
          y,
          width: this.measureText(text).width,
          lastRect: holder.pictureLog.lastRect,
          struck: false,
        });
      }

      return maxWidth === undefined
        ? fillText.call(this, text, x, y)
        : fillText.call(this, text, x, y, maxWidth);
    };

    const moveTo = proto.moveTo;
    proto.moveTo = function (x, y): void {
      if (isChart(this)) {
        holder.pictureLog.lastMove = [x, y];
      }

      return moveTo.call(this, x, y);
    };

    const lineTo = proto.lineTo;
    proto.lineTo = function (x, y): void {
      const log = holder.pictureLog;
      if (isChart(this) && log.lastMove && log.texts.length > 0) {
        const last = log.texts[log.texts.length - 1] as {
          x: number;
          y: number;
          width: number;
          struck: boolean;
        };
        // the strike through a hidden label: a horizontal line over its text
        if (
          y === log.lastMove[1] &&
          Math.abs(log.lastMove[0] - last.x) < 2 &&
          Math.abs(Math.abs(x - log.lastMove[0]) - last.width) < 2
        ) {
          last.struck = true;
        }
      }

      return lineTo.call(this, x, y);
    };
  });
};

type RawText = {
  text: string;
  x: number;
  y: number;
  width: number;
  struck: boolean;
  lastRect: { width: number; height: number; box: Paint } | null;
};

/** The picture the chart shows now. */
export const readPicture = async (page: Page): Promise<Picture> => {
  const log = await page.evaluate(
    () =>
      (
        window as unknown as {
          pictureLog: {
            circles: Circle[];
            symbols: Shape[];
            texts: RawText[];
          };
        }
      ).pictureLog,
  );

  return {
    texts: log.texts.map((entry) => entry.text),
    circles: [...log.circles].sort((a, b) => a.x - b.x || b.y - a.y),
    symbols: [...log.symbols].sort((a, b) => a.x - b.x || b.y - a.y),
    // the legend boxes are 40 wide; the texts of the axes follow other shapes
    legend: log.texts
      .filter((entry) => entry.lastRect !== null && entry.lastRect.width === 40)
      .map((entry) => ({
        text: entry.text,
        x: entry.x,
        y: entry.y,
        box: entry.lastRect!.box,
        struck: entry.struck,
      })),
  };
};

export const green = "39,174,96";
export const orange = "243,156,18";
export const red = "231,76,60";
export const purple = "155,89,182";
export const black = "0,0,0";

/** What a student of the prepared lesson has: a program, tests, a star. */
export type Student = {
  statements?: number;
  parts?: Part[];
  /** One entry for every test of the task: passed or not (default: one passed test). */
  tests?: boolean[];
  starred?: boolean;
};

export const studentsOf = (
  lesson: Lesson,
  students: Student[],
): CurrentStudentAnalysisDto[] =>
  students.map((student, index) =>
    studentAnalysis(lesson, {
      studentId: 1001 + index,
      solutionId: 9001 + index,
      parts: student.parts ?? [{ statements: student.statements ?? 1 }],
      tests: student.tests,
      starred: student.starred,
    }),
  );

/** The solution id of the student with the number (0 for the first). */
export const solutionOf = (index: number): number => 9001 + index;

/**
 * Opens the analysis page of a new lesson in which the students (and the
 * reference solutions) have been analysed, and waits for the chart.
 */
export const openChart = async (
  page: Page,
  baseURL: string,
  request: Parameters<typeof analysisLesson>[0],
  apiURL: string,
  students: Student[],
  references:
    | ReferenceAnalysisDto[]
    | ((lesson: Lesson) => ReferenceAnalysisDto[]) = [],
) => {
  const lesson = await analysisLesson(request, apiURL);
  await recordPicture(page);
  const referenceList =
    typeof references === "function" ? references(lesson) : references;
  const answered = await answerAnalyses(
    page,
    lesson,
    analysesBody(studentsOf(lesson, students), referenceList),
  );
  await page.goto(`${baseURL}${analysisPageOf(lesson)}`);
  await subtaskSelect(page).waitFor();

  return { lesson, answered };
};

/** The circles of the picture, once there are `count` of them. */
export const circlesOf = async (page: Page): Promise<Circle[]> =>
  (await readPicture(page)).circles;

/** The canvas of the chart, scrolled to the top of the window, with its box. */
export const chartBox = async (page: Page) => {
  const canvas = page.getByTestId("analysis-chart").getByRole("img");
  await canvas.evaluate((element) =>
    element.scrollIntoView({ block: "start" }),
  );

  return (await canvas.boundingBox())!;
};

/** Moves the mouse onto a place of the picture (in pixels of the canvas). */
export const moveOnChart = async (
  page: Page,
  place: { x: number; y: number },
): Promise<void> => {
  const box = await chartBox(page);
  await page.mouse.move(box.x + 1, box.y + 1);
  await page.mouse.move(box.x + place.x, box.y + place.y);
};

/** The text of the tooltip of the chart while it shows. */
export const tooltipText = (page: Page) =>
  page
    .getByTestId("analysis-chart")
    .getByText("Number of")
    .first()
    .locator("xpath=ancestor::div[.//li or .//strong][1]");

/** Clicks the label of a legend entry (its box and text are one target). */
export const clickLegend = async (
  page: Page,
  entry: { x: number; y: number },
): Promise<void> => {
  const box = await chartBox(page);
  await page.mouse.move(box.x + 1, box.y + 1);
  await page.mouse.click(box.x + entry.x + 4, box.y + entry.y);
};

const known: [string, string][] = [
  [green, "green"],
  [orange, "orange"],
  [red, "red"],
  [purple, "purple"],
  [black, "black"],
];

/**
 * A paint in words: the category colour, "pattern" when it is not solid and
 * "faded" when it is drawn with a quarter of the opacity.
 */
export const named = (paint: Paint): string => {
  const [r, g, b, a] = paint.rgba.split(",").map(Number);
  const colour =
    known.find(([rgb]) =>
      rgb
        .split(",")
        .map(Number)
        .every((value, index) => Math.abs(value - [r, g, b][index]) <= 12),
    )?.[1] ?? paint.rgba;

  return [
    colour,
    ...(paint.kind === "pattern" ? ["pattern"] : []),
    ...(a < 0.5 ? ["faded"] : []),
  ].join(" ");
};

/** The look of every circle of the picture, left to right. */
export const looksOf = (picture: Picture): string[] =>
  picture.circles.map((circle) => named(circle.fill));

/** The names of the legend entries, top to bottom. */
export const legendOf = (picture: Picture): string[] =>
  picture.legend.map((entry) => entry.text);

/** The picture once the chart has drawn something (its axes at least). */
export const drawnPicture = async (page: Page): Promise<Picture> => {
  let picture = await readPicture(page);
  await expect
    .poll(async () => {
      picture = await readPicture(page);

      return picture.texts.length;
    })
    .toBeGreaterThan(0);

  return picture;
};
