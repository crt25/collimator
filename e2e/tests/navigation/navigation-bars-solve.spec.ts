import { expect, test } from "../../helpers";
import {
  adminHeaders,
  closeStudents,
  getLesson,
  joinAsStudent,
  Lesson,
  paths,
} from "../task/solve-submit-helpers";
import { readCrumbs, trail } from "./navigation-bars-helpers";

const titlesOf = async (
  request: import("@playwright/test").APIRequestContext,
  apiURL: string,
  lesson: Lesson,
): Promise<{ lessonTitle: string; taskTitle: string }> => {
  const headers = adminHeaders();
  const session = await request.get(`${apiURL}${paths(lesson).session}`, {
    headers,
  });
  const task = await request.get(
    `${apiURL}/api/v0/tasks/${lesson.taskIds[0]}`,
    { headers },
  );
  expect(session.status()).toBe(200);
  expect(task.status()).toBe(200);

  return {
    lessonTitle: (await session.json()).title,
    taskTitle: (await task.json()).title,
  };
};

test.describe("the trail of the page where a student solves a task", () => {
  test.afterEach(async () => {
    await closeStudents();
  });

  test("shows the title of the lesson and the title of the task as two buttons, and no Home crumb", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const { lessonTitle, taskTitle } = await titlesOf(request, apiURL, lesson);

    const page = await joinAsStudent(browser, lesson, { stub: true });

    await expect(page.getByTestId("toggle-session-menu-button")).toHaveText(
      lessonTitle,
    );
    expect(await readCrumbs(page)).toEqual([
      { text: lessonTitle, href: null, kind: "button" },
      { text: taskTitle, href: null, kind: "button" },
    ]);
    await expect(trail(page).getByRole("link", { name: "Home" })).toHaveCount(
      0,
    );
    await expect(trail(page).getByText("Home")).toHaveCount(0);
    await expect(page.getByRole("tab")).toHaveCount(0);
  });

  for (const which of ["lesson", "task"]) {
    test(`opens the menu of the lesson when the crumb of the ${which} is clicked`, async ({
      browser,
      baseURL,
      request,
      apiURL,
    }, testInfo) => {
      const lesson = await getLesson(browser, baseURL!, testInfo);
      const { lessonTitle, taskTitle } = await titlesOf(
        request,
        apiURL,
        lesson,
      );
      const page = await joinAsStudent(browser, lesson, { stub: true });
      await expect(page.getByTestId("session-name")).toBeHidden();

      await trail(page)
        .getByRole("button", {
          name: which === "lesson" ? lessonTitle : taskTitle,
          exact: true,
        })
        .click();

      await expect(page.getByTestId("session-name")).toBeVisible();
      await expect(page.getByTestId("session-name")).toContainText(lessonTitle);
    });
  }
});
