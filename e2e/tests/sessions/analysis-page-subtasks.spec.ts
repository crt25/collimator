/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { focusUntil } from "../robustness/data-loading-helpers";
import {
  analysesBody,
  analysisLesson,
  analysisPageOf,
  answerAnalyses,
  chooseOption,
  chooseSubtask,
  groupHeadings,
  groupingCheckbox,
  subtaskSelect,
  toggleGrouping,
  openWith,
  referenceAnalysis,
  statementCounts,
  statementRange,
  subtaskClear,
  subtaskOptions,
  subtaskTrigger,
  subtaskValue,
  twoStudentAnalyses,
  comparisonTag,
  nicknameFor,
  recordChartCircles,
} from "./analysis-page-helpers";

const placeholder = "All sub-tasks";

/** 6 and 10 statements in all: Stage 2 and 1, Sprite1 3 and 5, Sprite2 1 and 4. */
const sprites = (lesson: Parameters<typeof twoStudentAnalyses>[0]) =>
  twoStudentAnalyses(
    lesson,
    [
      { component: "Stage", statements: 2 },
      { component: "Sprite1", statements: 3 },
      { component: "Sprite2", statements: 1 },
    ],
    [
      { component: "Stage", statements: 1 },
      { component: "Sprite1", statements: 5 },
      { component: "Sprite2", statements: 4 },
    ],
  );

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the sub-task selection", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("lists every sub-task once, in the order of its first appearance, with the placeholder as value", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    const analyses = twoStudentAnalyses(
      lesson,
      [
        { component: "Sprite1", statements: 1 },
        { component: "Stage", statements: 1 },
      ],
      [
        { component: "Stage", statements: 2 },
        { component: "Sprite2", statements: 1 },
        { component: "Sprite1", statements: 1 },
      ],
    );
    await openWith(page, baseURL!, lesson, analysesBody(analyses));

    await expect(subtaskValue(page)).toHaveText(placeholder);
    await subtaskTrigger(page).click();

    await expect(subtaskOptions(page)).toHaveText([
      "Sprite1",
      "Stage",
      "Sprite2",
    ]);
  });

  test("offers the one component of a program in a language without sprites", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    const analyses = twoStudentAnalyses(
      lesson,
      [{ component: "executable", statements: 2 }],
      [{ component: "executable", statements: 3 }],
    );
    await openWith(page, baseURL!, lesson, analysesBody(analyses));

    await expect(subtaskValue(page)).toHaveText(placeholder);
    await subtaskTrigger(page).click();

    await expect(subtaskOptions(page)).toHaveText(["executable"]);
  });

  test("shows the select with the placeholder and no option when no node has a component", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    const analyses = twoStudentAnalyses(
      lesson,
      [{ statements: 2 }],
      [{ statements: 3 }],
    );
    await openWith(page, baseURL!, lesson, analysesBody(analyses));

    await expect(subtaskSelect(page)).toBeVisible();
    await expect(subtaskValue(page)).toHaveText(placeholder);
    await subtaskTrigger(page).click();
    await expect(subtaskOptions(page)).toHaveCount(0);
    await expect.poll(() => statementCounts(page)).toEqual([2, 3]);
  });

  test("counts the components of the reference solutions as well", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    const analyses = twoStudentAnalyses(
      lesson,
      [{ component: "Stage", statements: 2 }],
      [{ component: "Stage", statements: 3 }],
    );
    const reference = referenceAnalysis(lesson, {
      parts: [
        { component: "Stage", statements: 1 },
        { component: "OnlyInReference", statements: 1 },
      ],
      title: "model answer",
    });
    await openWith(page, baseURL!, lesson, analysesBody(analyses, [reference]));

    await subtaskTrigger(page).click();

    await expect(subtaskOptions(page)).toHaveText(["Stage", "OnlyInReference"]);
  });

  test("shows the chosen sub-task and narrows the chart to its nodes, without changing the groups", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openWith(page, baseURL!, lesson, analysesBody(sprites(lesson)));
    await expect.poll(() => statementCounts(page)).toEqual([6, 10]);
    await expect(groupHeadings(page)).toHaveCount(1);

    await chooseSubtask(page, "Sprite2");

    await expect(subtaskValue(page)).toHaveText("Sprite2");
    await expect.poll(() => statementCounts(page)).toEqual([1, 4]);
    await expect(groupHeadings(page)).toHaveText("Group: A");
    await expect(comparisonTag(page, nicknameFor(1001))).toBeVisible();
    await expect(comparisonTag(page, nicknameFor(1002))).toBeVisible();
  });

  test("keeps the nodes without a component when a sub-task is chosen", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    const analyses = twoStudentAnalyses(
      lesson,
      [{ statements: 2 }, { component: "Stage", statements: 3 }],
      [{ component: "Sprite1", statements: 4 }],
    );
    await openWith(page, baseURL!, lesson, analysesBody(analyses));
    await expect.poll(() => statementCounts(page)).toEqual([4, 5]);

    await chooseSubtask(page, "Sprite1");

    await expect.poll(() => statementCounts(page)).toEqual([2, 4]);
  });

  test("returns to all sub-tasks when the choice is cleared", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openWith(page, baseURL!, lesson, analysesBody(sprites(lesson)));
    await chooseSubtask(page, "Sprite2");
    await expect.poll(() => statementCounts(page)).toEqual([1, 4]);

    await subtaskClear(page).click();

    await expect(subtaskValue(page)).toHaveText(placeholder);
    await expect.poll(() => statementCounts(page)).toEqual([6, 10]);
  });

  test("replaces the first choice with the second one", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openWith(page, baseURL!, lesson, analysesBody(sprites(lesson)));
    await chooseSubtask(page, "Stage");
    await expect.poll(() => statementCounts(page)).toEqual([1, 2]);

    await chooseSubtask(page, "Sprite1");

    await expect(subtaskValue(page)).toHaveText("Sprite1");
    await expect.poll(() => statementCounts(page)).toEqual([3, 5]);
  });

  test("keeps the choice when the axis, the filters and the grouping change", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openWith(page, baseURL!, lesson, analysesBody(sprites(lesson)));
    await chooseSubtask(page, "Sprite2");

    await chooseOption(page, "analysis-x-axis", "test");
    await expect(subtaskValue(page)).toHaveText("Sprite2");

    await chooseOption(page, "add-filter", "statement");
    await expect(statementRange(page)).toContainText("1 - 4");
    await expect(subtaskValue(page)).toHaveText("Sprite2");

    await toggleGrouping(page);
    await expect(groupingCheckbox(page)).toBeChecked();
    await expect(subtaskValue(page)).toHaveText("Sprite2");
    await expect(statementRange(page)).toContainText("1 - 4");
  });

  test("applies a filter to the nodes of the chosen sub-task", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openWith(page, baseURL!, lesson, analysesBody(sprites(lesson)));
    await chooseOption(page, "add-filter", "statement");
    await expect(statementRange(page)).toContainText("6 - 10");

    await chooseSubtask(page, "Sprite2");

    await expect(statementRange(page)).toContainText("1 - 4");
    await expect(statementRange(page)).not.toContainText("6 - 10");
  });

  test("applies a filter to all nodes when no sub-task is chosen, and again after the choice is cleared", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openWith(page, baseURL!, lesson, analysesBody(sprites(lesson)));
    await chooseSubtask(page, "Sprite1");
    await chooseOption(page, "add-filter", "statement");
    await expect(statementRange(page)).toContainText("3 - 5");

    await subtaskClear(page).click();

    await expect(statementRange(page)).toContainText("6 - 10");
  });

  test("narrows to a sub-task which the new analyses no longer have, while the select shows all sub-tasks (known quirk)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    const answered = await openWith(
      page,
      baseURL!,
      lesson,
      analysesBody(sprites(lesson)),
    );
    await chooseSubtask(page, "Sprite2");
    await expect.poll(() => statementCounts(page)).toEqual([1, 4]);
    const before = answered.urls.length;
    answered.use(
      analysesBody(
        twoStudentAnalyses(
          lesson,
          [{ component: "Stage", statements: 2 }],
          [{ component: "Sprite1", statements: 5 }],
        ),
      ),
    );

    await focusUntil(page, () => answered.urls.length > before);

    // the chart still keeps only the nodes of the sub-task which is gone (none
    // are left: both programs count 0 statements) ...
    await expect.poll(() => statementCounts(page)).toEqual([0]);
    // ... while the select has no such option and reads as if nothing was chosen
    await expect(subtaskValue(page)).toHaveText(placeholder);
    await subtaskTrigger(page).click();
    await expect(subtaskOptions(page)).toHaveText(["Stage", "Sprite1"]);
  });
});

test.describe("/class/{id}/session/{id}/task/{id}/analysis: a new analyzer for another task", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("starts the analyzer of another task of the lesson from the beginning", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL, { taskCount: 2 });
    await recordChartCircles(page);
    for (const taskId of lesson.taskIds) {
      await answerAnalyses(page, lesson, analysesBody(sprites(lesson)), taskId);
    }
    await page.goto(`${baseURL}${analysisPageOf(lesson)}`);
    await chooseSubtask(page, "Sprite2");
    await toggleGrouping(page);
    await comparisonTag(page, nicknameFor(1001)).click();
    await expect(page.locator("[data-testid^='star-analysis-']")).toHaveCount(
      1,
    );

    await page.evaluate(
      (path) =>
        (
          window as unknown as {
            next: { router: { push: (p: string) => void } };
          }
        ).next.router.push(path),
      analysisPageOf(lesson, lesson.taskIds[1]),
    );
    await page.waitForURL(`**${analysisPageOf(lesson, lesson.taskIds[1])}`);

    await expect(subtaskValue(page)).toHaveText(placeholder);
    await expect(groupingCheckbox(page)).not.toBeChecked();
    await expect(page.locator("[data-testid^='star-analysis-']")).toHaveCount(
      0,
    );
  });
});
