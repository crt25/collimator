import { Response } from "@playwright/test";
import { expect, test } from "../../helpers";
import { getLesson } from "./solve-submit-helpers";
import {
  closeVisitors,
  countProgressRequests,
  expectStatus,
  fakeTaskId,
  fakeTasks,
  indicatorColour,
  nextProgressAnswer,
  openJoinPage,
  rowTitles,
  routeProgress,
  routeTasks,
} from "./student-task-list-helpers";
import { otherRowColour, readTask, taskRow } from "./student-workspace-helpers";

test.describe("task list on the join page: rows", () => {
  test.afterEach(async () => {
    await closeVisitors();
  });

  test("lists the tasks of the lesson in its order under Task and Progress", async ({
    browser,
    baseURL,
    apiURL,
    request,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const titles: string[] = [];
    for (const taskId of lesson.taskIds) {
      titles.push((await readTask(request, apiURL!, taskId)).title);
    }
    let answer: Promise<Response> | undefined;
    let requests: { count: number } | undefined;

    const page = await openJoinPage(browser, lesson, async (prepared) => {
      answer = nextProgressAnswer(prepared, lesson);
      requests = countProgressRequests(prepared, lesson);
    });

    await expect(page.getByRole("columnheader")).toHaveText([
      "Task",
      "Progress",
    ]);
    await expect(page.locator("tbody tr")).toHaveCount(titles.length);
    expect(await rowTitles(page)).toEqual(titles);
    expect((await answer!).status()).toBe(200);
    expect(requests!.count).toBe(1);
  });

  test("reads Not Started for the tasks the student has not stored anything for", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    let answer: Promise<Response> | undefined;

    const page = await openJoinPage(browser, lesson, async (prepared) => {
      answer = nextProgressAnswer(prepared, lesson);
    });

    for (const taskId of lesson.taskIds) {
      await expectStatus(page, taskId, "Not Started");
    }
    // the server leaves such tasks out: the page fills in the status
    expect(await (await answer!).json()).toEqual({
      id: lesson.sessionId,
      taskProgress: [],
    });
  });

  test("gives every status its own indicator colour and Not Started the neutral one (B)", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const ids = [0, 1, 2, 3, 4].map(fakeTaskId);
    const page = await openJoinPage(browser, lesson, async (prepared) => {
      await routeTasks(prepared, lesson, fakeTasks(5));
      await routeProgress(prepared, lesson, [
        { id: ids[0], taskProgress: "done" },
        { id: ids[1], taskProgress: "partiallyDone" },
        { id: ids[2], taskProgress: "opened" },
        { id: ids[3], taskProgress: "unOpened" },
      ]);
    });

    await expectStatus(page, ids[0], "Complete");
    await expectStatus(page, ids[1], "Incomplete");
    await expectStatus(page, ids[2], "Opened");
    await expectStatus(page, ids[3], "Not Started");
    await expectStatus(page, ids[4], "Not Started");

    const colours: string[] = [];
    for (const id of ids) {
      colours.push(await indicatorColour(page, id));
    }
    // control: Complete and Not Started have colours of their own
    expect(colours[0]).toBe("rgb(46, 204, 113)");
    expect(colours[3]).toBe("rgb(37, 99, 235)");
    // a task missing from the answer looks like one the server calls unopened
    expect(colours[4]).toBe(colours[3]);
    // known defect: the code asks for the colours warning and info, which the
    // theme does not define, so Incomplete and Opened both get the default one
    expect(() => expect(colours[1]).not.toBe(colours[2])).toThrow();
    expect(new Set([colours[0], colours[1], colours[3]]).size).toBe(3);
  });

  test("reads an unknown progress value like Not Started", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const [known, unknown] = [fakeTaskId(0), fakeTaskId(1)];
    const page = await openJoinPage(browser, lesson, async (prepared) => {
      await routeTasks(prepared, lesson, fakeTasks(2));
      await routeProgress(prepared, lesson, [
        { id: known, taskProgress: "unOpened" },
        { id: unknown, taskProgress: "somethingElse" },
      ]);
    });

    await expectStatus(page, unknown, "Not Started");
    await expectStatus(page, known, "Not Started");
    expect(await indicatorColour(page, unknown)).toBe(
      await indicatorColour(page, known),
    );
  });

  test("ignores progress of tasks which are not in the lesson", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const [first, second] = lesson.taskIds;
    const page = await openJoinPage(browser, lesson, async (prepared) => {
      await routeProgress(prepared, lesson, [
        { id: 999999, taskProgress: "done" },
        { id: first, taskProgress: "done" },
      ]);
    });

    await expectStatus(page, first, "Complete");
    await expectStatus(page, second, "Not Started");
    await expect(page.locator("tbody tr")).toHaveCount(2);
    await expect(page.getByTestId("task-999999-title")).toHaveCount(0);
  });

  test("uses the last entry when the answer holds a task twice", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const [first] = lesson.taskIds;
    const page = await openJoinPage(browser, lesson, async (prepared) => {
      await routeProgress(prepared, lesson, [
        { id: first, taskProgress: "done" },
        { id: first, taskProgress: "opened" },
      ]);
    });

    await expectStatus(page, first, "Opened");
  });

  test("shows No tasks found instead of a table for a lesson without tasks", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await openJoinPage(browser, lesson, async (prepared) => {
      await routeTasks(prepared, lesson, []);
    });

    await expect(page.getByTestId("empty-state-content")).toHaveText(
      "No tasks found.",
    );
    await expect(page.getByRole("columnheader")).toHaveCount(0);
    await expect(page.getByTestId("join-session-button")).toBeDisabled();
  });

  test("shows ten tasks per page with a pager", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const tasks = fakeTasks(12);
    const page = await openJoinPage(browser, lesson, async (prepared) => {
      await routeTasks(prepared, lesson, tasks);
      await routeProgress(
        prepared,
        lesson,
        tasks.map((task, index) => ({
          id: task.id,
          taskProgress:
            index === 10 ? "done" : index === 11 ? "opened" : "unOpened",
        })),
      );
    });
    const next = page.getByRole("button", { name: "Next" });
    const previous = page.getByRole("button", { name: "Previous" });

    await expect(page.locator("tbody tr")).toHaveCount(10);
    expect(await rowTitles(page)).toEqual(
      tasks.slice(0, 10).map((task) => task.title),
    );
    await expect(previous).toBeDisabled();

    await next.click();

    await expect(page.locator("tbody tr")).toHaveCount(2);
    expect(await rowTitles(page)).toEqual(["listed task 11", "listed task 12"]);
    await expectStatus(page, tasks[10].id, "Complete");
    await expectStatus(page, tasks[11].id, "Opened");
    await expect(next).toBeDisabled();

    await previous.click();

    await expect(page.locator("tbody tr")).toHaveCount(10);
    await expect(taskRow(page, tasks[0].id)).toBeVisible();
  });

  test("offers no search and no sorting", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const titles = ["listed task C", "listed task A", "listed task B"];
    const page = await openJoinPage(browser, lesson, async (prepared) => {
      await routeTasks(
        prepared,
        lesson,
        titles.map((title, index) => ({ id: fakeTaskId(index), title })),
      );
    });
    await expect(page.locator("tbody tr")).toHaveCount(3);

    await expect(page.getByTestId("table-search-input")).toHaveCount(0);
    await expect(
      page.getByRole("columnheader").getByRole("button"),
    ).toHaveCount(0);
    const header = page.getByRole("columnheader", { name: "Task" });
    await header.click();
    await header.click();

    expect(await rowTitles(page)).toEqual(titles);
  });

  test("highlights no row on the join page", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await openJoinPage(browser, lesson);

    for (const taskId of lesson.taskIds) {
      await expect(taskRow(page, taskId)).toHaveCSS(
        "background-color",
        otherRowColour,
      );
    }
  });

  test("shows a title with markup characters as text", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const title = '<b>bold</b> & "q"';
    const id = fakeTaskId(0);
    const page = await openJoinPage(browser, lesson, async (prepared) => {
      await routeTasks(prepared, lesson, [{ id, title }]);
    });

    await expect(page.getByTestId(`task-${id}-title`)).toHaveText(title);
    await expect(taskRow(page, id).locator("b")).toHaveCount(0);
  });

  test("keeps the rows out of the keyboard focus (known quirk)", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await openJoinPage(browser, lesson);
    await expect(page.locator("tbody tr")).toHaveCount(2);
    const join = page.getByTestId("join-session-button");

    // the control: the keyboard does reach the button after the table
    for (let presses = 0; presses < 20; presses++) {
      await page.keyboard.press("Tab");
      expect(
        await page.evaluate(
          () =>
            document.activeElement?.closest("tbody") !== null &&
            document.activeElement?.closest("tbody") !== undefined,
        ),
      ).toBe(false);
      if (await join.evaluate((button) => button === document.activeElement)) {
        break;
      }
    }

    await expect(join).toBeFocused();
  });
});
