/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  StubTask,
  expectTitles,
  headerOf,
  nextButton,
  openTaskBank,
  previousButton,
  rows,
  routeTaskList,
  sortIconOf,
  sortedStubs,
  stubTask,
  titleHeader,
  unique,
} from "./task-list-helpers";

const titlesOf = (tasks: StubTask[]) => tasks.map((task) => task.title);

test.describe("the task bank table: sorting, paging and the filter", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("sorts by title ascending on the first click, descending on the second and ascending again on the third, never back to the answer's order", async ({
    page,
    baseURL,
  }) => {
    const prefix = unique("sort cycle");
    const tasks = [
      stubTask(`${prefix} c`, false),
      stubTask(`${prefix} a`, true),
      stubTask(`${prefix} e`, false),
      stubTask(`${prefix} b`, true),
      stubTask(`${prefix} d`, false),
    ];
    await routeTaskList(page, tasks);
    await openTaskBank(page, baseURL!);
    await expectTitles(page, titlesOf(tasks));
    const unsortedIcon = await sortIconOf(titleHeader(page));

    await titleHeader(page).click();
    await expectTitles(page, [...titlesOf(tasks)].sort());
    const ascendingIcon = await sortIconOf(titleHeader(page));

    await titleHeader(page).click();
    await expectTitles(page, [...titlesOf(tasks)].sort().reverse());
    const descendingIcon = await sortIconOf(titleHeader(page));

    await titleHeader(page).click();
    await expectTitles(page, [...titlesOf(tasks)].sort());
    const againIcon = await sortIconOf(titleHeader(page));

    expect(unsortedIcon).not.toBeNull();
    expect(ascendingIcon).not.toBe(unsortedIcon);
    expect(descendingIcon).not.toBe(unsortedIcon);
    expect(descendingIcon).not.toBe(ascendingIcon);
    expect(againIcon).toBe(ascendingIcon);
  });

  test("sorts a short list by the code of the characters: capital letters before small ones, 10 before 2 (known quirk?)", async ({
    page,
    baseURL,
  }) => {
    const tasks = [
      stubTask("b short", false),
      stubTask("C short", false),
      stubTask("A short", false),
      stubTask("task 10", false),
      stubTask("task 2", false),
    ];
    await routeTaskList(page, tasks);
    await openTaskBank(page, baseURL!);

    await titleHeader(page).click();

    await expectTitles(page, [
      "A short",
      "C short",
      "b short",
      "task 10",
      "task 2",
    ]);
  });

  test("sorts a list of more than ten rows without regard to case when no later row holds a digit (known quirk?)", async ({
    page,
    baseURL,
  }) => {
    const wanted = ["A long", "b long", "C long", "d long"];
    const fillers = "abcdefgh".split("").map((c) => `zz filler ${c}`);
    const tasks = [
      stubTask("b long", false),
      stubTask("C long", false),
      stubTask("A long", false),
      stubTask("d long", false),
      ...fillers.map((title) => stubTask(title, false)),
    ];
    await routeTaskList(page, tasks);
    await openTaskBank(page, baseURL!);

    await titleHeader(page).click();

    await expectTitles(page, [...wanted, ...fillers.slice(0, 6)]);
  });

  test("sorts numbers inside titles by their value when a row after the tenth holds a digit (known quirk?)", async ({
    page,
    baseURL,
  }) => {
    const fillers = "abcdefg".split("").map((c) => `zz filler ${c}`);
    const tasks = [
      stubTask("task 10", false),
      stubTask("task 2", false),
      stubTask("task 1", false),
      ...fillers.map((title) => stubTask(title, false)),
      stubTask("zz filler 8", false),
      stubTask("zz filler 9", false),
    ];
    await routeTaskList(page, tasks);
    await openTaskBank(page, baseURL!);

    await titleHeader(page).click();

    await expectTitles(page, [
      "task 1",
      "task 2",
      "task 10",
      "zz filler 8",
      "zz filler 9",
      ...fillers.slice(0, 5),
    ]);
  });

  test("sorts by the title column only: the other headers do nothing and show no sort icon", async ({
    page,
    baseURL,
  }) => {
    const prefix = unique("sort only title");
    const tasks = [
      stubTask(`${prefix} c`, false),
      stubTask(`${prefix} a`, false, { type: "JUPYTER" }),
      stubTask(`${prefix} b`, true),
    ];
    await routeTaskList(page, tasks);
    await openTaskBank(page, baseURL!);

    for (const name of ["ID", "Task Type", "Quick Actions"]) {
      await headerOf(page, name).click();
      await expectTitles(page, titlesOf(tasks));
      await expect(headerOf(page, name).locator("svg")).toHaveCount(0);
    }
    await page.getByRole("columnheader").last().click();
    await expectTitles(page, titlesOf(tasks));
    await expect(titleHeader(page).locator("svg")).toHaveCount(1);
  });

  test("shows ten rows on the first page, and the rest on the second page behind a pager", async ({
    page,
    baseURL,
  }) => {
    const tasks = sortedStubs(unique("pages"), 12);
    await routeTaskList(page, tasks);
    await openTaskBank(page, baseURL!);

    await expectTitles(page, titlesOf(tasks.slice(0, 10)));
    await expect(nextButton(page)).toBeEnabled();
    await expect(previousButton(page)).toBeDisabled();

    await nextButton(page).click();

    await expectTitles(page, titlesOf(tasks.slice(10)));
    await expect(nextButton(page)).toBeDisabled();
    await expect(previousButton(page)).toBeEnabled();

    await previousButton(page).click();

    await expectTitles(page, titlesOf(tasks.slice(0, 10)));
  });

  test("shows no pager for exactly ten tasks and one for eleven", async ({
    page,
    baseURL,
  }) => {
    const tasks = sortedStubs(unique("pager edge"), 10);
    const list = await routeTaskList(page, tasks);
    await openTaskBank(page, baseURL!);
    await expect(rows(page)).toHaveCount(10);
    await expect(nextButton(page)).toHaveCount(0);

    list.tasks = [...tasks, stubTask(unique("pager edge extra"), false)];
    await page.reload();

    await expect(rows(page)).toHaveCount(10);
    await expect(nextButton(page)).toBeVisible();
  });

  test("applies the sort to all pages, not to the rows of the page which is shown", async ({
    page,
    baseURL,
  }) => {
    const tasks = sortedStubs(unique("sort pages"), 12);
    await routeTaskList(page, tasks);
    await openTaskBank(page, baseURL!);

    await titleHeader(page).click();
    await titleHeader(page).click();

    const descending = titlesOf(tasks).reverse();
    await expectTitles(page, descending.slice(0, 10));
    await nextButton(page).click();
    await expectTitles(page, descending.slice(10));
  });
});
