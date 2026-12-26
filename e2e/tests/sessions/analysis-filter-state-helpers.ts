/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { Locator, Page } from "@playwright/test";
import { expect } from "../../helpers";
import {
  analysesBody,
  analysisLesson,
  comparisonTag,
  groupHeadings,
  nicknameFor,
  openWith,
  studentAnalysis,
  type Part,
} from "./analysis-page-helpers";
import type { Lesson } from "../task/solve-submit-helpers";
import type { CurrentStudentAnalysisDto } from "@/api/collimator/generated/models";

export { expect };
export {
  analysesBody,
  analysisLesson,
  chooseOption,
  chooseSubtask,
  comparisonTag,
  groupHeadings,
  groupingCheckbox,
  heading,
  nicknameFor,
  openWith,
  studentAnalysis,
  subtaskValue,
  toggleGrouping,
  type Part,
} from "./analysis-page-helpers";
export {
  addFilter,
  criteria,
  filterHeading,
  press,
  readOut,
  removeFilter,
  thumbs,
  type Criterion,
} from "../form/form-checkbox-and-ranges-helpers";

/** What a student of the prepared lesson has: statements and tests. */
export type Student = {
  statements: number;
  /** One entry for every test of the task: passed or not (default: one passed test). */
  tests?: boolean[];
  /** The program as parts of components (replaces `statements`). */
  parts?: Part[];
};

/** The analyses of students 1001, 1002, ... with solution ids 9001, 9002, ... */
export const studentsOf = (
  lesson: Lesson,
  students: (Student | Part[])[],
): CurrentStudentAnalysisDto[] =>
  students.map((student, index) => {
    const parts = Array.isArray(student)
      ? student
      : (student.parts ?? [{ statements: student.statements }]);

    return studentAnalysis(lesson, {
      studentId: 1001 + index,
      solutionId: 9001 + index,
      parts,
      tests: Array.isArray(student) ? undefined : student.tests,
    });
  });

/** Opens the analysis page of a new lesson in which the students have been analysed. */
export const openStudents = async (
  page: Page,
  baseURL: string,
  request: Parameters<typeof analysisLesson>[0],
  apiURL: string,
  students: (Student | Part[])[],
) => {
  const lesson = await analysisLesson(request, apiURL);
  await recordCircles(page);
  const answered = await openWith(
    page,
    baseURL,
    lesson,
    analysesBody(studentsOf(lesson, students)),
  );

  return { lesson, answered };
};

/** The name of the student with the number (0 for the first) as the tag shows it. */
export const nameOf = (index: number): string => nicknameFor(1001 + index);

/** The names of every tag under "Student solutions", in the order of the page. */
export const tagNames = (page: Page): Promise<string[]> =>
  page
    .getByRole("heading", { name: "Student solutions", exact: true })
    .locator("..")
    .locator("button")
    .allInnerTexts();

/** The cards of the selected solutions below the groups. */
export const cards = (page: Page): Locator =>
  page.locator("[data-testid^='star-analysis-']");

export const cardOf = (page: Page, solutionId: number): Locator =>
  page.getByTestId(`star-analysis-STUDENT:${solutionId}-button`);

/** The names of the applied filters, in the order of the list. */
export const appliedNames = (page: Page): Promise<string[]> =>
  page.locator("h4").allInnerTexts();

export const addFilterTrigger = (page: Page): Locator =>
  page.getByTestId("add-filter").locator("[data-part='trigger']");

export const addFilterValue = (page: Page): Locator =>
  page.getByTestId("add-filter").locator("[data-part='value-text']");

/** The values of the items of the open list, in the order of the list. */
export const openedOptions = (page: Page): Promise<string[]> =>
  page
    .locator(
      "[data-part='content'][data-state='open'] [data-testid^='select-option-']",
    )
    .evaluateAll((items) =>
      items.map((item) =>
        item.getAttribute("data-testid")!.replace("select-option-", ""),
      ),
    );

/** Opens the list of the select "Filtering Criteria" and reads what it offers. */
export const offeredFilters = async (page: Page): Promise<string[]> => {
  await addFilterTrigger(page).click();
  await expect(
    page.locator("[data-part='content'][data-state='open']"),
  ).toBeVisible();
  const values = await openedOptions(page);
  await page.keyboard.press("Escape");
  await expect(
    page.locator("[data-part='content'][data-state='open']"),
  ).toHaveCount(0);

  return values;
};

/** The current text of the select with the test id. */
export const selectValue = (page: Page, testId: string): Locator =>
  page.getByTestId(testId).locator("[data-part='value-text']");

/** The class of a tag: it differs between a selected and a not selected tag. */
export const tagClass = (page: Page, name: string): Promise<string> =>
  comparisonTag(page, name).evaluate((element) => element.className);

export { groupHeadings as groups };

// the chart: a canvas, read from the picture it holds

/**
 * Records the circles which the chart draws (the centre and the radius of the
 * last picture). Call before the page is opened.
 */
export const recordCircles = async (page: Page): Promise<void> => {
  await page.addInitScript(() => {
    const holder = window as unknown as { drawnCircles: number[][] };
    holder.drawnCircles = [];
    const proto = CanvasRenderingContext2D.prototype;
    const clearRect = proto.clearRect;
    const arc = proto.arc;
    proto.clearRect = function (x, y, width, height): void {
      if (this.canvas.dataset.pcSection === "canvas" && width > 100) {
        holder.drawnCircles = [];
      }

      return clearRect.call(this, x, y, width, height);
    };
    proto.arc = function (
      x,
      y,
      radius,
      ...rest: [number, number, boolean?]
    ): void {
      if (this.canvas.dataset.pcSection === "canvas" && radius > 3) {
        holder.drawnCircles.push([x, y, radius]);
      }

      return arc.call(this, x, y, radius, ...rest);
    };
  });
};

