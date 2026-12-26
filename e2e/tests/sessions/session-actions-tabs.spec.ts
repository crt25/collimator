/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { Page } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { progressList } from "../../selectors";
import { insertStudent, openDatabase } from "../classes/class-students-helpers";
import { routeEditor } from "../task/task-form-submit-helpers";
import {
  breadcrumb,
  chooseFrench,
  createActionsSetup,
  expectActiveTab,
  holdAnswer,
  LessonPage,
  lessonPages,
  lessonPath,
  openLessonPage,
  pagePath,
  tabIds,
  tabTrigger,
  trigger,
} from "./session-actions-helpers";

const tabNames: Record<LessonPage, string> = {
  detail: "Lesson Details",
  task: "Tasks",
  progress: "Progress",
};

/** What each page of the lesson draws besides the tabs. */
const expectContentOf = async (page: Page, which: LessonPage) => {
  if (which === "detail") {
    await expect(page.getByTestId("session-form")).toBeVisible();
  } else if (which === "task") {
    await expect(page.getByTestId("session-task-list")).toBeVisible();
  } else {
    await expect(page.locator(progressList)).toBeVisible();
  }
};

const taskPages = [
  "detail",
  "reference-solutions",
  "analysis",
  "dissimilar-solutions",
  "dissimilar-pairs",
  "showcase",
  "student",
];

const tasksCrumb = (page: Page) =>
  breadcrumb(page).getByRole("link", { name: "Tasks", exact: true });

test.describe("the tabs of a lesson", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("shows Lesson Details, Tasks and Progress in this order with the first one selected on the detail page", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createActionsSetup(request, apiURL);
    const lesson = setup.lessons[0];

    await openLessonPage(page, baseURL!, lesson, "detail");

    await expect(
      page.locator(
        "[data-testid='session-lesson-details-tab'], [data-testid='session-tasks-tab'], [data-testid='session-progress-tab']",
      ),
    ).toHaveText(["Lesson Details", "Tasks", "Progress"]);
    await expect(
      page.locator(
        "[data-testid='session-lesson-details-tab'], [data-testid='session-tasks-tab'], [data-testid='session-progress-tab']",
      ),
    ).toHaveCount(3);
    await expectActiveTab(page, "detail");
  });

  for (const which of ["task", "progress"] as LessonPage[]) {
    test(`selects the ${tabNames[which]} tab only on the ${which} page`, async ({
      page,
      baseURL,
      request,
      apiURL,
    }) => {
      const setup = await createActionsSetup(request, apiURL);
      const lesson = setup.lessons[0];

      await openLessonPage(page, baseURL!, lesson, which);

      await expectActiveTab(page, which);
      await expect(tabTrigger(page, which)).toHaveText(tabNames[which]);
    });
  }

  test("opens the page of the tab which is clicked and moves the selection", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createActionsSetup(request, apiURL);
    const lesson = setup.lessons[0];
    await openLessonPage(page, baseURL!, lesson, "detail");

    for (const which of ["task", "progress", "detail"] as LessonPage[]) {
      await tabTrigger(page, which).click();

      await page.waitForURL(`${baseURL}${pagePath(lesson, which)}`);
      await expectActiveTab(page, which);
      await expectContentOf(page, which);
      await expect(trigger(page, lesson.sessionId)).toBeVisible();
    }
  });

  test("opens the page of the lesson which the address names for each tab, not of another lesson of the class", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createActionsSetup(request, apiURL, [{}, {}]);
    const [first, second] = setup.lessons;
    await openLessonPage(page, baseURL!, second, "detail");

    await tabTrigger(page, "task").click();
    await page.waitForURL(`${baseURL}${pagePath(second, "task")}`);
    await tabTrigger(page, "progress").click();
    await page.waitForURL(`${baseURL}${pagePath(second, "progress")}`);

    await expect(trigger(page, second.sessionId)).toBeVisible();
    await expect(trigger(page, first.sessionId)).toHaveCount(0);
  });

  test("adds one entry to the history for a click, so that Back returns to the page before", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createActionsSetup(request, apiURL);
    const lesson = setup.lessons[0];
    await openLessonPage(page, baseURL!, lesson, "detail");
    await tabTrigger(page, "task").click();
    await page.waitForURL(`${baseURL}${pagePath(lesson, "task")}`);
    await expect(page.getByTestId("session-task-list")).toBeVisible();

    await page.goBack();

    await page.waitForURL(`${baseURL}${pagePath(lesson, "detail")}`);
    await expectActiveTab(page, "detail");
    expect(new URL(page.url()).pathname).toBe(pagePath(lesson, "detail"));
  });

  test("keeps the tab selected when the address carries a query or a hash", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createActionsSetup(request, apiURL);
    const lesson = setup.lessons[0];

    await page.goto(`${baseURL}${pagePath(lesson, "task")}?x=1`);
    await expect(trigger(page, lesson.sessionId)).toBeVisible({
      timeout: 20_000,
    });
    await expectActiveTab(page, "task");

    await page.goto(`${baseURL}${pagePath(lesson, "progress")}#section`);
    await expect(trigger(page, lesson.sessionId)).toBeVisible({
      timeout: 20_000,
    });
    await expectActiveTab(page, "progress");
  });

  test("shows the names of the tabs in French", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createActionsSetup(request, apiURL);
    const lesson = setup.lessons[0];
    await openLessonPage(page, baseURL!, lesson, "detail");

    await chooseFrench(page);

    await expect(tabTrigger(page, "detail")).toHaveText("Détails de la leçon");
    await expect(tabTrigger(page, "task")).toHaveText("Activités");
    await expect(tabTrigger(page, "progress")).toHaveText("Progression");
  });

  test("has one id per tab", async ({ page, baseURL, request, apiURL }) => {
    const setup = await createActionsSetup(request, apiURL);
    const lesson = setup.lessons[0];
    await openLessonPage(page, baseURL!, lesson, "progress");

    for (const which of lessonPages) {
      await expect(page.getByTestId(tabIds[which])).toHaveText(tabNames[which]);
      await expect(page.getByTestId(tabIds[which])).toHaveAttribute(
        "href",
        pagePath(lesson, which),
      );
    }
  });
});

