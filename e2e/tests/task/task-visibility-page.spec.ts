/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { Page } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { createStoredTask, unique } from "./task-form-fields-helpers";
import { chooseFrench } from "./solve-load-helpers";
import { confirmButton } from "./task-actions-helpers";
import {
  failRequests,
  routeEditor,
  tasksPath,
} from "./task-form-submit-helpers";
import {
  StubTask,
  badges,
  choose,
  filterLabels,
  item,
  items,
  loadErrorText,
  openMenu,
  openTaskBank,
  rowOf,
  rows,
  routeRealTasks,
  routeTaskList,
  stubTask,
  titles,
  trigger,
} from "./task-visibility-helpers";

/** Tasks named so that their title order is their list order. */
const numbered = (
  prefix: string,
  publicCount: number,
  privateCount: number,
) => {
  const tasks: StubTask[] = [];
  for (let i = 0; i < publicCount; i++) {
    tasks.push(
      stubTask(`${prefix} public ${String(i).padStart(2, "0")}`, true),
    );
  }
  for (let i = 0; i < privateCount; i++) {
    tasks.push(
      stubTask(`${prefix} private ${String(i).padStart(2, "0")}`, false),
    );
  }

  return tasks;
};

const titlesOf = (tasks: StubTask[]) => tasks.map((task) => task.title);
const nextPage = (page: Page) => page.getByRole("button", { name: "Next" });
const titleHeader = (page: Page) =>
  page.getByRole("columnheader", { name: "Title" });

