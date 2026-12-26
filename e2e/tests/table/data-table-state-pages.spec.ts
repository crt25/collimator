import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { JoinAnonymousSessionPageModel } from "../sessions/join-anonymous-session-page-model";
import { createListSetup, unique } from "../sessions/session-list-helpers";
import { getLesson } from "../task/solve-submit-helpers";
import {
  expectTitles as expectBankTitles,
  openTaskBank,
  routeTaskList,
  stubTask,
} from "../task/task-list-helpers";
import { fakeStudent, stubStudents } from "../classes/class-students-helpers";
import { searchBox, sortIconOf } from "./data-table-state-helpers";

test.describe("the table state on the pages which use the table besides /class", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("offers no search box on the task bank although the table has a filter on the title (known quirk?)", async ({
    page,
    baseURL,
  }) => {
    const tasks = [stubTask("Needle task", false), stubTask("Other", false)];
    await routeTaskList(page, tasks);
    await openTaskBank(page, baseURL!);

    await expectBankTitles(page, ["Needle task", "Other"]);
    await expect(searchBox(page)).toHaveCount(0);
    await expect(page.getByPlaceholder("Search")).toHaveCount(0);
  });

  test("shows no sort icon on the progress list of a lesson and keeps its order when a header is clicked", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createListSetup(request, apiURL, [
      { title: unique("progress lesson") },
    ]);
    await stubStudents(page, setup.classId, [
      fakeStudent(null, undefined, 7003),
      fakeStudent(null, undefined, 7001),
    ]);
    await page.goto(
      `${baseURL}/class/${setup.classId}/session/${setup.lessons[0].sessionId}/progress`,
    );
    await expect(page.locator("tbody tr")).toHaveCount(2);
    const name = page.getByRole("columnheader", { name: "Name", exact: true });
    const before = await page.locator("tbody tr").allTextContents();

    await name.click();
    await name.click();

    expect(await sortIconOf(name)).toBeNull();
    await expect(page.locator("thead svg")).toHaveCount(0);
    await expect(page.locator("tbody tr")).toHaveCount(2);
    expect(await page.locator("tbody tr").allTextContents()).toEqual(before);
  });

  test("shows no sort icon on the task list a student sees and keeps its order when a header is clicked", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const context = await browser.newContext();
    try {
      const student = await context.newPage();
      await student.goto(lesson.link);
      await JoinAnonymousSessionPageModel.create(student);
      const titles = student.locator(
        "[data-testid^='task-'][data-testid$='-title']",
      );
      await expect(titles).toHaveCount(2);
      const before = await titles.allTextContents();
      const task = student.getByRole("columnheader", {
        name: "Task",
        exact: true,
      });

      await task.click();
      await task.click();
      await student
        .getByRole("columnheader", { name: "Progress", exact: true })
        .click();

      await expect(student.getByRole("columnheader")).toHaveText([
        "Task",
        "Progress",
      ]);
      await expect(student.locator("thead svg")).toHaveCount(0);
      expect(await titles.allTextContents()).toEqual(before);
    } finally {
      await context.close();
    }
  });
});
