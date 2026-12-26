import { expect, test } from "../../helpers";
import { failRequests, getLesson, openAsAdmin } from "./solve-submit-helpers";
import { holdRequests } from "./solve-load-helpers";
import {
  closeVisitors,
  genericError,
  networkError,
  newVisitorContext,
  nextProgressAnswer,
  openJoinPage,
  progressPath,
  rowTitles,
} from "./student-task-list-helpers";
import { openMenu } from "./student-workspace-helpers";

test.describe("task list: loading and failures", () => {
  test.afterEach(async () => {
    await closeVisitors();
  });

  test("shows a spinner in place of the table while the progress is on its way", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    let hold: Awaited<ReturnType<typeof holdRequests>> | undefined;

    const page = await openJoinPage(browser, lesson, async (prepared) => {
      hold = await holdRequests(prepared, progressPath(lesson));
    });

    await expect(page.getByRole("progressbar")).toBeVisible();
    await expect(page.getByTestId("join-session-button")).toBeVisible();
    await expect(page.getByRole("columnheader")).toHaveCount(0);
    await expect(page.locator("tbody tr")).toHaveCount(0);

    hold!.release();

    await expect(page.locator("tbody tr")).toHaveCount(lesson.taskIds.length);
    await expect(page.getByRole("progressbar")).toHaveCount(0);
  });

  test("replaces the table with the generic error when the progress cannot be loaded", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);

    const page = await openJoinPage(browser, lesson, async (prepared) => {
      await failRequests(prepared, progressPath(lesson), 500);
    });

    await expect(page.getByText(genericError)).toBeVisible();
    await expect(page.getByRole("columnheader")).toHaveCount(0);
    expect(await rowTitles(page)).toEqual([]);
    // the rest of the page stays usable
    await expect(page.getByTestId("join-session-button")).toBeEnabled();
    await expect(page.getByText("A description.")).toBeVisible();
  });

  test("shows the network error when the progress request cannot reach the server", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);

    const page = await openJoinPage(browser, lesson, async (prepared) => {
      await prepared.route(
        (url) => url.pathname === progressPath(lesson),
        (route) => route.abort("failed"),
      );
    });

    await expect(page.getByText(networkError)).toBeVisible();
    await expect(page.getByText(genericError)).toHaveCount(0);
    await expect(page.locator("tbody tr")).toHaveCount(0);
    await expect(page.getByTestId("join-session-button")).toBeEnabled();
  });

  test("shows the table by itself once a failing request succeeds on the retry", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    let calls = 0;

    const page = await openJoinPage(browser, lesson, async (prepared) => {
      await prepared.route(
        (url) => url.pathname === progressPath(lesson),
        (route) => {
          calls++;
          if (calls === 1) {
            return route.fulfill({
              status: 500,
              contentType: "application/json",
              headers: { "Access-Control-Allow-Origin": "*" },
              body: JSON.stringify({ message: "refused by the test" }),
            });
          }

          return route.fallback();
        },
      );
    });

    await expect(page.getByText(genericError)).toBeVisible();

    // SWR tries again after about five seconds, without a reload
    await expect(page.locator("tbody tr")).toHaveCount(lesson.taskIds.length, {
      timeout: 30000,
    });
    await expect(page.getByText(genericError)).toHaveCount(0);
    expect(calls).toBe(2);
  });

  test("signs the student out when the progress request is answered with 401", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const context = await newVisitorContext(browser);
    const page = await context.newPage();
    await failRequests(page, progressPath(lesson), 401);
    const signOut = page.waitForRequest(
      (request) =>
        new URL(request.url()).pathname.replace(/\/$/, "") === "/logout",
    );
    await page.goto(lesson.link);

    await signOut;
    await expect(page).not.toHaveURL(/\/join/);
    await expect(page.locator("tbody tr")).toHaveCount(0);
  });

  test("shows the generic error in place of the list to a teacher, under the heading of the menu (known quirk)", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const context = await newVisitorContext(browser);
    const page = await context.newPage();
    await openAsAdmin(page, baseURL!, lesson, true);
    const answer = nextProgressAnswer(page, lesson);

    await openMenu(page);

    expect((await answer).status()).toBe(403);
    await expect(page.getByText(genericError)).toBeVisible();
    await expect(page.getByTestId("session-name")).toBeVisible();
    for (const taskId of lesson.taskIds) {
      await expect(page.getByTestId(`task-${taskId}-title`)).toHaveCount(0);
    }
  });
});
