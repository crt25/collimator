import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  answerWith,
  classPath,
  connectivityMessages,
  genericMessages,
  holdAnswer,
  jsonAnswer,
  sessionPath,
  spinner,
} from "../robustness/data-loading-helpers";
import { taskPath } from "../task/task-form-submit-helpers";
import { anonymizeSwitch } from "./progress-overview-helpers";
import {
  analysesBody,
  analysesPath,
  analysisLesson,
  analysisTab,
  breadcrumbOf,
  heading,
} from "./analysis-page-helpers";
import {
  baseProgram,
  bodyOf,
  numberField,
  openPairs,
  pagePath,
  rowCount,
  subtaskOptions,
  subtaskSelect,
  subtaskTrigger,
  taskHeading,
  withLiteral,
} from "./dissimilar-pairs-helpers";

test.describe("/class/{id}/session/{id}/task/{id}/dissimilar-pairs: the page", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("shows the title of the task, the tabs and the controls with the number 2", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { lesson } = await openPairs(
      page,
      baseURL!,
      request,
      apiURL,
      (current) => bodyOf(current, [baseProgram(), withLiteral("20")]),
    );

    await expect(page).toHaveTitle(
      `ClassMosaic - Dissimilar Pairs - ${lesson.taskTitles[0]}`,
    );
    await expect(taskHeading(page, lesson.taskTitles[0])).toBeVisible();
    await expect(
      page.getByTestId("task-instance-dissimilar-pairs-tab"),
    ).toHaveAttribute("aria-selected", "true");
    await expect(analysisTab(page)).toHaveAttribute("aria-selected", "false");
    await expect(subtaskSelect(page)).toBeVisible();
    await expect(page.getByText("Sub-task Selection")).toBeVisible();
    await expect(numberField(page, "pairs")).toHaveValue("2");
    await expect(
      breadcrumbOf(page).getByRole("link", { name: lesson.title }),
    ).toHaveAttribute(
      "href",
      `/class/${lesson.classId}/session/${lesson.sessionId}/progress`,
    );
  });

  test("shows the controls and no row, no pane and no error when there are no analyses", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await openPairs(page, baseURL!, request, apiURL, () => analysesBody([]));

    await expect(subtaskSelect(page)).toBeVisible();
    await subtaskTrigger(page).click();
    await expect(subtaskOptions(page)).toHaveCount(0);
    expect(await rowCount(page)).toBe(0);
    await expect(page.locator("iframe")).toHaveCount(0);
    await expect(genericMessages(page)).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test("shows the error and no controls when the analyses cannot be loaded", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await answerWith(page, "GET", analysesPath(lesson), jsonAnswer(500));

    await page.goto(`${baseURL}${pagePath(lesson)}`);

    await expect(genericMessages(page)).toHaveCount(1);
    await expect(subtaskSelect(page)).toHaveCount(0);
    await expect(numberField(page, "pairs")).toHaveCount(0);
    await expect(taskHeading(page, lesson.taskTitles[0])).toBeVisible();
    await expect(spinner(page)).toHaveCount(0);
  });

  test("tells that the server could not be reached when the request for the analyses fails on the network", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await answerWith(page, "GET", analysesPath(lesson), "abort");

    await page.goto(`${baseURL}${pagePath(lesson)}`);

    await expect(connectivityMessages(page)).toHaveCount(1);
    await expect(subtaskSelect(page)).toHaveCount(0);
    await expect(genericMessages(page)).toHaveCount(0);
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
    test(`shows the error and no controls when the ${name} cannot be loaded`, async ({
      page,
      baseURL,
      request,
      apiURL,
    }) => {
      const lesson = await analysisLesson(request, apiURL);
      await answerWith(page, "GET", answer(lesson), jsonAnswer(500));

      await page.goto(`${baseURL}${pagePath(lesson)}`);

      await expect(genericMessages(page)).toHaveCount(1);
      await expect(subtaskSelect(page)).toHaveCount(0);
      await expect(numberField(page, "pairs")).toHaveCount(0);
      await expect(taskHeading(page, lesson.taskTitles[0])).toHaveCount(0);
    });
  }

  test("shows a spinner in place of the controls while the analyses load", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    const held = await holdAnswer(page, "GET", analysesPath(lesson));

    await page.goto(`${baseURL}${pagePath(lesson)}`);

    await expect.poll(held.seen).toBeGreaterThan(0);
    await expect(taskHeading(page, lesson.taskTitles[0])).toBeVisible();
    await expect(spinner(page)).toHaveCount(1);
    await expect(subtaskSelect(page)).toHaveCount(0);
    await expect(heading(page, "Comparison")).toHaveCount(0);
    held.release();
    await expect(subtaskSelect(page)).toBeVisible();
    await expect(spinner(page)).toHaveCount(0);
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

    await page.goto(`${baseURL}${pagePath(open)}`);
    await expect(subtaskSelect(page)).toBeVisible();
    await expect(anonymizeSwitch(page)).toHaveCount(1);

    await page.goto(`${baseURL}${pagePath(anonymous)}`);
    await expect(subtaskSelect(page)).toBeVisible();
    await expect(anonymizeSwitch(page)).toHaveCount(0);
  });
});
