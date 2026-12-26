/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { Locator, Page } from "@playwright/test";
import { expect } from "../../helpers";
import {
  chartBox,
  moveOnChart,
  readPicture,
  recordPicture,
} from "./chart-points-helpers";
import {
  analysesBody,
  analysisLesson,
  analysisPageOf,
  answerAnalyses,
  subtaskSelect,
} from "./analysis-page-helpers";
import type { Lesson } from "../task/solve-submit-helpers";
import type { CurrentAnalysesDto } from "@/api/collimator/generated/models";

export { expect };
export {
  analysisLesson,
  openChart,
  readPicture,
  referenceAnalysis,
  studentAnalysis,
  studentsOf,
  moveOnChart,
  chartBox,
  recordPicture,
  type Circle,
  type Student,
} from "./chart-points-helpers";
export { nicknameFor } from "./analysis-page-helpers";

/** The wrapper of the chart, which holds the canvas and the tooltip box. */
export const wrapper = (page: Page): Locator =>
  page.getByTestId("analysis-chart");

/**
 * The tooltip box: the last element of the chart wrapper. It has no test id
 * and no role, and it stays in the page (with opacity 0) while it is hidden.
 */
export const boxOf = (page: Page): Locator =>
  wrapper(page).locator(":scope > div").last();

/** A label and the value after it, as the two spans of a row hold them. */
export type Row = [string, string];

/** What the box lists for one group of a point. */
export type GroupBlock = {
  name: string;
  /** The count and the titles of the reference solutions (null: no section). */
  references: { count: string; titles: string[] } | null;
  /** The count and the names of the students, as `titles` (null: no section). */
  students: { count: string; titles: string[] } | null;
};

/** What the box shows for one point. */
export type PointBlock = { x: Row; y: Row; groups: GroupBlock[] };

export type BoxState = {
  opacity: string;
  left: string | null;
  top: string | null;
  points: PointBlock[];
};

/** Reads the box as it is now: its opacity, its place and its structured text. */
export const readBox = (page: Page): Promise<BoxState> =>
  wrapper(page).evaluate((element) => {
    const box = element.lastElementChild as HTMLElement;
    const spans = (row: Element): string[] =>
      [...row.querySelectorAll(":scope > span")].map(
        (span) => span.textContent ?? "",
      );
    const points = [...box.children].map((point) => {
      const [data, ...groups] = [...point.children];
      const [x, y] = [...data.children].map(spans);

      return {
        x: x as Row,
        y: y as Row,
        groups: groups.map((group) => {
          const [head, ...rest] = [...group.children];
          const block: GroupBlock = {
            name: spans(head)[1],
            references: null,
            students: null,
          };
          let section: { count: string; titles: string[] } | null = null;
          for (const row of rest) {
            const list = row.querySelector("ul");
            if (list && section) {
              section.titles = [...list.querySelectorAll("li")].map(
                (item) => item.textContent?.trim() ?? "",
              );
            } else {
              const [label, count] = spans(row);
              section = { count, titles: [] };
              if (/r\u00e9f\u00e9rence|reference/i.test(label)) {
                block.references = section;
              } else {
                block.students = section;
              }
            }
          }

          return block;
        }),
      };
    });

    return {
      opacity: getComputedStyle(box).opacity,
      left: box.style.left || null,
      top: box.style.top || null,
      points,
    };
  });

/** A place of the picture where a point is drawn (a circle or a symbol). */
export type Place = { x: number; y: number };

/**
 * The places of the points (circles and symbols) from left to right, once
 * there are `count` of them. Points of one column come from the lowest up.
 */
export const placesAfter = async (
  page: Page,
  count: number,
): Promise<Place[]> => {
  const read = async (): Promise<Place[]> => {
    const picture = await readPicture(page);

    return [...picture.circles, ...picture.symbols]
      .map(({ x, y }) => ({ x, y }))
      .sort((a, b) => a.x - b.x || b.y - a.y);
  };
  await expect.poll(async () => (await read()).length).toBe(count);

  return read();
};

/** Hovers a circle and waits until the box shows. */
export const hover = async (page: Page, place: Place): Promise<void> => {
  await moveOnChart(page, place);
  await expect(boxOf(page)).toHaveCSS("opacity", "1");
};

/** The bounding box of the tooltip box on the page. */
export const boxRect = async (page: Page) => (await boxOf(page).boundingBox())!;

/**
 * Moves the mouse in small steps from a place of the picture to a place of the
 * page, as a hand does, without a jump.
 */
export const walkTo = async (
  page: Page,
  from: { x: number; y: number },
  to: { x: number; y: number },
  steps = 12,
): Promise<void> => {
  const canvas = await chartBox(page);
  await page.mouse.move(canvas.x + from.x, canvas.y + from.y);
  await page.mouse.move(to.x, to.y, { steps });
};

/** A name or a title in the box (the part the click handler sits on). */
export const entry = (page: Page, text: string): Locator =>
  boxOf(page).locator("li").filter({ hasText: text }).locator("span").first();

/**
 * A place of the canvas where no point lies and where no tooltip box of a
 * point can lie (the box hangs below and to the right of its point).
 */
export const emptyPlace = async (
  page: Page,
  places: Place[],
): Promise<Place> => {
  const canvas = await chartBox(page);
  let best = { x: 40, y: 40, distance: -1 };
  for (let x = 40; x < canvas.width - 40; x += 40) {
    for (let y = 40; y < canvas.height - 40; y += 40) {
      const distance = Math.min(
        ...places.map((place) =>
          // the box lies in [x - 20, x + 220] by [y, y + 180] of its point
          x > place.x - 20 &&
          x < place.x + 220 &&
          y > place.y - 20 &&
          y < place.y + 180
            ? 0
            : Math.hypot(place.x - x, place.y - y),
        ),
      );
      if (distance > best.distance) {
        best = { x, y, distance };
      }
    }
  }

  return { x: best.x, y: best.y };
};

/**
 * Opens the analysis page of a new lesson for which the test builds the whole
 * answer (students with their own ids, pseudonyms and solution ids).
 */
export const openBody = async (
  page: Page,
  baseURL: string,
  request: Parameters<typeof analysisLesson>[0],
  apiURL: string,
  build: (lesson: Lesson) => CurrentAnalysesDto,
  options: { isAnonymous?: boolean } = {},
) => {
  const lesson = await analysisLesson(request, apiURL, options);
  await recordPicture(page);
  const answered = await answerAnalyses(page, lesson, build(lesson));
  await page.goto(`${baseURL}${analysisPageOf(lesson)}`);
  await subtaskSelect(page).waitFor();

  return { lesson, answered };
};

export { analysesBody };

/** The flags of `total` tests of which the first `passed` pass. */
export const passing = (passed: number, total: number): boolean[] =>
  Array.from({ length: total }, (_, index) => index < passed);

/** The place and the size of the tooltip box and of the canvas, on the page. */
export const pxOf = (value: string | null): number =>
  Number((value ?? "").replace("px", ""));

/**
 * Hovers the place, jumps with the mouse onto the name or the title in the
 * box (a hand is quicker than the gap below a small point) and clicks it.
 */
export const clickEntry = async (
  page: Page,
  place: Place,
  text: string,
): Promise<void> => {
  await hover(page, place);
  const target = entry(page, text);
  const rect = (await target.boundingBox())!;
  await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2);
  await expect(target).toBeVisible();
  await page.mouse.down();
  await page.mouse.up();
};

/** The cards of the solutions chosen for the comparison. */
export const cards = (page: Page): Locator =>
  page.locator("[data-testid^='star-analysis-']");
