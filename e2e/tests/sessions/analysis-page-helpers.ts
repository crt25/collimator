/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { APIRequestContext, Locator, Page } from "@playwright/test";
import { expect } from "../../helpers";
import {
  createStoredClass,
  createStoredLesson,
  createStoredTasks,
} from "./session-form-fields-helpers";
import { analysisDto, referenceDto } from "./progress-overview-helpers";
import type { Lesson } from "../task/solve-submit-helpers";
import type {
  CurrentAnalysesDto,
  CurrentStudentAnalysisDto,
  ReferenceAnalysisDto,
} from "@/api/collimator/generated/models";
import { getSolutionsControllerFindCurrentAnalysesV0Url } from "@/api/collimator/generated/endpoints/solutions/solutions";

export { expect };
export { nicknameFor } from "./progress-overview-helpers";

/** A lesson of an admin's class with `taskCount` tasks, made through the API. */
export const analysisLesson = async (
  request: APIRequestContext,
  apiURL: string,
  options: { isAnonymous?: boolean; taskCount?: number } = {},
): Promise<Lesson & { taskTitles: string[]; title: string }> => {
  const suffix = `${Date.now()} ${Math.random().toString(36).slice(2, 6)}`;
  const classId = await createStoredClass(
    request,
    apiURL,
    `analysis class ${suffix}`,
  );
  const taskTitles = Array.from(
    { length: options.taskCount ?? 1 },
    (_, index) => `analysis task ${index + 1} ${suffix}`,
  );
  const taskIds = await createStoredTasks(request, apiURL, taskTitles);
  const title = `analysis lesson ${suffix}`;
  const { sessionId } = await createStoredLesson(request, apiURL, {
    classId,
    title,
    taskIds,
    isAnonymous: options.isAnonymous ?? true,
  });

  return { classId, sessionId, taskIds, link: "", taskTitles, title };
};

export const analysisPageOf = (lesson: Lesson, taskId = lesson.taskIds[0]) =>
  `/class/${lesson.classId}/session/${lesson.sessionId}/task/${taskId}/analysis`;

/** The path of the request for the analyses of a task of the lesson. */
export const analysesPath = (lesson: Lesson, taskId = lesson.taskIds[0]) =>
  getSolutionsControllerFindCurrentAnalysesV0Url(
    lesson.classId,
    lesson.sessionId,
    taskId,
  );

/** A part of a program: the actor of one component with some statements. */
export type Part = { component?: string; statements: number };

/** A program tree: one actor per part, each with one listener and a sequence. */
export const program = (parts: Part[]) =>
  parts.map((part) => ({
    nodeType: "actor",
    ...(part.component === undefined ? {} : { componentId: part.component }),
    eventListeners: [
      {
        nodeType: "eventListener",
        condition: { event: "event_whenflagclicked", parameters: [] },
        action: {
          nodeType: "statement",
          statementType: "sequence",
          statements: Array.from({ length: part.statements }, () => ({
            nodeType: "statement",
            statementType: "break",
          })),
        },
      },
    ],
    functionDeclarations: [],
  }));

export const studentAnalysis = (
  lesson: Lesson,
  options: {
    studentId: number;
    parts: Part[];
    tests?: boolean[];
    solutionId: number;
    starred?: boolean;
  },
): CurrentStudentAnalysisDto => ({
  ...analysisDto({
    lesson,
    studentId: options.studentId,
    tests: options.tests ?? [true],
  }),
  genericAst: JSON.stringify(program(options.parts)),
  studentSolutionId: options.solutionId,
  isStudentSolution: true,
  isReferenceSolution: options.starred ?? false,
});

export const referenceAnalysis = (
  lesson: Lesson,
  options: { parts: Part[]; title?: string; initial?: boolean },
): ReferenceAnalysisDto => ({
  ...referenceDto(lesson),
  ...(options.title === undefined ? {} : { title: options.title }),
  isInitialTaskSolution: options.initial ?? false,
  genericAst: JSON.stringify(program(options.parts)),
});

export const analysesBody = (
  studentAnalyses: CurrentStudentAnalysisDto[],
  referenceAnalyses: ReferenceAnalysisDto[] = [],
): CurrentAnalysesDto => ({ studentAnalyses, referenceAnalyses });

/**
 * Answers the requests for the analyses of the task with what `body()` returns
 * at the time of the request, and records the addresses. `use` replaces the
 * body for the later requests.
 */
