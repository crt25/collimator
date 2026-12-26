/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { Locator, Page } from "@playwright/test";
import { expect } from "../../helpers";
import {
  addFilter,
  criteria,
  readOut,
  thumbs,
  type Criterion,
} from "../form/form-checkbox-and-ranges-helpers";
import {
  actor,
  analysisLesson,
  callStatement,
  condition,
  declaration,
  listener,
  loop,
  openPrograms,
  sequence,
  simple,
  variable,
  type Node,
} from "./analysis-ast-mapping-helpers";
import {
  chooseOption,
  looks,
  readDrawn,
  recordCircles,
} from "./analysis-filter-state-helpers";
import { readTooltip, type ChartPoint } from "./analysis-page-helpers";

export { expect };
export {
  actor,
  analysisLesson,
  callStatement,
  declaration,
  listener,
  loop,
  openPrograms,
  sequence,
  simple,
  type Node,
};
export {
  addFilter,
  chooseFrench,
  criteria,
  filterHeading,
  press,
  readOut,
  removeFilter,
  thumbs,
} from "../form/form-checkbox-and-ranges-helpers";
export {
  addFilterTrigger,
  addFilterValue,
  chooseOption,
  looks,
  offeredFilters,
  openedOptions,
  recordCircles,
  selectValue,
} from "./analysis-filter-state-helpers";
export { openList } from "./analysis-filter-forms-helpers";

export const conditionCriterion: Criterion = criteria.condition;
export const loopCriterion: Criterion = criteria.loop;

/** One condition (`if` with an else branch) holding the statements. */
export const ifOf = (whenTrue: Node[] = [], whenFalse: Node[] = []): Node =>
  condition(variable(), sequence(whenTrue), sequence(whenFalse));

/** One loop holding the statements. */
export const loopOf = (body: Node[] = []): Node =>
  loop(variable(), sequence(body));

/** `count` conditions side by side. */
export const manyIfs = (count: number): Node[] =>
  Array.from({ length: count }, () => ifOf());

/** `count` loops side by side. */
export const manyLoops = (count: number): Node[] =>
  Array.from({ length: count }, () => loopOf());

/** A program of one actor with one listener holding the statements. */
export const programOf = (statements: Node[]): Node[] => [simple(statements)];

/** A program with `ifs` conditions and `loops` loops side by side. */
export const mixed = (ifs: number, loops: number): Node[] =>
  programOf([...manyIfs(ifs), ...manyLoops(loops)]);

/**
 * Opens the analysis page of a new lesson in which the programs have been
 * analysed (one student each), and which records the circles of the chart.
 */
export const openCounts = async (
  page: Page,
  baseURL: string,
  request: Parameters<typeof analysisLesson>[0],
  apiURL: string,
  programs: Node[][],
  references: Node[][] = [],
) => {
  const lesson = await analysisLesson(request, apiURL);
  await recordCircles(page);
  const answered = await openPrograms(
    page,
    baseURL,
    lesson,
    programs,
    references,
  );

  return { lesson, answered };
};

/** The form of the filter, added when it is not on the page yet. */
export const formOf = async (
  page: Page,
  criterion: Criterion,
): Promise<Locator> => {
  const form = page.getByTestId(criterion.form);
  if ((await form.count()) === 0) {
    return addFilter(page, criterion);
  }

  return form;
};

/** The values of both thumbs of the form as numbers. */
export const bounds = (form: Locator): Promise<number[]> =>
  thumbs(form).evaluateAll((items) =>
    items.map((item) => Number(item.getAttribute("aria-valuenow"))),
  );

/**
 * The lowest and the highest value the slider of the form reaches: the lower
 * thumb knows the lowest one, the upper thumb the highest one (each thumb is
 * kept from passing the other one).
 */
export const limits = (form: Locator): Promise<number[]> =>
  thumbs(form).evaluateAll((items) => [
    Number(items[0].getAttribute("aria-valuemin")),
    Number(items[1].getAttribute("aria-valuemax")),
  ]);

