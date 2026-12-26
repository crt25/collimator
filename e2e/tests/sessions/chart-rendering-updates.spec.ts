import { Page } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  analysesBody,
  analysisLesson,
  analysisPageOf,
  answerAnalyses,
  comparisonTag,
  subtaskSelect,
} from "./analysis-page-helpers";
import {
  chooseOption,
  nameOf,
  openedOptions,
  selectValue,
} from "./analysis-filter-state-helpers";
import {
  hover,
  nicknameFor,
  placesAfter,
  pxOf,
  readBox,
} from "./chart-tooltip-helpers";
import {
  arcsSeen,
  clearArcs,
  openWithLines,
  readPicture,
  recordPicture,
  type Student,
} from "./chart-rendering-helpers";
import { clickLegend, studentsOf } from "./chart-points-helpers";

const three: Student[] = [
  { statements: 1, tests: [true] },
  { statements: 3, tests: [true, false] },
  { statements: 5, tests: [false] },
];

const canvasMark = async (page: Page, mark: boolean): Promise<boolean> =>
  page
    .getByTestId("analysis-chart")
    .getByRole("img")
    .evaluate((canvas, set) => {
      // Chart.js keeps an object on the canvas for as long as the chart lives
      const holder = (canvas as unknown as { $chartjs?: { mine?: boolean } })
        .$chartjs;
      if (!holder) {
        return false;
      }
      if (set) {
        holder.mine = true;
      }

      return holder.mine === true;
    }, mark);

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the options of the chart, its tooltip and its updates", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("draws no tooltip of its own and places the box of its own 15 pixels under the centre of the hovered point", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openWithLines(page, baseURL!, request, apiURL, three);
    const [, second] = await placesAfter(page, 3);

    await hover(page, second);

    const state = await readBox(page);
    expect(pxOf(state.left)).toBeCloseTo(second.x, 0);
    expect(pxOf(state.top)).toBeCloseTo(second.y + 15, 0);
    // the canvas shows no tooltip text: the built-in tooltip is off
    const texts = (await readPicture(page)).texts;
    expect(
      texts.filter((text) => /Number of|Group|Statement/.test(text)),
    ).toEqual([]);
    expect(state.points[0].x).toEqual(["Statement", "3"]);
  });

  test("lists the students of both categories in the box of a point where they overlap", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    // one coordinate (2 statements, 1 test passed), two categories: one mixed point
    await openWithLines(page, baseURL!, request, apiURL, [
      { statements: 2, tests: [true] },
      { statements: 2, tests: [true, false] },
      { statements: 6, tests: [true, true] },
    ]);
    const [mixed] = await placesAfter(page, 2);

    await hover(page, mixed);

    const { points } = await readBox(page);
    expect(points).toHaveLength(1);
    const titles = points[0].groups.flatMap(
      (group) => group.students?.titles ?? [],
    );
    expect(titles.sort()).toEqual(
      [nicknameFor(1001), nicknameFor(1002)].sort(),
    );
  });

  test("updates the chart which is there when the axes, the categories or the selection change", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openWithLines(page, baseURL!, request, apiURL, three);
    await placesAfter(page, 3);
    expect(await canvasMark(page, true)).toBe(true);
    const before = (await readPicture(page)).circles.map((c) => [c.x, c.y]);

    await chooseOption(page, "analysis-x-axis", "test");
    await expect(selectValue(page, "analysis-x-axis")).toHaveText(
      "Passed Tests",
    );
    await expect
      .poll(async () =>
        (await readPicture(page)).circles.map((c) => [c.x, c.y]),
      )
      .not.toEqual(before);
    expect(await canvasMark(page, false)).toBe(true);

    const entry = (await readPicture(page)).legend[0];
    await clickLegend(page, entry);
    await expect
      .poll(async () => (await readPicture(page)).circles.length)
      .toBe(2);
    expect(await canvasMark(page, false)).toBe(true);

    await comparisonTag(page, nameOf(2)).click();
    await expect
      .poll(async () =>
        (await readPicture(page)).circles.some((c) => c.borderWidth === 5),
      )
      .toBe(true);
    expect(await canvasMark(page, false)).toBe(true);
    await expect(
      page.getByTestId("analysis-chart").getByRole("img"),
    ).toHaveCount(1);
  });

  test("draws the new state at once, without a frame between the old and the new places of the points", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openWithLines(page, baseURL!, request, apiURL, three);
    await placesAfter(page, 3);
    const spot = (circle: { x: number; y: number }): string =>
      `${Math.round(circle.x)}/${Math.round(circle.y)}`;
    const old = (await readPicture(page)).circles.map(spot);
    await clearArcs(page);

    await chooseOption(page, "analysis-x-axis", "test");

    await expect
      .poll(async () => (await readPicture(page)).circles.map(spot))
      .not.toEqual(old);
    const next = (await readPicture(page)).circles.map(spot);
    expect(next).not.toEqual(old);
    // every circle ever drawn since the choice is at an old or at a new place
    const seen = new Set(
      (await arcsSeen(page)).map(([x, y]) => spot({ x, y })),
    );
    expect(seen.size).toBeGreaterThan(0);
    for (const place of seen) {
      expect([...old, ...next]).toContain(place);
    }
  });

  test("builds the chart with the data of an answer which arrives late", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await recordPicture(page);
    await answerAnalyses(
      page,
      lesson,
      analysesBody(studentsOf(lesson, three), []),
    );
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    // held back until the test lets it go: the chart exists and is empty before
    await page.route(
      (url) => url.pathname.endsWith("/solutions/current-analyses"),
      async (route) => {
        await gate;
        await route.fallback();
      },
    );

    await page.goto(`${baseURL}${analysisPageOf(lesson)}`);
    // before the answer arrives the page holds no chart: the chart is built with its data
    await expect(page.getByTestId("analysis-chart")).toHaveCount(0);

    release();
    await subtaskSelect(page).waitFor();

    await expect
      .poll(async () => (await readPicture(page)).circles.length)
      .toBe(3);
  });

  test("offers one option for each axis criterion in both selects and shows the one of the state", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openWithLines(page, baseURL!, request, apiURL, three);
    await placesAfter(page, 3);
    const expected = [
      "condition",
      "expression",
      "customFunctionCall",
      "builtInFunctionCall",
      "functionDeclaration",
      "test",
      "loop",
      "statement",
    ];

    for (const select of ["analysis-x-axis", "analysis-y-axis"]) {
      await page.getByTestId(select).locator("[data-part='trigger']").click();
      await expect(
        page.locator("[data-part='content'][data-state='open']"),
      ).toBeVisible();
      expect((await openedOptions(page)).sort()).toEqual([...expected].sort());
      await page.keyboard.press("Escape");
      await expect(
        page.locator("[data-part='content'][data-state='open']"),
      ).toHaveCount(0);
    }
    await expect(selectValue(page, "analysis-x-axis")).toHaveText("Statement");
    await expect(selectValue(page, "analysis-y-axis")).toHaveText(
      "Passed Tests",
    );
  });
});
