/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { Page } from "@playwright/test";
import { expect, test } from "../../helpers";
import {
  adminHeaders,
  at,
  closeStudents,
  expectAppStillHandled,
  expectNotShown,
  failRequests,
  getLesson,
  joinAsStudent,
  openAsAdmin,
  paths,
  saveError,
} from "./solve-submit-helpers";
import {
  appLog,
  chooseFrench,
  joinWithStub,
  routeStub,
  sendFromApp,
  setBehaviour,
  taskFilePath,
  toasts,
} from "./solve-load-helpers";
import { getTasksControllerFindOneV0Url } from "@/api/collimator/generated/endpoints/tasks/tasks";

const unreachable =
  "The server could not be reached. Please check your internet connection and try again.";
const loadError =
  "An error occurred while loading this content. Please try again later.";

const languages = async (page: Page) =>
  (await appLog(page))
    .filter((entry) => entry.done)
    .map((entry) => `${entry.method}:${entry.language}`);

test.describe("language, messages and frame of the solve page", () => {
  test.afterEach(async () => {
    await closeStudents();
  });

  test("starts the app in the language the student chose", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinWithStub(browser, lesson);
    await chooseFrench(page);

    await page.reload();

    await expect
      .poll(() => languages(page).catch(() => []))
      .toEqual(["loadTask:fr"]);
  });

  test("tells the loaded app about a new language without loading again", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinWithStub(browser, lesson);
    await expect.poll(() => languages(page)).toEqual(["loadTask:en"]);

    await chooseFrench(page);
    await expect
      .poll(() => languages(page))
      .toEqual(["loadTask:en", "setLocale:fr"]);
    await expectAppStillHandled(page);

    expect(await languages(page)).toEqual(["loadTask:en", "setLocale:fr"]);
  });

  test("does not tell the student that the app could not change its language", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinWithStub(browser, lesson);
    await setBehaviour(page, { setLocale: "error" });

    await chooseFrench(page);
    await expect.poll(() => languages(page)).toContainEqual("setLocale:fr");
    await expectAppStillHandled(page);

    // only the marker
    await expect(toasts(page)).toHaveCount(1);
    await expect(saveError(page)).toBeHidden();
    await expect(page.getByTestId("submit-solution-button")).toHaveText(
      "Soumettre la solution",
    );
  });

  test("offers neither import nor export", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinWithStub(browser, lesson);

    await expect(page.getByTestId("submit-solution-button")).toBeVisible();
    await expectNotShown(page.getByRole("button", { name: /import|export/i }));
  });

  test("shows a message of the app with its title and text", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinWithStub(browser, lesson);

    await sendFromApp(page, "postMessage", {
      title: "title from the app",
      message: "text from the app",
      type: "info",
    });

    await expect(page.getByText("title from the app")).toBeVisible();
    await expect(page.getByText("text from the app")).toBeVisible();
    await expect(toasts(page)).toHaveCount(1);
  });

  test("ignores a message of the app without title and text", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinWithStub(browser, lesson);

    await sendFromApp(page, "postMessage", {
      title: "",
      message: "",
      type: "error",
    });
    await expectAppStillHandled(page);

    // only the marker
    await expect(toasts(page)).toHaveCount(1);
  });

  test("shows the lesson and the task and names the tab after the task", async ({
    browser,
    baseURL,
    apiURL,
    request,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const headers = adminHeaders();
    const session = await (
      await request.get(`${apiURL}${paths(lesson).session}`, { headers })
    ).json();
    const task = await (
      await request.get(
        `${apiURL}${getTasksControllerFindOneV0Url(lesson.taskIds[0])}`,
        { headers },
      )
    ).json();

    const page = await joinWithStub(browser, lesson);

    await expect(page.getByTestId("toggle-session-menu-button")).toHaveText(
      session.title,
    );
    await expect(page.getByText(task.title, { exact: true })).toBeVisible();
    await expect(page.getByText(task.description)).toBeVisible();
    await expect(page).toHaveTitle(new RegExp(`Solve - ${task.title}`));
  });

  for (const { failure, message, abort } of [
    { failure: "the server fails", message: loadError, abort: false },
    { failure: "the network drops", message: unreachable, abort: true },
  ]) {
    test(`shows an error instead of the app when ${failure} on the task file`, async ({
      browser,
      baseURL,
    }, testInfo) => {
      const lesson = await getLesson(browser, baseURL!, testInfo);
      const file = taskFilePath(lesson.taskIds[0]);

      const page = await joinAsStudent(browser, lesson, {
        waitForApp: false,
        prepare: async (page) => {
          if (abort) {
            await page.route(at(file), (route) => route.abort());
          } else {
            await failRequests(page, file, 500);
          }
        },
      });

      await expect(page.getByText(message)).toBeVisible();
      await expect(page.locator("iframe")).toHaveCount(0);
    });
  }

  test("reports an unsupported application type with the task id", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const taskId = lesson.taskIds[0];

    const page = await joinAsStudent(browser, lesson, {
      waitForApp: false,
      prepare: async (page) => {
        await page.route(
          at(getTasksControllerFindOneV0Url(taskId)),
          async (route) => {
            // the browser asks for permission first
            if (route.request().method() !== "GET") {
              await route.continue();
              return;
            }
            const response = await route.fetch();
            await route.fulfill({
              response,
              json: { ...(await response.json()), type: "OTHER" },
            });
          },
        );
      },
    });

    await expect(
      page.getByText(
        `The unsupported application type OTHER was selected (Task id ${taskId}). Please report this issue.`,
      ),
    ).toBeVisible();
    await expect(page.locator("iframe")).toHaveCount(0);
  });

  test("loads the bare task for a teacher or admin", async ({
    page,
    baseURL,
    browser,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    await routeStub(page);
    const latest = page.waitForResponse(
      (response) =>
        response.request().method() === "GET" &&
        new URL(response.url()).pathname === paths(lesson).latest,
    );

    await openAsAdmin(page, baseURL!, lesson, false);

    expect((await latest).status()).toBe(403);
    await expect
      .poll(() => languages(page).catch(() => []))
      .toEqual(["loadTask:en"]);
  });
});
