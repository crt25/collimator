import { APIRequestContext, Locator, Page } from "@playwright/test";
import { expect } from "../../helpers";
import { stubAppHtml } from "../task/solve-submit-stub-app";
import { createStoredTask } from "../task/task-form-fields-helpers";
import {
  createStoredClass,
  createStoredLesson,
  unique,
} from "../sessions/session-form-fields-helpers";

export {
  analysisPaths,
  getAnalysisLesson,
} from "./form-selects-and-inputs-analysis-helpers";
export type { AnalysisLesson } from "./form-selects-and-inputs-analysis-helpers";
export { chooseFrench } from "../task/solve-load-helpers";
export {
  expectKnownDefect,
  openCreateForm as openTaskCreate,
  openDetailForm as openTaskDetail,
} from "../task/task-form-fields-helpers";
export { createStoredTask, createStoredClass, createStoredLesson, unique };

/** The filters of the analysis page: the option, the form and its label. */
export type Criterion = {
  option: string;
  form: string;
  name: string;
  label: string;
  labelFrench: string;
};

export const criteria: Record<string, Criterion> = {
  condition: {
    option: "condition",
    form: "condition-filter-form",
    name: "If",
    label: "Number of conditions",
    labelFrench: "Nombre de conditions",
  },
  expression: {
    option: "expression",
    form: "expression-filter-form",
    name: "Expression",
    label: "Number of expressions",
    labelFrench: "Nombre d'expressions",
  },
  customFunctionCall: {
    option: "customFunctionCall",
    form: "customfunctioncall-filter-form",
    name: "Custom Function Calls",
    // the double s is the shipped text
    label: "Number of custom function callss",
    labelFrench: "Nombre d'appels de fonctions personnelles",
  },
  builtInFunctionCall: {
    option: "builtInFunctionCall",
    form: "function-call-filter-form",
    name: "Built-in Function Calls",
    label: "Number of function calls",
    labelFrench: "Nombre d’appels de fonction",
  },
  functionDeclaration: {
    option: "functionDeclaration",
    form: "function-declaration-filter-form",
    name: "Function Declaration",
    label: "Number of function declarations",
    labelFrench: "Nombre de déclarations de fonctions",
  },
  loop: {
    option: "loop",
    form: "loop-filter-form",
    name: "Loop",
    label: "Number of loops",
    labelFrench: "Nombre de boucles",
  },
  statement: {
    option: "statement",
    form: "statement-filter-form",
    name: "Statement",
    label: "Number of statements",
    labelFrench: "Nombre de déclarations",
  },
  test: {
    option: "test",
    form: "test-filter-form",
    name: "Passed Tests",
    label: "Number of passed tests",
    labelFrench: "Nombre de tests réussis",
  },
};

/**
 * The embedded app of every solution shown on the page is replaced by a page
 * which does nothing, so that its errors do not cover the controls.
 */
export const stubApps = async (page: Page): Promise<void> => {
  await page.route("**/scratch/**", (route) =>
    route.request().resourceType() === "document"
      ? route.fulfill({ contentType: "text/html", body: stubAppHtml })
      : route.fallback(),
  );
};

const openSelectList = (page: Page): Locator =>
  page.locator('[data-scope="select"][data-part="content"][data-state="open"]');

/** The checkbox "Automatic Grouping" of the analysis page. */
export const groupingBox = (page: Page): Locator =>
  page.getByRole("checkbox", { name: "Automatic Grouping" });

export const groupingRoot = (page: Page): Locator =>
  page.locator('[data-scope="checkbox"][data-part="root"]').filter({
    hasText: "Automatic Grouping",
  });

export const computingText = "Computing groups, please be patient.";

/** Opens the analysis page and waits until the chart has been drawn. */
export const openAnalysis = async (
  page: Page,
  baseURL: string,
  path: string,
): Promise<void> => {
  await page.goto(`${baseURL}${path}`);
  // the page fetches the solutions first; under load the chart can take longer than the default wait
  await expect(page.getByTestId("analysis-chart")).toBeVisible({
    timeout: 30_000,
  });
  await expect(groupingBox(page)).toBeVisible();
  await expect(page.getByText(computingText)).toHaveCount(0);
};