test.describe("the Tasks crumb of the pages below a task", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  for (const which of taskPages) {
    test(`shows one Tasks crumb which links to the task list of the lesson on the ${which} page of a task`, async ({
      page,
      baseURL,
      request,
      apiURL,
    }) => {
      const setup = await createActionsSetup(request, apiURL);
      const lesson = setup.lessons[0];
      await routeEditor(page);

      await page.goto(
        `${baseURL}${pagePath(lesson, `task/${setup.taskId}/${which}`)}`,
      );

      await expect(tasksCrumb(page)).toHaveCount(1, { timeout: 20_000 });
      await expect(tasksCrumb(page)).toHaveAttribute(
        "href",
        pagePath(lesson, "task"),
      );
      // the other two tabs are not drawn as crumbs and there is no tab bar
      await expect(
        breadcrumb(page).getByRole("link", {
          name: "Lesson Details",
          exact: true,
        }),
      ).toHaveCount(0);
      await expect(
        breadcrumb(page).getByRole("link", { name: "Progress", exact: true }),
      ).toHaveCount(0);
      await expect(page.getByTestId(tabIds.task)).toHaveCount(0);
    });
  }

  test("opens the task list of the lesson when the crumb is clicked", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createActionsSetup(request, apiURL);
    const lesson = setup.lessons[0];
    await page.goto(
      `${baseURL}${pagePath(lesson, `task/${setup.taskId}/analysis`)}`,
    );
    await expect(tasksCrumb(page)).toHaveCount(1, { timeout: 20_000 });

    await tasksCrumb(page).click();

    await page.waitForURL(`${baseURL}${pagePath(lesson, "task")}`);
    await expectActiveTab(page, "task");
    await expect(page.getByTestId("session-task-list")).toBeVisible();
  });

  test("shows the same crumb on the page of a student of the class", async ({
    page,
    baseURL,
    request,
    apiURL,
    workerConfig,
  }) => {
    const setup = await createActionsSetup(request, apiURL);
    const lesson = setup.lessons[0];
    const db = await openDatabase(workerConfig);
    let studentId: number;
    try {
      studentId = (await insertStudent(db, lesson.classId)).studentId;
    } finally {
      await db.end();
    }

    await page.goto(
      `${baseURL}${pagePath(lesson, `task/${setup.taskId}/student/${studentId}`)}`,
    );

    await expect(tasksCrumb(page)).toHaveCount(1, { timeout: 20_000 });
    await expect(tasksCrumb(page)).toHaveAttribute(
      "href",
      pagePath(lesson, "task"),
    );
  });

  test("draws no crumb while the lesson is loading and draws it after the lesson has arrived", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createActionsSetup(request, apiURL);
    const lesson = setup.lessons[0];
    const held = await holdAnswer(page, "GET", lessonPath(lesson));

    await page.goto(
      `${baseURL}${pagePath(lesson, `task/${setup.taskId}/analysis`)}`,
    );
    await expect.poll(() => held.seen()).toBeGreaterThan(0);

    await expect(breadcrumb(page)).toBeVisible();
    await expect(tasksCrumb(page)).toHaveCount(0);
    // no crumb is built from ids which are not known yet
    await expect(breadcrumb(page).locator("a[href*='undefined']")).toHaveCount(
      0,
    );

    held.release();

    await expect(tasksCrumb(page)).toHaveCount(1);
    await expect(tasksCrumb(page)).toHaveAttribute(
      "href",
      pagePath(lesson, "task"),
    );
  });
});
