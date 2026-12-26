import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { trigger } from "../classes/class-actions-helpers";
import { createStoredClass } from "../classes/class-update-helpers";
import { JoinAnonymousSessionPageModel } from "../sessions/join-anonymous-session-page-model";
import { createStoredTask, unique } from "../task/task-form-fields-helpers";
import { closeStudents, joinAsStudent } from "../task/solve-submit-helpers";
import { makeLongLesson } from "./page-layout-and-imprint-lesson";
import {
  boxOf,
  footerRoot,
  pageTitle,
  styleOf,
  wordsUpTo,
} from "./page-layout-and-imprint-helpers";

test.describe("the heading of a page", () => {
  test.describe("of the admin", () => {
    test.beforeEach(async ({ context }) => {
      await useAdminUser(context);
    });

    test("cuts a long title to one line and a long description to two, and keeps their text", async ({
      page,
      baseURL,
      request,
      apiURL,
    }) => {
      const title = wordsUpTo(unique("A task title which runs over"), 59);
      const description = wordsUpTo(
        "A task description which keeps going over several lines.",
        1200,
      );
      const taskId = await createStoredTask(request, apiURL, {
        title,
        description,
      });
      await page.setViewportSize({ width: 500, height: 900 });
      await page.goto(`${baseURL}/task/${taskId}/detail`);
      const titleElement = pageTitle(page, title);
      const descriptionElement = pageTitle(page, description);
      await expect(titleElement).toHaveCount(1);
      await expect(descriptionElement).toHaveCount(1);

      const titleStyle = await styleOf(titleElement, [
        "-webkit-line-clamp",
        "overflow",
      ]);
      const descriptionStyle = await styleOf(descriptionElement, [
        "-webkit-line-clamp",
        "overflow",
      ]);
      const lines = async (
        locator: typeof titleElement,
      ): Promise<{ scroll: number; client: number }> =>
        locator.evaluate((element) => ({
          scroll: element.scrollHeight,
          client: element.clientHeight,
        }));

      expect(titleStyle["-webkit-line-clamp"]).toBe("1");
      expect(titleStyle.overflow).toBe("hidden");
      expect(descriptionStyle["-webkit-line-clamp"]).toBe("2");
      expect(descriptionStyle.overflow).toBe("hidden");
      const titleLines = await lines(titleElement);
      const descriptionLines = await lines(descriptionElement);
      expect(titleLines.scroll).toBeGreaterThan(titleLines.client);
      expect(descriptionLines.scroll).toBeGreaterThan(descriptionLines.client);
      await expect(titleElement).toHaveText(title);
      await expect(descriptionElement).toHaveText(description);
    });

    test("does not cut a title which fits on its line", async ({
      page,
      baseURL,
      request,
      apiURL,
    }) => {
      const title = unique("Short task");
      const taskId = await createStoredTask(request, apiURL, {
        title,
        description: "A short description.",
      });
      await page.goto(`${baseURL}/task/${taskId}/detail`);
      const titleElement = pageTitle(page, title);
      await expect(titleElement).toHaveCount(1);

      const sizes = await titleElement.evaluate((element) => ({
        scroll: element.scrollHeight,
        client: element.clientHeight,
      }));

      expect(sizes.scroll).toBe(sizes.client);
    });

    test("puts the actions to the right of the heading, in one row", async ({
      page,
      baseURL,
      request,
      apiURL,
    }) => {
      const name = unique("Heading class");
      const classId = await createStoredClass(request, apiURL, name);
      await page.setViewportSize({ width: 1000, height: 900 });
      await page.goto(`${baseURL}/class/${classId}/detail`);
      const title = pageTitle(page, name);
      await expect(trigger(page, classId)).toBeVisible();

      const heading = await boxOf(title);
      const actions = await boxOf(trigger(page, classId));

      expect(actions.x).toBeGreaterThan(heading.x + heading.width - 1);
      expect(actions.y).toBeLessThan(heading.y + heading.height);
      expect(actions.y + actions.height).toBeGreaterThan(heading.y);
    });

    test("keeps the actions on the row when the name is long", async ({
      page,
      baseURL,
      request,
      apiURL,
    }) => {
      const name = "x".repeat(60);
      const classId = await createStoredClass(request, apiURL, name);
      await page.setViewportSize({ width: 600, height: 900 });
      await page.goto(`${baseURL}/class/${classId}/detail`);
      const title = pageTitle(page, name);
      await expect(trigger(page, classId)).toBeVisible();

      const heading = await boxOf(title);
      const actions = await boxOf(trigger(page, classId));
      const scrolls = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );

      expect(actions.x).toBeGreaterThanOrEqual(heading.x + heading.width - 1);
      expect(actions.x + actions.width).toBeLessThanOrEqual(600);
      expect(actions.y).toBeLessThan(heading.y + heading.height);
      expect(scrolls).toBe(false);
      await expect(title).toHaveText(name);
    });
  });

  test.describe("of a student", () => {
    test.afterEach(async () => {
      await closeStudents();
    });

    test("shows a long title and description in full on the join page", async ({
      browser,
      baseURL,
      request,
      apiURL,
      page,
    }) => {
      const lesson = await makeLongLesson(browser, baseURL!, request, apiURL);
      await page.setViewportSize({ width: 500, height: 900 });
      await page.goto(lesson.link);
      await JoinAnonymousSessionPageModel.create(page);
      const title = pageTitle(page, lesson.title);
      const description = pageTitle(page, lesson.description);
      await expect(title).toHaveCount(1);
      await expect(description).toHaveCount(1);

      const titleStyle = await styleOf(title, ["-webkit-line-clamp"]);
      const descriptionStyle = await styleOf(description, [
        "-webkit-line-clamp",
        "font-size",
      ]);
      const sizes = await description.evaluate((element) => ({
        scroll: element.scrollHeight,
        client: element.clientHeight,
      }));
      const titleBox = await boxOf(title);
      const descriptionBox = await boxOf(description);

      expect(titleStyle["-webkit-line-clamp"]).toBe("none");
      expect(descriptionStyle["-webkit-line-clamp"]).toBe("none");
      expect(sizes.scroll).toBe(sizes.client);
      expect(titleBox.height).toBeGreaterThan(36);
      expect(descriptionBox.height).toBeGreaterThan(
        Number.parseFloat(descriptionStyle["font-size"]) * 4,
      );
      await expect(title).toBeVisible();
    });

    test("puts a space of 1rem above and below the join page", async ({
      browser,
      baseURL,
      request,
      apiURL,
      page,
    }) => {
      const lesson = await makeLongLesson(browser, baseURL!, request, apiURL);
      await page.goto(lesson.link);
      await JoinAnonymousSessionPageModel.create(page);

      const spacers = footerRoot(page).locator(
        "xpath=preceding-sibling::div[not(*) and not(normalize-space())]",
      );

      await expect(spacers).toHaveCount(2);
      for (const index of [0, 1]) {
        expect(
          (await styleOf(spacers.nth(index), ["padding-top"]))["padding-top"],
        ).toBe("16px");
      }
    });

    test("names the lesson in the menu of the solve page, with the description beside it", async ({
      browser,
      baseURL,
      request,
      apiURL,
    }) => {
      const lesson = await makeLongLesson(browser, baseURL!, request, apiURL);
      const page = await joinAsStudent(browser, lesson, { waitForApp: false });

      await page.getByTestId("toggle-session-menu-button").click();
      const name = page.getByTestId("session-name");

      await expect(name).toHaveCount(1);
      await expect(name).toHaveText(`${lesson.title} - Tasks`);
      await expect(name).not.toContainText(lesson.description);
      await expect(pageTitle(page, lesson.description)).toHaveCount(1);
      await expect(name.locator("xpath=following-sibling::*[1]")).toHaveText(
        lesson.description,
      );
    });

    test("adds a space of 1rem under the task list of the menu", async ({
      browser,
      baseURL,
      request,
      apiURL,
    }) => {
      const lesson = await makeLongLesson(browser, baseURL!, request, apiURL);
      const page = await joinAsStudent(browser, lesson, { waitForApp: false });

      await page.getByTestId("toggle-session-menu-button").click();
      await expect(page.getByTestId("session-name")).toBeVisible();
      const spacer = page
        .getByRole("dialog")
        .locator("xpath=.//div[not(*) and not(normalize-space())]")
        .last();

      expect((await styleOf(spacer, ["padding-top"]))["padding-top"]).toBe(
        "16px",
      );
    });
  });
});