/** Adds a filter through the select "Filtering Criteria" and returns its form. */
export const addFilter = async (
  page: Page,
  criterion: Criterion,
): Promise<Locator> => {
  await page.getByTestId("add-filter").locator('[data-part="trigger"]').click();
  await openSelectList(page)
    .getByTestId(`select-option-${criterion.option}`)
    .click();
  const form = page.getByTestId(criterion.form);
  await expect(form).toBeVisible();

  return form;
};

/** The two thumbs of the range in the form: the lower one first. */
export const thumbs = (form: Locator): Locator => form.getByRole("slider");

/** The text "min - max" above the slider. */
export const readOut = (form: Locator): Locator =>
  form.getByText(/^-?\w+ - -?\w+$/);

/** The track of the slider. */
export const track = (form: Locator): Locator =>
  form.locator('[data-scope="slider"][data-part="track"]');

/** The values of both thumbs. */
export const thumbValues = (form: Locator): Promise<string[]> =>
  thumbs(form).evaluateAll((items) =>
    items.map((item) => item.getAttribute("aria-valuenow") ?? ""),
  );

/** Asserts the read-out and both thumbs agree on one pair of values. */
export const expectRange = async (
  form: Locator,
  min: number,
  max: number,
): Promise<void> => {
  await expect(readOut(form)).toHaveText(`${min} - ${max}`);
  await expect(thumbs(form).nth(0)).toHaveAttribute("aria-valuenow", `${min}`);
  await expect(thumbs(form).nth(1)).toHaveAttribute("aria-valuenow", `${max}`);
};

/** Presses a key while the thumb has the focus. */
export const press = async (
  page: Page,
  thumb: Locator,
  key: string,
  times = 1,
): Promise<void> => {
  await thumb.focus();
  for (let i = 0; i < times; i++) {
    await page.keyboard.press(key);
  }
};

/** Chooses a sub-task in the select "Sub-task Selection". */
export const chooseSubTask = async (
  page: Page,
  subTask: string,
): Promise<void> => {
  await page
    .getByTestId("select-subtask")
    .locator('[data-part="trigger"]')
    .click();
  await openSelectList(page).getByTestId(`select-option-${subTask}`).click();
  await expect(
    page
      .getByTestId("select-subtask")
      .locator('[data-scope="select"][data-part="value-text"]'),
  ).toHaveText(subTask);
};

/** Chooses a function of the filter of built-in function calls ("" is any function). */
export const chooseFunction = async (
  page: Page,
  name: string,
): Promise<void> => {
  const select = page.getByTestId("functionName");
  await select.locator('[data-part="trigger"]').click();
  await openSelectList(page).getByTestId(`select-option-${name}`).click();
  await expect(
    select.locator('[data-scope="select"][data-part="value-text"]'),
  ).toHaveText(name === "" ? "Any function" : name);
};

/** The heading of an applied filter with its remove icon. */
export const filterHeading = (page: Page, criterion: Criterion): Locator =>
  page.locator("h4").filter({ hasText: criterion.name });

/** Removes an applied filter with the x next to its name. */
export const removeFilter = async (
  page: Page,
  criterion: Criterion,
): Promise<void> => {
  await filterHeading(page, criterion).locator("svg").click();
  await expect(page.getByTestId(criterion.form)).toHaveCount(0);
};

/** A point of the chart as read from its canvas. */
export type ChartPoint = {
  /** The number of the vertical grid line the point sits on, from the left, from 0. */
  tick: number;
  /** red (no test passes), purple (no tests or group), orange or green. */
  color: "red" | "purple" | "orange" | "green" | "other";
  /** A point which matches the filters is drawn solid, the others are faded. */
  solid: boolean;
};

/**
 * The points which the chart draws, left to right. The chart is a canvas: the
 * grid lines are found first, then the colour of the canvas around every
 * crossing of the middle row with a vertical line is read. A point which does
 * not match the filters is drawn with a quarter of the opacity.
 */