/** A point of the chart as it is drawn now. */
export type Drawn = {
  /** The centre, in pixels of the page window of the canvas. */
  x: number;
  y: number;
  /** Whether the point is drawn solid (it matches the filters) or faded. */
  solid: boolean;
  /** The ring around a selected point: none, black (chart selection) or yellow (comparison). */
  ring: "none" | "black" | "yellow";
};

/**
 * Reads every point of the picture left to right (and bottom to top for equal
 * places): a faded point is drawn with a quarter of the opacity, a selected one
 * with a ring around it.
 */
export const readDrawn = (page: Page): Promise<Drawn[]> =>
  page
    .getByTestId("analysis-chart")
    .getByRole("img")
    .evaluate((canvas: HTMLCanvasElement): Drawn[] => {
      const circles = (window as unknown as { drawnCircles: number[][] })
        .drawnCircles;
      const scale = canvas.width / canvas.clientWidth;
      const context = canvas.getContext("2d")!;
      const places = [
        ...new Map(
          circles.map(([x, y, radius]) => [
            `${Math.round(x)}/${Math.round(y)}`,
            [x, y, radius],
          ]),
        ).values(),
      ];

      return places
        .map(([x, y, radius]) => {
          const reach = Math.ceil((radius + 4) * scale);
          const left = Math.round(x * scale) - reach;
          const top = Math.round(y * scale) - reach;
          const size = reach * 2 + 1;
          const { data } = context.getImageData(left, top, size, size);
          let maxAlpha = 0;
          let black = 0;
          let yellow = 0;
          for (let row = 0; row < size; row++) {
            for (let column = 0; column < size; column++) {
              const distance = Math.hypot(column - reach, row - reach) / scale;
              const i = (row * size + column) * 4;
              const [r, g, b, a] = [
                data[i],
                data[i + 1],
                data[i + 2],
                data[i + 3],
              ];
              const saturation = Math.max(r, g, b) - Math.min(r, g, b);
              if (distance <= radius - 3 && a > 0 && saturation > 60) {
                maxAlpha = Math.max(maxAlpha, a);
              }
              if (distance >= radius - 1 && distance <= radius + 3 && a > 200) {
                if (r < 50 && g < 50 && b < 50) black++;
                if (r > 220 && g > 180 && g < 215 && b < 60) yellow++;
              }
            }
          }
          const ring: Drawn["ring"] =
            yellow > 20 ? "yellow" : black > 20 ? "black" : "none";

          return { x, y, solid: maxAlpha > 160, ring };
        })
        .sort((a, b) => a.x - b.x || b.y - a.y);
    });

/** What a test sees of the points: solid or faded, with or without a ring. */
export const looks = async (
  page: Page,
): Promise<{ solid: boolean; ring: Drawn["ring"] }[]> =>
  (await readDrawn(page)).map(({ solid, ring }) => ({ solid, ring }));

/**
 * Presses the mouse in the plot area of the chart at the centre of the circle
 * of a point of `readDrawn` plus a shift, moves to another place and releases it.
 */
export const dragOnChart = async (
  page: Page,
  from: { x: number; y: number },
  to: { x: number; y: number },
  options: { shift?: boolean } = {},
): Promise<void> => {
  const canvas = page.getByTestId("analysis-chart").getByRole("img");
  // the tooltip of the last point under the mouse stays over the chart and can
  // cover the place where the drag starts (on a narrow window it does): take
  // the mouse off the chart first and wait until the tooltip is gone
  await page.mouse.move(1, 1);
  await expect(
    page.getByTestId("analysis-chart").getByText("Number of Students"),
  ).toHaveCount(0);
  await canvas.evaluate((element) =>
    element.scrollIntoView({ block: "start" }),
  );
  const box = (await canvas.boundingBox())!;
  if (options.shift) {
    await page.keyboard.down("Shift");
  }
  await page.mouse.move(box.x + from.x, box.y + from.y);
  await page.mouse.down();
  await page.mouse.move(box.x + to.x, box.y + to.y, { steps: 6 });
  await page.mouse.up();
  if (options.shift) {
    await page.keyboard.up("Shift");
  }
};

export { clickNameInTooltip } from "./analysis-page-helpers";

/** Removes a solution from the comparison with the cross of its card. */
export const removeCard = (page: Page, solutionId: number): Promise<void> =>
  cardOf(page, solutionId)
    .locator("xpath=../..")
    .locator(":scope > button")
    .click();

/** The canvas of the chart, scrolled to the top of the window, with its box. */
const chartBox = async (page: Page) => {
  const canvas = page.getByTestId("analysis-chart").getByRole("img");
  await canvas.evaluate((element) =>
    element.scrollIntoView({ block: "start" }),
  );

  return (await canvas.boundingBox())!;
};

/**
 * Clicks in the strip below the plot, where the numbers of the x axis stand:
 * a vertical split line appears there.
 */
export const clickAxisStrip = async (page: Page, x: number): Promise<void> => {
  const box = await chartBox(page);
  await page.mouse.click(box.x + x, box.y + box.height - 8);
};

/** Clicks the cross which is drawn under a vertical split line. */
export const clickSplitCross = async (page: Page, x: number): Promise<void> => {
  const box = await chartBox(page);
  await page.mouse.click(box.x + x, box.y + box.height - 13);
};
