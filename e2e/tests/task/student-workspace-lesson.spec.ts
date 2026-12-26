import { expect, test } from "../../helpers";
import { closeStudents, getLesson, paths } from "./solve-submit-helpers";
import { holdRequests, joinWithStub } from "./solve-load-helpers";
import {
  createLessonWithTexts,
  header,
  menuDialog,
  openMenu,
  readTask,
  routeLessonTexts,
} from "./student-workspace-helpers";
import { getTasksControllerFindOneV0Url } from "@/api/collimator/generated/endpoints/tasks/tasks";

const words = (count: number, prefix: string): string =>
  Array.from({ length: count }, (_, index) => `${prefix}${index}`).join(" ");

// the server accepts at most 200 characters for the title and 2000 for the text
const longTitle = words(30, "title").slice(0, 200).trim();
const longDescription = words(400, "text").slice(0, 2000).trim();

test.describe("lesson texts in the session menu", () => {
  test.afterEach(async () => {
    await closeStudents();
  });

  test("shows a long title and a long description in full, not cut", async ({
    browser,
    baseURL,
    apiURL,
    request,
  }) => {
    const lesson = await createLessonWithTexts(
      browser,
      baseURL!,
      request,
      apiURL!,
      { title: longTitle, description: longDescription },
    );
    const page = await joinWithStub(browser, lesson);

    await openMenu(page);

    const heading = page.getByTestId("session-name");
    const description = menuDialog(page).getByText(longDescription);
    await expect(heading).toHaveText(`${longTitle} - Tasks`);
    await expect(description).toBeVisible();

    for (const [name, element] of [
      ["title", heading],
      ["description", description],
    ] as const) {
      const measures = await element.evaluate((node) => {
        const style = getComputedStyle(node);

        return {
          lineClamp: style.getPropertyValue("-webkit-line-clamp"),
          lines:
            node.getBoundingClientRect().height / parseFloat(style.lineHeight),
          overflow: style.overflow,
        };
      });

      expect(measures.lineClamp, `${name} has no line clamp`).toBe("none");
      // the title wraps to two lines at least and the description to many more
      expect(measures.lines, `${name} uses several lines`).toBeGreaterThan(1.5);
      expect(measures.overflow, `${name} is not hidden`).toBe("visible");
    }
  });

  test("keeps a title without spaces inside the dialog", async ({
    browser,
    baseURL,
    apiURL,
    request,
  }) => {
    const title = "W".repeat(200);
    const lesson = await createLessonWithTexts(
      browser,
      baseURL!,
      request,
      apiURL!,
      { title, description: "A description." },
    );
    const page = await joinWithStub(browser, lesson);

    await openMenu(page);

    const heading = page.getByTestId("session-name");
    await expect(heading).toHaveText(`${title} - Tasks`);
    const box = await heading.boundingBox();
    const dialog = await menuDialog(page).boundingBox();
    expect(box!.x + box!.width).toBeLessThanOrEqual(dialog!.x + dialog!.width);
  });

  test("shows only the heading when the lesson has no description", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    // the server refuses a lesson without description, so the page is given one
    const page = await joinWithStub(browser, lesson, {
      prepare: (prepared) =>
        routeLessonTexts(prepared, lesson, (session) => {
          session.description = "";
        }),
    });

    await openMenu(page);

    await expect(page.getByTestId("session-name")).toBeVisible();
    const paragraphs = page
      .getByTestId("session-name")
      .locator("xpath=..")
      .locator("p");
    await expect(paragraphs).toHaveCount(1);
  });
});

test.describe("header of the solve page while it loads", () => {
  test.afterEach(async () => {
    await closeStudents();
  });

  test("shows the application name instead of the breadcrumb while the lesson loads", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinWithStub(browser, lesson);
    const hold = await holdRequests(page, paths(lesson).session);

    await page.reload();

    await expect(header(page).getByText("ClassMosaic")).toBeVisible();
    await expect(page.getByTestId("submit-solution-button")).toBeVisible();
    await expect(page.getByRole("button", { name: "English" })).toBeVisible();
    await expect(page.getByTestId("toggle-session-menu-button")).toHaveCount(0);

    hold.release();

    await expect(page.getByTestId("toggle-session-menu-button")).toBeVisible();
    await expect(header(page).getByText("ClassMosaic")).toHaveCount(0);
  });

  test("names the tab after the task only once the task has loaded", async ({
    browser,
    baseURL,
    apiURL,
    request,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const task = await readTask(request, apiURL!, lesson.taskIds[0]);
    const page = await joinWithStub(browser, lesson);
    const hold = await holdRequests(
      page,
      getTasksControllerFindOneV0Url(lesson.taskIds[0]),
    );

    await page.reload();

    await expect(page).toHaveTitle(/Solve -$/);
    await expect(page.getByTestId("toggle-session-menu-button")).toHaveCount(0);

    hold.release();

    await expect(page).toHaveTitle(new RegExp(`Solve - ${task.title}$`));
  });

  test("shows the task description inside the header, below the bar", async ({
    browser,
    baseURL,
    apiURL,
    request,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const task = await readTask(request, apiURL!, lesson.taskIds[0]);
    const page = await joinWithStub(browser, lesson);

    const description = header(page).getByText(task.description, {
      exact: true,
    });
    await expect(description).toBeVisible();

    const bar = await header(page).locator("menu").boundingBox();
    const text = await description.boundingBox();
    expect(text!.y).toBeGreaterThanOrEqual(bar!.y + bar!.height);
  });
});
