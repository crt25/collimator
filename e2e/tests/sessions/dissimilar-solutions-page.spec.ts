import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  answerWith,
  classPath,
  genericMessages,
  holdAnswer,
  jsonAnswer,
  sessionPath,
  spinner,
} from "../robustness/data-loading-helpers";
import { taskPath } from "../task/task-form-submit-helpers";
import { anonymizeSwitch } from "./progress-overview-helpers";
import {
  analysesPath,
  analysisLesson,
  analysisTab,
  breadcrumbOf,
} from "./analysis-page-helpers";
import {
  analysesBody,
  answerAnalyses,
  baseProgram,
  bodyOf,
  chooseSubtask,
  components,
  field,
  ids,
  openSolutions,
  panes,
  setNumber,
  shownIds,
  solutionsPath,
  subtaskSelect,
  subtaskValue,
  taskHeading,
  tooManyText,
  withLiteral,
} from "./dissimilar-solutions-helpers";

test.describe("/class/{id}/session/{id}/task/{id}/dissimilar-solutions: the page", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("shows the heading and a spinner, and neither controls nor solutions, while the analyses load", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    const held = await holdAnswer(page, "GET", analysesPath(lesson));

    await page.goto(`${baseURL}${solutionsPath(lesson)}`);

    await expect.poll(held.seen).toBeGreaterThan(0);
    await expect(taskHeading(page, lesson.taskTitles[0])).toBeVisible();
    await expect(spinner(page)).toHaveCount(1);
    await expect(subtaskSelect(page)).toHaveCount(0);
    await expect(field(page)).toHaveCount(0);
    await expect(panes(page)).toHaveCount(0);
    held.release();
    await expect(field(page)).toBeVisible();
    await expect(spinner(page)).toHaveCount(0);
  });

  test("shows the error and neither controls nor solutions when the analyses cannot be loaded", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await answerWith(page, "GET", analysesPath(lesson), jsonAnswer(500));

    await page.goto(`${baseURL}${solutionsPath(lesson)}`);

    await expect(genericMessages(page)).toHaveCount(1);
    await expect(subtaskSelect(page)).toHaveCount(0);
    await expect(field(page)).toHaveCount(0);
    await expect(panes(page)).toHaveCount(0);
    await expect(taskHeading(page, lesson.taskTitles[0])).toBeVisible();
    await expect(spinner(page)).toHaveCount(0);
  });

  type Ids = { classId: number; sessionId: number; taskIds: number[] };
  const failing: [string, (lesson: Ids) => string][] = [
    ["class", (lesson): string => classPath(lesson.classId)],
    [
      "lesson",
      (lesson): string => sessionPath(lesson.classId, lesson.sessionId),
    ],
    ["task", (lesson): string => taskPath(lesson.taskIds[0])],
  ];
  for (const [name, answer] of failing) {
    test(`shows the error, no controls and no request for the analyses when the ${name} cannot be loaded`, async ({
      page,
      baseURL,
      request,
      apiURL,
    }) => {
      const lesson = await analysisLesson(request, apiURL);
      const answered = await answerAnalyses(
        page,
        lesson,
        bodyOf(lesson, [baseProgram(), withLiteral("20")]),
      );
      await answerWith(page, "GET", answer(lesson), jsonAnswer(500));

      await page.goto(`${baseURL}${solutionsPath(lesson)}`);

      await expect(genericMessages(page)).toHaveCount(1);
      await expect(subtaskSelect(page)).toHaveCount(0);
      await expect(field(page)).toHaveCount(0);
      await expect(panes(page)).toHaveCount(0);
      expect(answered.urls).toEqual([]);
    });
  }

  test("shows the error and no controls for a task which does not exist", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);

    await page.goto(
      `${baseURL}/class/${lesson.classId}/session/${lesson.sessionId}/task/999999999/dissimilar-solutions`,
    );

    await expect(genericMessages(page)).toHaveCount(1);
    await expect(field(page)).toHaveCount(0);
    await expect(panes(page)).toHaveCount(0);
  });

  test("names the page after the task and marks its own tab as the current one", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { lesson } = await openSolutions(
      page,
      baseURL!,
      request,
      apiURL,
      (current) => bodyOf(current, [baseProgram(), withLiteral("20")]),
    );

    await expect(page).toHaveTitle(
      `ClassMosaic - Dissimilar Solutions - ${lesson.taskTitles[0]}`,
    );
    await expect(taskHeading(page, lesson.taskTitles[0])).toBeVisible();
    await expect(
      page.getByTestId("task-instance-dissimilar-solutions-tab"),
    ).toHaveAttribute("aria-selected", "true");
    await expect(analysisTab(page)).toHaveAttribute("aria-selected", "false");
    await expect(
      breadcrumbOf(page).getByRole("link", { name: lesson.title }),
    ).toHaveAttribute(
      "href",
      `/class/${lesson.classId}/session/${lesson.sessionId}/progress`,
    );
  });

  test("is reached with the tab of the task pages", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await answerAnalyses(
      page,
      lesson,
      bodyOf(lesson, [baseProgram(), withLiteral("20")]),
    );

    await page.goto(
      `${baseURL}/class/${lesson.classId}/session/${lesson.sessionId}/task/${lesson.taskIds[0]}/analysis`,
    );
    await page.getByTestId("task-instance-dissimilar-solutions-tab").click();

    await expect(page).toHaveURL(`${baseURL}${solutionsPath(lesson)}`);
    await expect(field(page)).toBeVisible();
  });

  test("shows the controls with the number 2 and no solution and no message when there are no analyses", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await openSolutions(page, baseURL!, request, apiURL, () =>
      analysesBody([]),
    );

    await expect(field(page)).toHaveValue("2");
    await expect(subtaskSelect(page)).toBeVisible();
    await expect(subtaskValue(page)).toHaveText("All sub-tasks");
    await expect(panes(page)).toHaveCount(0);
    await expect(genericMessages(page)).toHaveCount(0);
    await expect(tooManyText(page)).toBeHidden();
    expect(await shownIds(page, ids)).toEqual([]);
    expect(errors).toEqual([]);
  });

  test("offers the switch of the names only for a lesson which is not anonymous", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const open = await analysisLesson(request, apiURL, { isAnonymous: false });
    const anonymous = await analysisLesson(request, apiURL, {
      isAnonymous: true,
    });

    await page.goto(`${baseURL}${solutionsPath(open)}`);
    await expect(subtaskSelect(page)).toBeVisible();
    await expect(anonymizeSwitch(page)).toHaveCount(1);

    await page.goto(`${baseURL}${solutionsPath(anonymous)}`);
    await expect(subtaskSelect(page)).toBeVisible();
    await expect(anonymizeSwitch(page)).toHaveCount(0);
  });

  test("starts again with the number 2 and all sub-tasks after leaving the page and coming back", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openSolutions(page, baseURL!, request, apiURL, (lesson) =>
      bodyOf(lesson, [
        components("move", "say"),
        components("hide", "say"),
        components("stamp", "think"),
      ]),
    );
    await setNumber(page, "solutions", 3);
    await chooseSubtask(page, "c1");
    await expect(subtaskValue(page)).toHaveText("c1");
    await expect.poll(() => shownIds(page, ids)).toHaveLength(3);

    await analysisTab(page).click();
    await expect(page).toHaveURL(/\/analysis$/);
    await page.getByTestId("task-instance-dissimilar-solutions-tab").click();

    await expect(field(page)).toHaveValue("2");
    await expect(subtaskValue(page)).toHaveText("All sub-tasks");
    await expect.poll(() => shownIds(page, ids)).toHaveLength(2);
  });
});
