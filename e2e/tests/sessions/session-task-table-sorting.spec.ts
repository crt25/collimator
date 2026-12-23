import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  createManyTasksSetup,
  createTableSetup,
  expectTitles,
  headerOf,
  nextButton,
  openTasks,
  previousButton,
  rows,
  sortIconOf,
  unique,
} from "./session-task-table-helpers";

test.describe("/class/{id}/session/{id}/task sorting and pages", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("sorts by name ascending on the first click, descending on the second and ascending again on the third, never back to the answer's order", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const prefix = unique("cycle");
    const titles = [`${prefix} c`, `${prefix} a`, `${prefix} b`];
    const setup = await createTableSetup(request, apiURL, titles);
    await openTasks(page, baseURL!, setup.classId, setup.sessionId);
    await expectTitles(page, titles);
    const name = headerOf(page, "Name");
    const unsortedIcon = await sortIconOf(name);

    await name.click();
    await expectTitles(page, [...titles].sort());
    const ascendingIcon = await sortIconOf(name);

    await name.click();
    await expectTitles(page, [...titles].sort().reverse());
    const descendingIcon = await sortIconOf(name);

    await name.click();
    await expectTitles(page, [...titles].sort());
    const againIcon = await sortIconOf(name);

    expect(unsortedIcon).not.toBeNull();
    expect(ascendingIcon).not.toBe(unsortedIcon);
    expect(descendingIcon).not.toBe(unsortedIcon);
    expect(descendingIcon).not.toBe(ascendingIcon);
    expect(againIcon).toBe(ascendingIcon);
  });

  test("sorts the names by the code of their characters: a capital letter before a small one, 10 before 2 (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const suffix = Date.now();
    const titles = [
      `task 2 ${suffix}`,
      `Task 10 ${suffix}`,
      `task 1 ${suffix}`,
      `task 10 ${suffix}`,
    ];
    const setup = await createTableSetup(request, apiURL, titles);
    await openTasks(page, baseURL!, setup.classId, setup.sessionId);

    await headerOf(page, "Name").click();

    await expectTitles(page, [
      `Task 10 ${suffix}`,
      `task 1 ${suffix}`,
      `task 10 ${suffix}`,
      `task 2 ${suffix}`,
    ]);
  });

  test("sorts by the name column only: the ID and Task Type headers do nothing and show no sort icon", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const prefix = unique("other headers");
    const titles = [`${prefix} c`, `${prefix} a`, `${prefix} b`];
    const setup = await createTableSetup(request, apiURL, titles);
    await openTasks(page, baseURL!, setup.classId, setup.sessionId);
    await expectTitles(page, titles);

    for (const name of ["ID", "Task Type"]) {
      const header = headerOf(page, name);
      expect(await sortIconOf(header)).toBeNull();

      await header.click();

      await expectTitles(page, titles);
      expect(await sortIconOf(header)).toBeNull();
    }
    expect(await sortIconOf(headerOf(page, "Name"))).not.toBeNull();
  });

  test("shows ten rows and a pager for a lesson of eleven tasks, and the last task on the next page", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const prefix = unique("pages");
    const setup = await createManyTasksSetup(request, apiURL, prefix, 11);
    await openTasks(page, baseURL!, setup.classId, setup.sessionId);

    await expect(rows(page)).toHaveCount(10);
    await expectTitles(page, setup.taskTitles.slice(0, 10));
    await expect(nextButton(page)).toBeVisible();
    await expect(previousButton(page)).toBeVisible();

    await nextButton(page).click();

    await expect(rows(page)).toHaveCount(1);
    await expectTitles(page, setup.taskTitles.slice(10));

    await previousButton(page).click();

    await expect(rows(page)).toHaveCount(10);
    await expectTitles(page, setup.taskTitles.slice(0, 10));
  });

  test("shows no pager for a lesson of ten tasks", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createManyTasksSetup(
      request,
      apiURL,
      unique("ten"),
      10,
    );

    await openTasks(page, baseURL!, setup.classId, setup.sessionId);

    await expect(rows(page)).toHaveCount(10);
    await expect(nextButton(page)).toHaveCount(0);
  });

  test("keeps the sort when the page changes: the second page of a descending sort holds the first task", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createManyTasksSetup(
      request,
      apiURL,
      unique("sorted pages"),
      11,
    );
    await openTasks(page, baseURL!, setup.classId, setup.sessionId);
    const name = headerOf(page, "Name");
    await name.click();
    await name.click();
    const descending = [...setup.taskTitles].reverse();
    await expectTitles(page, descending.slice(0, 10));

    await nextButton(page).click();

    await expectTitles(page, [setup.taskTitles[0]]);
  });
});
