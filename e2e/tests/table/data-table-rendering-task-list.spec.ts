import { Locator, Page } from "@playwright/test";
import { expect, test } from "../../helpers";
import { JoinAnonymousSessionPageModel } from "../sessions/join-anonymous-session-page-model";
import {
  Lesson,
  closeStudents,
  getLesson,
  joinAsStudent,
  paths,
} from "../task/solve-submit-helpers";
import { switchToTask } from "../task/solve-load-helpers";

const transparent = "rgba(0, 0, 0, 0)";

const background = (row: Locator): Promise<string> =>
  row.evaluate((element) => getComputedStyle(element).backgroundColor);

const taskRows = (page: Page): Locator => page.locator("tbody tr");

const rowOfTask = (page: Page, taskId: number): Locator =>
  taskRows(page).filter({ has: page.getByTestId(`task-${taskId}-title`) });

/** Opens the join page of the lesson as a student who has not joined. */
const openJoinPage = async (page: Page, lesson: Lesson): Promise<void> => {
  await page.goto(lesson.link);
  await JoinAnonymousSessionPageModel.create(page);
  await expect(taskRows(page)).toHaveCount(lesson.taskIds.length);
};

const openMenu = async (page: Page): Promise<void> => {
  await page.getByTestId("toggle-session-menu-button").click();
  await expect(page.getByTestId("session-name")).toBeVisible();
};

test.describe("the task list of a lesson", () => {
  test.afterEach(async () => {
    await closeStudents();
  });

  test("shows the text No tasks found. when the lesson has no tasks", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const context = await browser.newContext();
    try {
      const student = await context.newPage();
      await student.route(
        (url) => url.pathname === paths(lesson).session,
        async (route) => {
          if (route.request().method() !== "GET") {
            return route.fallback();
          }
          try {
            const response = await route.fetch();
            const body = await response.json();
            await route.fulfill({ response, json: { ...body, tasks: [] } });
          } catch {
            // the page went away while the answer was on its way
          }
        },
      );

      await student.goto(lesson.link);

      const empty = student.getByTestId("empty-state-content");
      await expect(empty).toBeVisible();
      await expect(empty).toHaveText("No tasks found.");
      await expect(student.locator("table")).toHaveCount(0);
    } finally {
      await context.close();
    }
  });

  test("shows the whole status of a task, a dot and the words Not Started, in a cell wider than one icon", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const context = await browser.newContext();
    try {
      const student = await context.newPage();
      await openJoinPage(student, lesson);
      const status = taskRows(student)
        .first()
        .locator("td")
        .nth(1)
        .getByText("Not Started");

      await expect(status).toBeVisible();
      const box = await status.boundingBox();
      const cell = await taskRows(student)
        .first()
        .locator("td")
        .nth(1)
        .boundingBox();
      expect(box!.width).toBeGreaterThan(16);
      expect(box!.x + box!.width).toBeLessThanOrEqual(cell!.x + cell!.width);
      // the words stay on one line: the box is not as high as two lines of text
      expect(box!.height).toBeLessThan(30);
    } finally {
      await context.close();
    }
  });

  test("highlights no row on the join page", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const context = await browser.newContext();
    try {
      const student = await context.newPage();
      await openJoinPage(student, lesson);

      for (const taskId of lesson.taskIds) {
        expect(await background(rowOfTask(student, taskId))).toBe(transparent);
      }
    } finally {
      await context.close();
    }
  });

  test("highlights the row of the current task in the lesson menu and no other row", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const student = await joinAsStudent(browser, lesson, { stub: true });
    const [current, other] = lesson.taskIds;

    await openMenu(student);

    await expect(taskRows(student)).toHaveCount(2);
    expect(await background(rowOfTask(student, current))).not.toBe(transparent);
    expect(await background(rowOfTask(student, other))).toBe(transparent);
  });

  test("moves the highlight to the row of the task which was opened", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const student = await joinAsStudent(browser, lesson, { stub: true });
    const [first, second] = lesson.taskIds;
    await switchToTask(student, lesson, second);

    await openMenu(student);

    await expect(taskRows(student)).toHaveCount(2);
    expect(await background(rowOfTask(student, second))).not.toBe(transparent);
    expect(await background(rowOfTask(student, first))).toBe(transparent);
  });

  test("opens the task of a row when a cell of the row is clicked", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const student = await joinAsStudent(browser, lesson, { stub: true });
    const other = lesson.taskIds[1];
    await openMenu(student);

    await rowOfTask(student, other).locator("td").nth(1).click();

    await student.waitForURL(
      (url) => url.pathname === paths(lesson, other).solve,
    );
  });
});
