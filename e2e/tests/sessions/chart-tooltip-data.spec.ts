import { Page } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  type GroupBlock,
  analysesBody,
  hover,
  nicknameFor,
  openBody,
  openChart,
  passing,
  placesAfter,
  readBox,
  referenceAnalysis,
  studentAnalysis,
} from "./chart-tooltip-helpers";
import {
  chooseOption,
  chooseSubtask,
  groupHeadings,
  toggleGrouping,
} from "./analysis-page-helpers";
import {
  addFilter,
  criteria,
  clickAxisStrip,
  press,
  readOut,
  thumbs,
} from "./analysis-filter-state-helpers";
import { chooseFrench } from "./progress-overview-helpers";
import type { CurrentStudentAnalysisDto } from "@/api/collimator/generated/models";

/** Narrows the filter of the statements to the students with 3 statements. */
const narrowToThree = async (page: Page): Promise<void> => {
  const form = await addFilter(page, criteria.statement);
  await press(page, thumbs(form).nth(0), "ArrowRight", 2);
  await expect(readOut(form)).toHaveText("3 - 3");
};

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the tooltip after the chart has been changed", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("shows the values of the chosen sub-task for the hovered point", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, [
      {
        parts: [
          { component: "Stage", statements: 2 },
          { component: "Sprite1", statements: 3 },
        ],
        tests: passing(1, 1),
      },
      {
        parts: [
          { component: "Stage", statements: 1 },
          { component: "Sprite1", statements: 5 },
        ],
        tests: passing(1, 1),
      },
    ]);
    await placesAfter(page, 2);
    await chooseSubtask(page, "Sprite1");
    const [left, right] = await placesAfter(page, 2);

    await hover(page, left);
    const first = (await readBox(page)).points[0];
    await hover(page, right);
    await expect
      .poll(async () => (await readBox(page)).points[0].x[1])
      .toBe("5");
    const second = (await readBox(page)).points[0];

    expect(first.x).toEqual(["Statement", "3"]);
    expect(first.groups[0].students?.titles).toEqual([nicknameFor(1001)]);
    expect(second.groups[0].students?.titles).toEqual([nicknameFor(1002)]);
  });

  test("lists every student of the point although a filter matches only one of them", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, [
      { statements: 1, tests: passing(1, 1) },
      { statements: 3, tests: passing(1, 1) },
    ]);
    // without the statements on the axis both students are at one coordinate
    await chooseOption(page, "analysis-x-axis", "loop");
    const [point] = await placesAfter(page, 1);
    await narrowToThree(page);
    await placesAfter(page, 1);

    await hover(page, point);

    const [group] = (await readBox(page)).points[0].groups;
    expect(group.students).toEqual({
      count: "2",
      titles: [nicknameFor(1001), nicknameFor(1002)],
    });
  });

  test("lists the students of a group made automatically in one block", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, [
      { statements: 2, tests: passing(1, 1) },
      { statements: 3, tests: passing(0, 1) },
      { statements: 4, tests: [] },
    ]);
    await placesAfter(page, 3);

    await toggleGrouping(page);

    const [point] = await placesAfter(page, 1);
    await hover(page, point);
    const { points } = await readBox(page);
    expect(points).toHaveLength(1);
    expect(points[0].groups).toHaveLength(1);
    expect(points[0].groups[0].students?.count).toBe("3");
  });

  test("lists a block for each group which holds an analysis of the point", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openBody(page, baseURL!, request, apiURL, (lesson) => {
      const student = (
        id: number,
        component: string,
      ): CurrentStudentAnalysisDto =>
        studentAnalysis(lesson, {
          studentId: id,
          solutionId: id + 8000,
          parts: [{ component, statements: 15 }],
        });

      return analysesBody(
        [student(1001, "Stage"), student(1002, "Sprite1")],
        [
          referenceAnalysis(lesson, {
            parts: [{ component: "Stage", statements: 15 }],
            title: "stage model",
          }),
          referenceAnalysis(lesson, {
            parts: [{ component: "Sprite1", statements: 15 }],
            title: "sprite model",
          }),
        ],
      );
    });
    const [point] = await placesAfter(page, 1);
    await toggleGrouping(page);
    await expect(groupHeadings(page)).toHaveText(["Group: A", "Group: B"]);

    await hover(page, point);

    const { points } = await readBox(page);
    expect(points).toHaveLength(1);
    const groups = points[0].groups;
    expect(groups.map((group) => group.name).sort()).toEqual(["A", "B"]);
    // each reference solution stands in a group of its own
    const holding = (title: string): GroupBlock =>
      groups.find((group) => group.references?.titles.includes(title))!;
    expect(holding("stage model").references?.count).toBe("1");
    expect(holding("sprite model").references?.count).toBe("1");
    expect(holding("stage model").name).not.toBe(holding("sprite model").name);
    // both students are listed, each once, in the blocks of the groups
    expect(
      groups
        .flatMap((group) => group.students?.titles ?? [])
        .sort((p, q) => p.localeCompare(q)),
    ).toEqual([nicknameFor(1001), nicknameFor(1002)].sort());
  });

  test("names the group of a point on each side of a split line", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(page, baseURL!, request, apiURL, [
      { statements: 1, tests: passing(1, 1) },
      { statements: 4, tests: passing(1, 1) },
    ]);
    const [left, right] = await placesAfter(page, 2);

    await clickAxisStrip(page, (left.x + right.x) / 2);
    await expect(groupHeadings(page)).toHaveText(["Group: A", "Group: B"]);

    await hover(page, right);
    expect((await readBox(page)).points[0].groups.map((g) => g.name)).toEqual([
      "B",
    ]);
    await hover(page, left);
    await expect
      .poll(async () => (await readBox(page)).points[0].x[1])
      .toBe("1");
    expect((await readBox(page)).points[0].groups.map((g) => g.name)).toEqual([
      "A",
    ]);
  });

  test("shows the labels and the names of the student in French after the language is switched", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openChart(
      page,
      baseURL!,
      request,
      apiURL,
      [
        { statements: 2, tests: passing(1, 1) },
        { statements: 6, tests: passing(1, 1) },
      ],
      (lesson) => [
        referenceAnalysis(lesson, {
          parts: [{ statements: 4 }],
          title: "model",
          initial: true,
        }),
      ],
    );
    await placesAfter(page, 3);
    await chooseFrench(page);
    const [student, reference] = await placesAfter(page, 3);

    await hover(page, student);
    const shown = (await readBox(page)).points[0];
    await hover(page, reference);
    await expect
      .poll(async () => (await readBox(page)).points[0].x[1])
      .toBe("4");
    const initial = (await readBox(page)).points[0];

    expect(shown.x[0]).toBe("D\u00e9claration");
    expect(shown.y[0]).toBe("Tests r\u00e9ussis");
    expect(shown.groups[0].name).toBe("A");
    expect(shown.groups[0].students).toEqual({
      count: "1",
      titles: [nicknameFor(1001, "fr")],
    });
    expect(initial.groups[0].references).toEqual({
      count: "1",
      titles: ["Solution initiale de l'activit\u00e9"],
    });
  });
});
