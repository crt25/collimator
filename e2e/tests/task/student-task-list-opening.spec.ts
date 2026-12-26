import { expect, test } from "../../helpers";
import { closeStudents, getLesson, paths } from "./solve-submit-helpers";
import {
  appLoads,
  documentId,
  expectLoads,
  joinWithStub,
  loadSummary,
  markTaskFiles,
  routeStub,
  sendFromApp,
} from "./solve-load-helpers";
import {
  closeVisitors,
  expectStatus,
  openJoinPage,
  rowTitles,
  statusOf,
} from "./student-task-list-helpers";
import {
  currentRowColour,
  openMenu,
  otherRowColour,
  readLesson,
  readTask,
  taskRow,
} from "./student-workspace-helpers";

test.describe("task list: opening a task", () => {
  test.afterEach(async () => {
    await closeStudents();
    await closeVisitors();
  });

  test("opens the task of a row on the join page, also for a click beside the title", async ({
    browser,
    baseURL,
    apiURL,
    request,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const second = lesson.taskIds[1];
    const secondTask = await readTask(request, apiURL!, second);
    const page = await openJoinPage(browser, lesson, async (prepared) => {
      await routeStub(prepared);
      await markTaskFiles(prepared, lesson);
    });
    await expectStatus(page, second, "Not Started");

    // the cell of the progress, not the title
    await statusOf(page, second).click();

    await page.waitForURL(
      (url) => url.pathname === paths(lesson, second).solve,
    );
    await expect(page).toHaveTitle(new RegExp(`Solve - ${secondTask.title}`));
    // the second task was loaded, not the first one which Join would open
    // the frame of the app is replaced while the task changes: ask again
    // until the new frame answers
    await expect
      .poll(async () => {
        try {
          return (await appLoads(page)).map((entry) => entry.task);
        } catch {
          return undefined;
        }
      })
      .toEqual([`task file ${second}`]);
  });

  test("marks the current task in the menu and moves the mark with a click on the progress of another row", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const [first, second] = lesson.taskIds;
    const page = await joinWithStub(browser, lesson);
    await openMenu(page);
    await expect(taskRow(page, first)).toHaveCSS(
      "background-color",
      currentRowColour,
    );
    await expect(taskRow(page, second)).toHaveCSS(
      "background-color",
      otherRowColour,
    );

    await statusOf(page, second).click();

    await page.waitForURL(
      (url) => url.pathname === paths(lesson, second).solve,
    );
    // the menu belongs to the page, which stays while the task changes
    await expect(page.getByTestId("session-name")).toBeVisible();
    await expect(taskRow(page, second)).toHaveCSS(
      "background-color",
      currentRowColour,
    );
    await expect(taskRow(page, first)).toHaveCSS(
      "background-color",
      otherRowColour,
    );
  });

  test("leaves the page as it is on a click on the row of the current task", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const [first] = lesson.taskIds;
    const page = await joinWithStub(browser, lesson);
    await openMenu(page);
    const document = await documentId(page);
    await expectLoads(page, ["loadTask"]);

    await statusOf(page, first).click();
    // the marker comes back only after the page has handled the click
    await sendFromApp(page, "postMessage", {
      title: "marker toast",
      message: "",
      type: "info",
    });
    await expect(page.getByText("marker toast")).toBeVisible();

    expect(new URL(page.url()).pathname).toBe(paths(lesson, first).solve);
    await expect(page.getByTestId("session-name")).toBeVisible();
    expect(await documentId(page)).toBe(document);
    expect(await loadSummary(page)).toEqual(["loadTask"]);
  });

  test("shows the lesson title above the same list in the menu", async ({
    browser,
    baseURL,
    apiURL,
    request,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const texts = await readLesson(request, apiURL!, lesson);
    const titles: string[] = [];
    for (const taskId of lesson.taskIds) {
      titles.push((await readTask(request, apiURL!, taskId)).title);
    }
    const joinPage = await openJoinPage(browser, lesson);
    await expect(joinPage.locator("tbody tr")).toHaveCount(titles.length);
    const onJoinPage = await rowTitles(joinPage);
    const page = await joinWithStub(browser, lesson);

    await openMenu(page);

    await expect(page.getByTestId("session-name")).toHaveText(
      `${texts.title} - Tasks`,
    );
    await expect(page.getByRole("columnheader")).toHaveText([
      "Task",
      "Progress",
    ]);
    await expect(page.locator("tbody tr")).toHaveCount(titles.length);
    expect(await rowTitles(page)).toEqual(onJoinPage);
    expect(onJoinPage).toEqual(titles);
  });
});