export const readChartPoints = (page: Page): Promise<ChartPoint[]> =>
  page
    .getByTestId("analysis-chart")
    .getByRole("img")
    .evaluate((canvas: HTMLCanvasElement): ChartPoint[] => {
      const { width, height } = canvas;
      const data = canvas
        .getContext("2d")!
        .getImageData(0, 0, width, height).data;
      const saturation = (i: number): number =>
        Math.max(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]) -
        Math.min(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
      const isGrid = (i: number): boolean =>
        data[i * 4 + 3] > 5 && data[i * 4 + 3] < 80 && saturation(i) < 30;
      const columns: number[] = [];
      for (let x = 0; x < width; x++) {
        let count = 0;
        for (let y = 0; y < height; y++) {
          if (isGrid(y * width + x)) count++;
        }
        if (count > height * 0.5) columns.push(x);
      }
      const rows: number[] = [];
      for (let y = 0; y < height; y++) {
        let count = 0;
        for (let x = 0; x < width; x++) {
          if (isGrid(y * width + x)) count++;
        }
        if (count > width * 0.4) rows.push(y);
      }
      // neighbouring lines of one grid line are one line
      const merge = (lines: number[]): number[] =>
        lines
          .reduce<number[][]>((groups, line) => {
            const last = groups[groups.length - 1];
            if (last && line - last[last.length - 1] <= 2) last.push(line);
            else groups.push([line]);

            return groups;
          }, [])
          .map((group) => Math.round((group[0] + group[group.length - 1]) / 2));
      const ticks = merge(columns);
      const middle = merge(rows);
      const row = middle[Math.floor(middle.length / 2)];
      const hue = (r: number, g: number, b: number): number => {
        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        const d = max - min;
        let h = 0;
        if (max === r) h = ((g - b) / d) % 6;
        else if (max === g) h = (b - r) / d + 2;
        else h = (r - g) / d + 4;

        return (h * 60 + 360) % 360;
      };
      const found: ChartPoint[] = [];
      ticks.forEach((column, tick) => {
        let pixels = 0;
        let maxAlpha = 0;
        const sum = [0, 0, 0];
        for (let y = row - 10; y <= row + 10; y++) {
          for (let x = column - 10; x <= column + 10; x++) {
            const i = y * width + x;
            if (data[i * 4 + 3] > 0 && saturation(i) > 60) {
              pixels++;
              maxAlpha = Math.max(maxAlpha, data[i * 4 + 3]);
              sum[0] += data[i * 4];
              sum[1] += data[i * 4 + 1];
              sum[2] += data[i * 4 + 2];
            }
          }
        }
        if (pixels < 10) {
          return;
        }
        const degrees = hue(sum[0] / pixels, sum[1] / pixels, sum[2] / pixels);
        let color: ChartPoint["color"] = "other";
        if (degrees < 20 || degrees > 340) color = "red";
        else if (degrees >= 20 && degrees < 70) color = "orange";
        else if (degrees >= 100 && degrees < 190) color = "green";
        else if (degrees >= 250 && degrees < 320) color = "purple";
        found.push({ tick, color, solid: maxAlpha > 160 });
      });

      return found;
    });

/** What a test needs to know of the points: how many are solid and how many are faded. */
export const chartSummary = async (
  page: Page,
): Promise<{ solid: number; faded: number }> => {
  const points = await readChartPoints(page);

  return {
    solid: points.filter((point) => point.solid).length,
    faded: points.filter((point) => !point.solid).length,
  };
};

/** A lesson with a task and no solution: the analysis page of it has no point. */
export const createEmptyLesson = async (
  request: APIRequestContext,
  apiURL: string,
): Promise<{ classId: number; sessionId: number; taskId: number }> => {
  const classId = await createStoredClass(
    request,
    apiURL,
    unique("range empty class"),
  );
  const taskId = await createStoredTask(request, apiURL, {
    title: unique("range empty task"),
    description: "A stored description.",
  });
  const lesson = await createStoredLesson(request, apiURL, {
    classId,
    title: unique("range empty lesson"),
    taskIds: [taskId],
    isAnonymous: true,
  });

  return { classId, sessionId: lesson.sessionId, taskId };
};

/** Drags a thumb with the mouse to a share (0 to 1) of the width of the track. */
export const dragThumb = async (
  page: Page,
  thumb: Locator,
  form: Locator,
  share: number,
): Promise<void> => {
  const box = (await thumb.boundingBox())!;
  const line = (await track(form).boundingBox())!;
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width / 2, y);
  await page.mouse.down();
  await page.mouse.move(line.x + line.width * share, y, { steps: 6 });
  await page.mouse.up();
};

/** Clicks the track at a share (0 to 1) of its width. */
export const clickTrack = async (
  page: Page,
  form: Locator,
  share: number,
): Promise<void> => {
  const line = (await track(form).boundingBox())!;
  await page.mouse.click(line.x + line.width * share, line.y + line.height / 2);
};