export const answerAnalyses = async (
  page: Page,
  lesson: Lesson,
  initial: CurrentAnalysesDto,
  taskId = lesson.taskIds[0],
) => {
  let body = initial;
  const urls: string[] = [];
  await page.route(
    (url) => url.pathname === analysesPath(lesson, taskId),
    (route) => {
      if (route.request().method() !== "GET") {
        return route.fallback();
      }
      urls.push(route.request().url());

      return route.fulfill({
        status: 200,
        contentType: "application/json",
        headers: { "Access-Control-Allow-Origin": "*" },
        body: JSON.stringify(body),
      });
    },
  );

  return {
    urls,
    use: (next: CurrentAnalysesDto) => {
      body = next;
    },
  };
};

export const subtaskSelect = (page: Page): Locator =>
  page.getByTestId("select-subtask");

/** The options of the open sub-task list (the page has other selects). */
export const subtaskOptions = (page: Page): Locator =>
  page.locator(
    "[data-part='content'][data-state='open'] [data-testid^='select-option-']",
  );

export const comparisonTag = (
  page: Page | Locator,
  name: string | RegExp,
): Locator =>
  page.getByRole(
    "button",
    typeof name === "string" ? { name, exact: true } : { name },
  );

export const chartTooltip = (page: Page): Locator =>
  page.getByTestId("analysis-chart").locator(".data");

export const breadcrumbOf = (page: Page): Locator =>
  page.getByRole("navigation", { name: "breadcrumb" });

/** The title of the task above the tabs (a paragraph, not a heading element). */
export const taskHeading = (page: Page, title: string): Locator =>
  page.locator("p").getByText(title, { exact: true });

export const heading = (page: Page, name: string): Locator =>
  page.getByRole("heading", { name, exact: true });

/** The headings of the groups under "Comparison". */
export const groupHeadings = (page: Page): Locator =>
  page.getByRole("heading", { name: /^Group: / });

export const analysisTab = (page: Page): Locator =>
  page.getByTestId("task-instance-analysis-tab");

export const subtaskTrigger = (page: Page): Locator =>
  subtaskSelect(page).locator("[data-part='trigger']");

/** What the sub-task select shows as its value. */
export const subtaskValue = (page: Page): Locator =>
  subtaskSelect(page).locator("[data-part='value-text']");

export const subtaskClear = (page: Page): Locator =>
  subtaskSelect(page).locator("[data-part='clear-trigger']");

/** Opens a select of the page (by the test id of its root) and chooses an option. */
export const chooseOption = async (
  page: Page,
  selectTestId: string,
  value: string,
): Promise<void> => {
  await page.getByTestId(selectTestId).locator("[data-part='trigger']").click();
  await page
    .locator("[data-part='content'][data-state='open']")
    .getByTestId(`select-option-${value}`)
    .click();
};

export const chooseSubtask = (page: Page, id: string): Promise<void> =>
  chooseOption(page, "select-subtask", id);

export type ChartPoint = { x: number; y: number; names: string[] };

/** The points the tooltip of the chart shows now (none while it is hidden). */
export const readTooltip = (page: Page): Promise<ChartPoint[]> =>
  page.getByTestId("analysis-chart").evaluate((wrapper) => {
    const tip = wrapper.querySelector(".data")?.parentElement?.parentElement;
    if (!tip || getComputedStyle(tip).opacity !== "1") {
      return [];
    }

    return [...tip.children].map((point) => {
      const values = [
        ...point.querySelectorAll(".data:first-child strong"),
      ].map((element) => element.textContent ?? "");

      return {
        x: Number(values[1]),
        y: Number(values[3]),
        names: [...point.querySelectorAll("li")].map(
          (item) => item.textContent?.trim() ?? "",
        ),
      };
    });
  });

/**
 * The chart is a canvas, so the places of its points are read from the circles
 * it draws: the recorder keeps the circles of the last picture of the chart.
 * Call before the page is opened.
 */
export const recordChartCircles = async (page: Page): Promise<void> => {
  await page.addInitScript(() => {
    const holder = window as unknown as { chartCircles: number[][] };
    holder.chartCircles = [];
    const proto = CanvasRenderingContext2D.prototype;
    const clearRect = proto.clearRect;
    const arc = proto.arc;
    proto.clearRect = function (x, y, width, height): void {
      if (this.canvas.dataset.pcSection === "canvas" && width > 100) {
        holder.chartCircles = [];
      }

      return clearRect.call(this, x, y, width, height);
    };
    proto.arc = function (
      x,
      y,
      radius,
      ...rest: [number, number, boolean?]
    ): void {
      if (this.canvas.dataset.pcSection === "canvas" && radius > 0) {
        holder.chartCircles.push([x, y]);
      }

      return arc.call(this, x, y, radius, ...rest);
    };
  });
};

