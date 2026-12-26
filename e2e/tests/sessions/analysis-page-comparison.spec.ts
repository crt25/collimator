/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { Page } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  analysesBody,
  analysisLesson,
  comparisonTag,
  computingNote,
  groupHeadings,
  groupingCheckbox,
  heading,
  nicknameFor,
  openWith,
  referenceAnalysis,
  studentAnalysis,
  toggleGrouping,
  clickNameInTooltip,
  groupSection,
  watchText,
  twoStudentAnalyses,
} from "./analysis-page-helpers";

const cards = (page: Page) => page.locator("[data-testid^='star-analysis-']");

test.describe("/class/{id}/session/{id}/task/{id}/analysis: grouping and comparison", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("starts with one group of all solutions: the students and the reference solutions", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    const analyses = twoStudentAnalyses(
      lesson,
      [{ statements: 2 }],
      [{ statements: 9 }],
    );
    const references = [
      referenceAnalysis(lesson, { parts: [{ statements: 2 }], initial: true }),
      referenceAnalysis(lesson, {
        parts: [{ statements: 3 }],
        title: "model answer",
      }),
    ];
    await openWith(page, baseURL!, lesson, analysesBody(analyses, references));

    await expect(groupHeadings(page)).toHaveText(["Group: A"]);
    await expect(heading(page, "Student solutions")).toBeVisible();
    await expect(heading(page, "Reference solutions")).toBeVisible();
    await expect(comparisonTag(page, nicknameFor(1001))).toBeVisible();
    await expect(comparisonTag(page, nicknameFor(1002))).toBeVisible();
    await expect(comparisonTag(page, "Initial task solution")).toBeVisible();
    await expect(comparisonTag(page, "model answer")).toBeVisible();
    await expect(groupingCheckbox(page)).not.toBeChecked();
    await expect(computingNote(page)).toHaveCount(0);
    await expect(cards(page)).toHaveCount(0);
  });

  test("selects a solution for comparison with its tag and removes it with the tag again", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    const analyses = twoStudentAnalyses(
      lesson,
      [{ statements: 2 }],
      [{ statements: 9 }],
    );
    await openWith(page, baseURL!, lesson, analysesBody(analyses));
    const tag = comparisonTag(page, nicknameFor(1001));
    const unselected = await tag.evaluate((element) => element.className);

    await tag.click();

    await expect(
      page.getByTestId("star-analysis-STUDENT:9001-button"),
    ).toBeVisible();
    await expect(cards(page)).toHaveCount(1);
    await expect(
      page.getByRole("heading", { name: nicknameFor(1001) }),
    ).toBeVisible();
    expect(await tag.evaluate((element) => element.className)).not.toBe(
      unselected,
    );

    await tag.click();

    await expect(cards(page)).toHaveCount(0);
    expect(await tag.evaluate((element) => element.className)).toBe(unselected);
  });

  test("marks a student solution which is a reference solution with a star", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    const analyses = [
      studentAnalysis(lesson, {
        studentId: 1001,
        solutionId: 9001,
        parts: [{ statements: 2 }],
        starred: true,
      }),
      studentAnalysis(lesson, {
        studentId: 1002,
        solutionId: 9002,
        parts: [{ statements: 4 }],
      }),
    ];
    await openWith(page, baseURL!, lesson, analysesBody(analyses));

    await expect(
      comparisonTag(page, nicknameFor(1001)).locator("svg"),
    ).toHaveCount(1);
    await expect(
      comparisonTag(page, nicknameFor(1002)).locator("svg"),
    ).toHaveCount(0);
    await comparisonTag(page, nicknameFor(1001)).click();
    await expect(
      page.getByTestId("star-analysis-STUDENT:9001-button"),
    ).toHaveText("Remove from showcase");
  });

  test("adds the solution of a name in the tooltip of the chart to the comparison and keeps the earlier ones", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    const analyses = twoStudentAnalyses(
      lesson,
      [{ statements: 2 }],
      [{ statements: 9 }],
    );
    await openWith(page, baseURL!, lesson, analysesBody(analyses));
    const circles = await page.evaluate(
      () => (window as unknown as { chartCircles: number[][] }).chartCircles,
    );
    expect(circles.length).toBeGreaterThanOrEqual(2);
    const [[firstX, firstY], [secondX, secondY]] = [...circles].sort(
      (a, b) => a[0] - b[0],
    );

    await clickNameInTooltip(page, [firstX, firstY], nicknameFor(1001));
    await expect(
      page.getByTestId("star-analysis-STUDENT:9001-button"),
    ).toBeVisible();

    await clickNameInTooltip(page, [secondX, secondY], nicknameFor(1002));

    await expect(cards(page)).toHaveCount(2);
    await expect(
      page.getByTestId("star-analysis-STUDENT:9001-button"),
    ).toBeVisible();
    await expect(
      page.getByTestId("star-analysis-STUDENT:9002-button"),
    ).toBeVisible();
  });

  test("shows the note while the groups are computed, then one group for each reference solution, and one group again when it is switched off", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    const analyses = [
      studentAnalysis(lesson, {
        studentId: 1001,
        solutionId: 9001,
        parts: [{ statements: 1 }],
      }),
      studentAnalysis(lesson, {
        studentId: 1002,
        solutionId: 9002,
        parts: [{ statements: 2 }],
      }),
      studentAnalysis(lesson, {
        studentId: 1003,
        solutionId: 9003,
        parts: [{ statements: 29 }],
      }),
      studentAnalysis(lesson, {
        studentId: 1004,
        solutionId: 9004,
        parts: [{ statements: 30 }],
      }),
    ];
    const references = [
      referenceAnalysis(lesson, {
        parts: [{ statements: 1 }],
        title: "short model",
      }),
      referenceAnalysis(lesson, {
        parts: [{ statements: 30 }],
        title: "long model",
      }),
    ];
    await openWith(page, baseURL!, lesson, analysesBody(analyses, references));
    await expect(groupHeadings(page)).toHaveText(["Group: A"]);
    const noteSeen = await watchText(
      page,
      "Computing groups, please be patient.",
    );

    await toggleGrouping(page);

    await expect(groupingCheckbox(page)).toBeChecked();
    await expect(groupHeadings(page)).toHaveText(["Group: A", "Group: B"]);
    expect(await noteSeen()).toBe(true);
    await expect(computingNote(page)).toHaveCount(0);
    const short = comparisonTag(page, "short model");
    const long = comparisonTag(page, "long model");
    await expect(short).toBeVisible();
    await expect(long).toBeVisible();
    const shortInA = await comparisonTag(
      groupSection(page, "A"),
      "short model",
    ).count();
    const near = groupSection(page, shortInA === 1 ? "A" : "B");
    const far = groupSection(page, shortInA === 1 ? "B" : "A");
    await expect(comparisonTag(near, "short model")).toBeVisible();
    await expect(comparisonTag(far, "long model")).toBeVisible();
    await expect(comparisonTag(near, nicknameFor(1001))).toBeVisible();
    await expect(comparisonTag(near, nicknameFor(1002))).toBeVisible();
    await expect(comparisonTag(near, nicknameFor(1003))).toHaveCount(0);
    await expect(comparisonTag(far, nicknameFor(1003))).toBeVisible();
    await expect(comparisonTag(far, nicknameFor(1004))).toBeVisible();

    await toggleGrouping(page);

    await expect(groupingCheckbox(page)).not.toBeChecked();
    await expect(groupHeadings(page)).toHaveText(["Group: A"]);
    await expect(computingNote(page)).toHaveCount(0);
    await expect(
      comparisonTag(groupSection(page, "A"), nicknameFor(1003)),
    ).toBeVisible();
  });
});