/** Reads "min - max" of the form as the text shows it. */
export const rangeText = (form: Locator): Locator => readOut(form);

/** Which of the points of the chart, from the left to the right, are drawn solid. */
export const solids = async (page: Page): Promise<boolean[]> =>
  (await looks(page)).map(({ solid }) => solid);

/** Puts a criterion on the x axis and waits until the select shows it. */
export const putOnX = async (page: Page, option: string): Promise<void> => {
  await chooseOption(page, "analysis-x-axis", option);
};

/** Puts a criterion on the y axis. */
export const putOnY = async (page: Page, option: string): Promise<void> => {
  await chooseOption(page, "analysis-y-axis", option);
};

export { readTooltip };
export { studentOf } from "./analysis-ast-mapping-helpers";
export { analysesBody } from "./analysis-page-helpers";
export { focusUntil } from "../robustness/data-loading-helpers";
export { expectKnownDefect } from "../form/form-checkbox-and-ranges-helpers";

/**
 * Whether the reference solution with `value` on the x axis is drawn solid.
 * Its symbol is not an arc of the recorder, so the picture of the chart is
 * read at its place: the places of the student points at `values` give the
 * scale of the axis (the y place is the same: all have one passed test).
 */
export const referenceSolid = async (
  page: Page,
  values: number[],
  value: number,
): Promise<boolean> => {
  const points = await readDrawn(page);
  const scale = (points[1].x - points[0].x) / (values[1] - values[0]);
  const x = points[0].x + (value - values[0]) * scale;

  return page
    .getByTestId("analysis-chart")
    .getByRole("img")
    .evaluate(
      (canvas: HTMLCanvasElement, [px, py]) => {
        const ratio = canvas.width / canvas.clientWidth;
        const reach = 14;
        const size = reach * 2 + 1;
        const { data } = canvas
          .getContext("2d")!
          .getImageData(
            Math.round(px * ratio) - reach,
            Math.round(py * ratio) - reach,
            size,
            size,
          );
        let maxAlpha = 0;
        for (let i = 0; i < data.length; i += 4) {
          const saturation =
            Math.max(data[i], data[i + 1], data[i + 2]) -
            Math.min(data[i], data[i + 1], data[i + 2]);
          if (data[i + 3] > 0 && saturation > 60) {
            maxAlpha = Math.max(maxAlpha, data[i + 3]);
          }
        }

        return maxAlpha > 160;
      },
      [x, points[0].y],
    );
};

export { nicknameFor } from "./analysis-page-helpers";
export { chartTooltip } from "./analysis-page-helpers";

/**
 * Like the sweep of the analysis helpers, but a hover whose tooltip does not
 * show (the mouse moved while the chart was drawn again) is made again, so
 * that one lost hover does not use up the time of the whole check.
 */
export const sweepChart = async (page: Page): Promise<ChartPoint[]> => {
  const canvas = page.getByTestId("analysis-chart").getByRole("img");
  await canvas.evaluate((element) =>
    element.scrollIntoView({ block: "start" }),
  );
  const box = (await canvas.boundingBox())!;
  const circles = await page.evaluate(
    () => (window as unknown as { chartCircles: number[][] }).chartCircles,
  );
  const places = [
    ...new Map(
      circles.map(([x, y]) => [`${Math.round(x)}/${Math.round(y)}`, [x, y]]),
    ).values(),
  ];
  const found = new Map<string, ChartPoint>();
  for (const [x, y] of places) {
    await expect(async () => {
      await page.mouse.move(box.x, box.y);
      await page.mouse.move(box.x + x, box.y + y);
      await expect
        .poll(async () => (await readTooltip(page)).length, { timeout: 1500 })
        .toBeGreaterThan(0);
    }).toPass({ timeout: 15000 });
    for (const point of await readTooltip(page)) {
      found.set(`${point.x}/${point.y}`, point);
    }
  }

  return [...found.values()].sort((a, b) => a.x - b.x || a.y - b.y);
};
