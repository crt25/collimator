import { expect, test } from "../../helpers";
import { getLesson } from "./solve-submit-helpers";
import { chooseFrench, refocus } from "./solve-load-helpers";
import {
  closeVisitors,
  countProgressRequests,
  expectStatus,
  fakeTaskId,
  fakeTasks,
  ListedTask,
  openJoinPage,
  rowTitles,
  routeProgress,
  routeTasks,
} from "./student-task-list-helpers";

test.describe("task list: language and changes of the lesson", () => {
  test.afterEach(async () => {
    await closeVisitors();
  });

  test("translates the headers and statuses into French", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const ids = [0, 1, 2, 3].map(fakeTaskId);
    const page = await openJoinPage(browser, lesson, async (prepared) => {
      await routeTasks(prepared, lesson, fakeTasks(4));
      await routeProgress(prepared, lesson, [
        { id: ids[0], taskProgress: "unOpened" },
        { id: ids[1], taskProgress: "done" },
        { id: ids[2], taskProgress: "partiallyDone" },
        { id: ids[3], taskProgress: "opened" },
      ]);
    });
    await expectStatus(page, ids[3], "Opened");

    await chooseFrench(page);

    await expect(page.getByRole("columnheader")).toHaveText([
      "Activité",
      "Progrès",
    ]);
    await expectStatus(page, ids[0], "Pas commencé");
    await expectStatus(page, ids[1], "Complété");
    await expectStatus(page, ids[2], "Incomplet");
    await expectStatus(page, ids[3], "Ouvert");
  });

  test("relabels the loaded list on a change of language without asking for the progress again", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const [first] = lesson.taskIds;
    let requests: { count: number } | undefined;
    const page = await openJoinPage(browser, lesson, async (prepared) => {
      requests = countProgressRequests(prepared, lesson);
      await routeProgress(prepared, lesson, [
        { id: first, taskProgress: "done" },
      ]);
    });
    await expectStatus(page, first, "Complete");
    const before = requests!.count;

    await chooseFrench(page);

    await expectStatus(page, first, "Complété");
    expect(requests!.count).toBe(before);
  });

  test("follows the tasks of the lesson when it changes while the page is open", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const [first, second] = lesson.taskIds;
    const added = { id: fakeTaskId(0), title: "added task" };
    let tasks: ListedTask[] = [first, second];
    const page = await openJoinPage(browser, lesson, async (prepared) => {
      await routeTasks(prepared, lesson, () => tasks);
      await routeProgress(prepared, lesson, [
        { id: first, taskProgress: "done" },
      ]);
    });
    await expect(page.locator("tbody tr")).toHaveCount(2);
    const titles = await rowTitles(page);

    tasks = [first, second, added];
    await refocus(page, lesson);

    await expect(page.locator("tbody tr")).toHaveCount(3);
    expect(await rowTitles(page)).toEqual([...titles, "added task"]);
    await expectStatus(page, added.id, "Not Started");
    await expectStatus(page, first, "Complete");

    tasks = [second];
    await refocus(page, lesson);

    await expect(page.locator("tbody tr")).toHaveCount(1);
    expect(await rowTitles(page)).toEqual([titles[1]]);
    await expectStatus(page, second, "Not Started");
  });
});