/**
 * Hovers over every circle of the chart in turn and collects what the tooltip
 * shows for it, sorted by value.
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
    await page.mouse.move(box.x, box.y);
    await page.mouse.move(box.x + x, box.y + y);
    await expect
      .poll(async () => (await readTooltip(page)).length)
      .toBeGreaterThan(0);
    for (const point of await readTooltip(page)) {
      found.set(`${point.x}/${point.y}`, point);
    }
  }

  return [...found.values()].sort((a, b) => a.x - b.x || a.y - b.y);
};

/** The analyses of two students, 1001 and 1002, with a given set of parts. */
export const twoStudentAnalyses = (
  lesson: Lesson,
  first: Part[],
  second: Part[],
): CurrentStudentAnalysisDto[] => [
  studentAnalysis(lesson, { studentId: 1001, solutionId: 9001, parts: first }),
  studentAnalysis(lesson, { studentId: 1002, solutionId: 9002, parts: second }),
];

/** Opens the analysis page of the lesson's first task which gets the answer. */
export const openWith = async (
  page: Page,
  baseURL: string,
  lesson: Lesson,
  body: CurrentAnalysesDto,
) => {
  await recordChartCircles(page);
  const answered = await answerAnalyses(page, lesson, body);
  await page.goto(`${baseURL}${analysisPageOf(lesson)}`);
  await subtaskSelect(page).waitFor();

  return answered;
};

/** The numbers of statements the chart shows, one for each point. */
export const statementCounts = async (page: Page): Promise<number[]> =>
  (await sweepChart(page)).map((point) => point.x);

/** The range the statement filter shows ("6 - 10"). */
export const statementRange = (page: Page): Locator =>
  page.getByTestId("statement-filter-form");

export const groupingCheckbox = (page: Page): Locator =>
  page.getByRole("checkbox", { name: "Automatic Grouping" });

/** Clicks the label of the checkbox (the box itself is hidden by the form). */
export const toggleGrouping = (page: Page): Promise<void> =>
  page.getByText("Automatic Grouping", { exact: true }).click();

export const computingNote = (page: Page): Locator =>
  page.getByText("Computing groups, please be patient.");

/** The block of a group under "Comparison", found by the label of the group. */
export const groupSection = (page: Page, label: string): Locator =>
  page.locator("[data-scope='collapsible'][data-part='root']").filter({
    has: page.getByRole("heading", { name: `Group: ${label}`, exact: true }),
  });

/**
 * Remembers whether the text ever showed on the page from now on: the note
 * while groups are computed lasts for a moment.
 */
export const watchText = async (page: Page, text: string) => {
  await page.evaluate((wanted) => {
    const holder = window as unknown as { seenText: Record<string, boolean> };
    holder.seenText = holder.seenText ?? {};
    holder.seenText[wanted] = false;
    new MutationObserver(() => {
      if (document.body.innerText.includes(wanted)) {
        holder.seenText[wanted] = true;
      }
    }).observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
    });
  }, text);

  return () =>
    page.evaluate(
      (wanted) =>
        (window as unknown as { seenText: Record<string, boolean> }).seenText[
          wanted
        ],
      text,
    );
};

/**
 * Scrolls the chart to the top of the window, hovers over the circle (its place
 * in the picture of the chart) and jumps with the mouse to the name in the
 * tooltip, as a person does who moves the mouse quickly: the tooltip lies
 * below the point, out of the part of the chart in which the point is found,
 * and goes away when the mouse stops between the two. Clicks the name.
 */
export const clickNameInTooltip = async (
  page: Page,
  circle: number[],
  name: string,
): Promise<void> => {
  const canvas = page.getByTestId("analysis-chart").getByRole("img");
  await canvas.evaluate((element) =>
    element.scrollIntoView({ block: "start" }),
  );
  const box = (await canvas.boundingBox())!;
  // the click handler sits on the name, not on the whole line of the list
  const item = page
    .getByTestId("analysis-chart")
    .locator("li", { hasText: name })
    .locator("span")
    .first();
  await page.mouse.move(box.x + 1, box.y + 1);
  await page.mouse.move(box.x + circle[0], box.y + circle[1]);
  await expect(item).toBeVisible();
  const target = (await item.boundingBox())!;
  await page.mouse.move(
    target.x + target.width / 2,
    target.y + target.height / 2,
  );
  await expect(item).toBeVisible();
  await page.mouse.down();
  await page.mouse.up();
};
