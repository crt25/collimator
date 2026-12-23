import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  createStoredTask,
  createButton,
  emptyListText,
  expectNotShown,
  failRequests,
  filterTrigger,
  loadErrorText,
  openTaskBank,
  rowOf,
  rows,
  routeRealTasks,
  routeTaskList,
  stubTask,
  titles,
  unique,
} from "./task-list-helpers";

test.describe("the task bank page: what a visit shows", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("shows the title, the heading, the description, the column headers and the create button", async ({
    page,
    baseURL,
  }) => {
    await routeTaskList(page, [stubTask(unique("page frame"), false)]);

    await openTaskBank(page, baseURL!);

    await expect(page).toHaveTitle(/Tasks/);
    await expect(page.getByText("Task Bank", { exact: true })).toBeVisible();
    await expect(
      page
        .getByRole("navigation", { name: "breadcrumb" })
        .getByRole("link", { name: "Tasks" }),
    ).toHaveAttribute("href", "/task");
    await expect(
      page.getByText(
        "This page displays all the existing ClassMosaic tasks that you can include in your lessons.",
      ),
    ).toBeVisible();
    await expect(page.getByRole("columnheader")).toHaveText([
      "ID",
      "Title",
      "Task Type",
      "Quick Actions",
      "",
    ]);
    await expect(createButton(page)).toHaveText("Create Task");
  });

  test("shows the id, the title and the type of a stored task in its row", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const title = unique("row content");
    const taskId = await createStoredTask(request, apiURL, {
      title,
      description: "A stored description.",
    });
    await routeRealTasks(page, [taskId]);

    await openTaskBank(page, baseURL!);

    await expect(rows(page)).toHaveCount(1);
    await expect(page.getByTestId(`task-${taskId}-id`)).toHaveText(
      String(taskId),
    );
    await expect(page.getByTestId(`task-${taskId}-title`)).toHaveText(title);
    await expect(page.getByTestId(`task-${taskId}-taskType`)).toHaveText(
      "Scratch",
    );
  });

  test("shows each type with a capital first letter, whatever case the list sends", async ({
    page,
    baseURL,
  }) => {
    const scratch = stubTask(unique("type scratch"), false, {
      type: "SCRATCH",
    });
    const jupyter = stubTask(unique("type jupyter"), false, {
      type: "JUPYTER",
    });
    const lower = stubTask(unique("type lower"), false, {
      type: "jupyter" as "JUPYTER",
    });
    await routeTaskList(page, [scratch, jupyter, lower]);

    await openTaskBank(page, baseURL!);

    await expect(page.getByTestId(`task-${scratch.id}-taskType`)).toHaveText(
      "Scratch",
    );
    await expect(page.getByTestId(`task-${jupyter.id}-taskType`)).toHaveText(
      "Jupyter",
    );
    await expect(page.getByTestId(`task-${lower.id}-taskType`)).toHaveText(
      "Jupyter",
    );
  });

  test("lists the tasks in the order of the answer, private ones before public ones, with no sort applied", async ({
    page,
    baseURL,
  }) => {
    const publicOne = stubTask("A order public", true);
    const privateTwo = stubTask("B order private", false);
    const privateThree = stubTask("C order private", false);
    await routeTaskList(page, [privateTwo, privateThree, publicOne]);

    await openTaskBank(page, baseURL!);

    await expect(titles(page)).toHaveText([
      privateTwo.title,
      privateThree.title,
      publicOne.title,
    ]);
    await expect(
      page.getByRole("columnheader", { name: "Title" }).locator("svg"),
    ).toHaveCount(1);
  });

  test("lists the private tasks of every creator without looking at who made them", async ({
    page,
    baseURL,
  }) => {
    const own = stubTask(unique("creator own"), false, { creatorId: 1 });
    const foreign = stubTask(unique("creator foreign"), false, {
      creatorId: 987654,
    });
    await routeTaskList(page, [own, foreign]);

    await openTaskBank(page, baseURL!);

    await expect(titles(page)).toHaveText([own.title, foreign.title]);
    await expect(
      rowOf(page, foreign).getByTestId(/-delete-button$/),
    ).toBeVisible();
  });

  test("shows the empty state in place of the table when there is no task, and keeps the filter and the create button", async ({
    page,
    baseURL,
  }) => {
    await routeTaskList(page, []);

    await openTaskBank(page, baseURL!);

    await expect(page.getByTestId("empty-state-content")).toHaveText(
      emptyListText,
    );
    await expect(page.locator("table")).toHaveCount(0);
    await expect(filterTrigger(page)).toBeVisible();
    await expect(createButton(page)).toBeVisible();
  });

  test("shows a spinner and no row while the list loads, then the rows", async ({
    page,
    baseURL,
  }) => {
    const task = stubTask(unique("loading"), false);
    let release = (): void => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    await routeTaskList(page, [task], gate);

    await page.goto(`${baseURL}/task`);

    await expect(page.getByRole("progressbar")).toBeVisible();
    await expect(rows(page)).toHaveCount(0);
    await expect(page.locator("table")).toHaveCount(0);
    await expect(filterTrigger(page)).toBeVisible();

    release();

    await expect(page.getByTestId(`task-${task.id}-title`)).toBeVisible();
    await expect(page.getByRole("progressbar")).toHaveCount(0);
  });

  test("shows the error message and neither table nor empty state when the list cannot be loaded, and keeps the filter and the create button", async ({
    page,
    baseURL,
  }) => {
    await failRequests(page, "GET", "/api/v0/tasks", {
      status: 500,
      body: { message: "refused by the test" },
    });

    await page.goto(`${baseURL}/task`);

    await expect(page.getByText(loadErrorText)).toBeVisible();
    await expect(page.locator("table")).toHaveCount(0);
    await expectNotShown(page.getByTestId("empty-state-content"));
    await expect(filterTrigger(page)).toBeVisible();
    await expect(createButton(page)).toBeVisible();
  });
});