test.describe("the visibility filter and the public badge on the task bank page", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("marks a stored public task with a badge in its title cell and a private one without", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const publicId = await createStoredTask(request, apiURL, {
      title: unique("stored public"),
      description: "A stored description.",
      isPublic: true,
    });
    const privateId = await createStoredTask(request, apiURL, {
      title: unique("stored private"),
      description: "A stored description.",
      isPublic: false,
    });
    await routeRealTasks(page, [publicId, privateId]);

    await openTaskBank(page, baseURL!);

    await expect(titles(page)).toHaveCount(2);
    const publicCell = rowOf(page, { id: publicId })
      .locator("td")
      .filter({ has: page.getByTestId(`task-${publicId}-title`) });
    await expect(publicCell.getByText("Public", { exact: true })).toBeVisible();
    await expect(page.getByTestId(`task-${publicId}-title`)).toBeVisible();
    await expect(rowOf(page, { id: privateId })).not.toContainText("Public");

    await choose(page, "public");
    await expect(titles(page)).toHaveText([
      await page.getByTestId(`task-${publicId}-title`).innerText(),
    ]);
    await expect(page.getByTestId(`task-${privateId}-title`)).toHaveCount(0);
  });

  test("keeps the choice and filters the new list when a task is deleted", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const ids = [
      await createStoredTask(request, apiURL, {
        title: unique("delete private one"),
        description: "A stored description.",
      }),
      await createStoredTask(request, apiURL, {
        title: unique("delete private two"),
        description: "A stored description.",
      }),
      await createStoredTask(request, apiURL, {
        title: unique("delete public"),
        description: "A stored description.",
        isPublic: true,
      }),
    ];
    await routeRealTasks(page, ids);
    await openTaskBank(page, baseURL!);
    await choose(page, "private");
    await expect(titles(page)).toHaveCount(2);

    await page.getByTestId(`task-${ids[0]}-delete-button`).click();
    await confirmButton(page).click();

    await expect(page.getByTestId(`task-${ids[0]}-title`)).toHaveCount(0);
    await expect(page.getByTestId(`task-${ids[1]}-title`)).toBeVisible();
    await expect(page.getByTestId(`task-${ids[2]}-title`)).toHaveCount(0);
    await expect(trigger(page)).toHaveText(filterLabels.private);
  });

  test("returns to all tasks on a reload and keeps the choice out of the address", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const publicId = await createStoredTask(request, apiURL, {
      title: unique("reload public"),
      description: "A stored description.",
      isPublic: true,
    });
    const privateId = await createStoredTask(request, apiURL, {
      title: unique("reload private"),
      description: "A stored description.",
    });
    await routeRealTasks(page, [publicId, privateId]);
    await openTaskBank(page, baseURL!);
    await choose(page, "public");
    await expect(page.getByTestId(`task-${privateId}-title`)).toHaveCount(0);
    expect(page.url()).toBe(`${baseURL}/task`);

    await page.reload();

    await expect(trigger(page)).toHaveText(filterLabels.all);
    await expect(page.getByTestId(`task-${privateId}-title`)).toBeVisible();
    await expect(page.getByTestId(`task-${publicId}-title`)).toBeVisible();
    expect(page.url()).toBe(`${baseURL}/task`);
  });

  test("keeps the choice when a task is opened and the browser goes back", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await routeEditor(page);
    const publicId = await createStoredTask(request, apiURL, {
      title: unique("leave public"),
      description: "A stored description.",
      isPublic: true,
    });
    const privateId = await createStoredTask(request, apiURL, {
      title: unique("leave private"),
      description: "A stored description.",
    });
    await routeRealTasks(page, [publicId, privateId]);
    await openTaskBank(page, baseURL!);
    await choose(page, "private");
    await expect(page.getByTestId(`task-${publicId}-title`)).toHaveCount(0);

    await page.getByTestId(`task-${privateId}-details-button`).click();
    await page.waitForURL(`${baseURL}/task/${privateId}/detail`);
    await page.goBack();
    await page.waitForURL(`${baseURL}/task`);

    // The page comes back as it was left, not reset to all tasks.
    await expect(trigger(page)).toHaveText(filterLabels.private);
    await expect(page.getByTestId(`task-${privateId}-title`)).toBeVisible();
    await expect(page.getByTestId(`task-${publicId}-title`)).toHaveCount(0);
  });

  test("shows the first page of the filtered rows when the filter changes on page two", async ({
    page,
    baseURL,
  }) => {
    const tasks = numbered(unique("pager"), 12, 3);
    await routeTaskList(page, tasks);
    await openTaskBank(page, baseURL!);
    await nextPage(page).click();
    await expect(titles(page)).toHaveText(titlesOf(tasks.slice(10, 15)));

    await choose(page, "private");

    await expect(titles(page)).toHaveText(titlesOf(tasks.slice(12)));
    await expect(nextPage(page)).toHaveCount(0);
  });

  test("pages the filtered rows only", async ({ page, baseURL }) => {
    const tasks = numbered(unique("pager full"), 12, 12);
    await routeTaskList(page, tasks);
    await openTaskBank(page, baseURL!);
    await nextPage(page).click();
    await expect(titles(page)).toHaveText(titlesOf(tasks.slice(10, 20)));

    await choose(page, "private");

    await expect(titles(page)).toHaveText(titlesOf(tasks.slice(12, 22)));
    await expect(nextPage(page)).toBeVisible();
    await nextPage(page).click();
    await expect(titles(page)).toHaveText(titlesOf(tasks.slice(22)));
  });

  test("filters before the sort and the pager count", async ({
    page,
    baseURL,
  }) => {
    const prefix = unique("sorted");
    const tasks: StubTask[] = [];
    for (let i = 0; i < 12; i++) {
      tasks.push(
        stubTask(`${prefix} ${String(i).padStart(2, "0")}`, i % 2 === 0),
      );
    }
    const publicTitles = titlesOf(tasks.filter((task) => task.isPublic));
    await routeTaskList(page, tasks);
    await openTaskBank(page, baseURL!);
    await expect(nextPage(page)).toBeVisible();
    await titleHeader(page).click();
    await titleHeader(page).click();
    await expect(titles(page).first()).toHaveText(`${prefix} 11`);

    await choose(page, "public");

    await expect(titles(page)).toHaveText([...publicTitles].reverse());
    await expect(nextPage(page)).toHaveCount(0);
  });

  test("keeps the sort direction when the filter changes", async ({
    page,
    baseURL,
  }) => {
    const prefix = unique("sort kept");
    const tasks: StubTask[] = [];
    for (let i = 0; i < 6; i++) {
      tasks.push(
        stubTask(`${prefix} ${String(i).padStart(2, "0")}`, i % 2 === 0),
      );
    }
    const all = titlesOf(tasks);
    const publicTitles = titlesOf(tasks.filter((task) => task.isPublic));
    await routeTaskList(page, tasks);
    await openTaskBank(page, baseURL!);
    await titleHeader(page).click();
    await titleHeader(page).click();
    await expect(titles(page)).toHaveText([...all].reverse());

    await choose(page, "public");
    await expect(titles(page)).toHaveText([...publicTitles].reverse());

    await choose(page, "all");
    await expect(titles(page)).toHaveText([...all].reverse());
  });

  test("shows the filter while the list loads and applies a choice made then", async ({
    page,
    baseURL,
  }) => {
    const tasks = numbered(unique("loading"), 2, 2);
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    await routeTaskList(page, tasks, gate);
    await page.goto(`${baseURL}/task`);
    await expect(trigger(page)).toHaveText(filterLabels.all);
    await expect(rows(page)).toHaveCount(0);

    await choose(page, "public");
    await expect(trigger(page)).toHaveText(filterLabels.public);
    await expect(rows(page)).toHaveCount(0);

    release();

    await expect(titles(page)).toHaveText(titlesOf(tasks.slice(0, 2)));
    await expect(trigger(page)).toHaveText(filterLabels.public);
  });

  test("shows the filter and the error when the list cannot be loaded", async ({
    page,
    baseURL,
  }) => {
    await failRequests(page, "GET", tasksPath, { status: 500 });
    await page.goto(`${baseURL}/task`);
    await expect(page.getByText(loadErrorText)).toBeVisible();
    await expect(trigger(page)).toHaveText(filterLabels.all);

    await choose(page, "private");

    await expect(trigger(page)).toHaveText(filterLabels.private);
    await expect(page.getByText(loadErrorText)).toBeVisible();
    await expect(rows(page)).toHaveCount(0);
    await expect(page.getByTestId("empty-state-content")).toHaveCount(0);
  });

  test("shows the trigger, the choices and the badge in French", async ({
    page,
    baseURL,
  }) => {
    const tasks = numbered(unique("french"), 1, 1);
    await routeTaskList(page, tasks);
    await openTaskBank(page, baseURL!);
    await chooseFrench(page);

    await expect(trigger(page)).toHaveText("Toutes les activités");
    await expect(
      rowOf(page, tasks[0]).getByText("Publique", { exact: true }),
    ).toBeVisible();
    await expect(
      rowOf(page, tasks[1]).getByText("Publique", { exact: true }),
    ).toHaveCount(0);

    await openMenu(page);
    await expect(items(page)).toHaveText([
      "Toutes les activités",
      "Publique uniquement",
      "Privée uniquement",
    ]);
    await item(page, "private").click();

    await expect(trigger(page)).toHaveText("Privée uniquement");
    await expect(titles(page)).toHaveText([tasks[1].title]);
    await expect(badges(page)).toHaveCount(0);
  });
});
