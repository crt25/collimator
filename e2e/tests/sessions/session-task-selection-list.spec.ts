import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { createStoredTask } from "../task/task-form-fields-helpers";
import { SessionFormFieldsPageModel } from "./session-form-fields-page-model";
import {
  addTask,
  createStoredTasks,
  offeredTaskIds,
  openCreateForm,
  placeholderText,
  clickRemove,
  Setup,
  setupClassAndTasks,
  unique,
} from "./session-task-selection-helpers";

test.describe("/class/{id}/session/create task list", () => {
  let form: SessionFormFieldsPageModel;
  let setup: Setup;
  let [a, b, c]: number[] = [];

  test.beforeEach(async ({ context, request, apiURL, page, baseURL }) => {
    await useAdminUser(context);
    setup = await setupClassAndTasks(request, apiURL, "list", 3);
    [a, b, c] = setup.taskIds;
    form = await openCreateForm(page, baseURL!, setup.classId);
  });

  test("starts with an empty list and offers the public and the private tasks of the admin", async ({
    page,
    request,
    apiURL,
    baseURL,
  }) => {
    const publicTask = await createStoredTask(request, apiURL, {
      title: unique("list public task"),
      description: "A public task.",
      isPublic: true,
    });
    // the tasks are read when the form opens
    form = await openCreateForm(page, baseURL!, setup.classId);

    await expect(form.selectedItems).toHaveCount(0);
    await expect(form.inputs.selectedTasks).toBeAttached();
    await expect(form.addTaskText).toHaveText(placeholderText);
    await form.inputs.addTaskSelect.click();
    await expect(page.getByTestId("select-option--1")).toBeVisible();
    await expect(page.getByTestId("select-option--1")).toHaveText(
      placeholderText,
    );
    await expect(form.options.first()).toBeVisible();
    const offered = await form.getAvailableTaskIds();
    expect(offered).toEqual(expect.arrayContaining([a, b, c, publicTask]));
    await expect(form.submitButton).toBeDisabled();
  });

  test("adds a chosen task at the end of the list and takes it out of the options", async () => {
    await form.setTask(a.toString());

    await expect.poll(() => form.getSelectedTaskIds()).toEqual([a]);
    await expect(form.selectedItem(a)).toContainText(setup.taskTitles[0]);
    await expect(form.addTaskText).toHaveText(placeholderText);
    await expect
      .poll(async () => (await offeredTaskIds(form)).includes(a))
      .toBe(false);
    expect(await offeredTaskIds(form)).toEqual(expect.arrayContaining([b, c]));
  });

  test("lists the tasks in the order in which they were chosen", async () => {
    await form.setTask(b.toString());
    await form.setTask(a.toString());
    await form.setTask(c.toString());

    await expect(form.selectedItems).toHaveCount(3);
    await expect.poll(() => form.getSelectedTaskIds()).toEqual([b, a, c]);
  });

  test("puts a removed task back into the options and keeps the order of the others", async ({
    page,
  }) => {
    await form.setTask(a.toString());
    await form.setTask(b.toString());
    await form.setTask(c.toString());
    await expect(form.selectedItems).toHaveCount(3);
    await expect
      .poll(async () => (await offeredTaskIds(form)).includes(b))
      .toBe(false);

    await clickRemove(page, form, b);

    await expect(form.selectedItems).toHaveCount(2);
    await expect.poll(() => form.getSelectedTaskIds()).toEqual([a, c]);
    await expect
      .poll(async () => (await offeredTaskIds(form)).includes(b))
      .toBe(true);
  });

  test("adds a task chosen again after its removal at the end of the list", async ({
    page,
  }) => {
    await form.setTask(a.toString());
    await form.setTask(b.toString());
    await clickRemove(page, form, a);
    await expect.poll(() => form.getSelectedTaskIds()).toEqual([b]);

    await form.setTask(a.toString());

    await expect.poll(() => form.getSelectedTaskIds()).toEqual([b, a]);
  });

  test("hides the select when every task is chosen and shows it again after a removal", async ({
    page,
    baseURL,
  }) => {
    // a class and tasks of its own cannot shrink the task list of the admin,
    // so the list is cut to two tasks in the answer of the backend
    await page.route(
      (url) => url.pathname === "/api/v0/tasks",
      async (route) => {
        if (route.request().method() !== "GET") {
          await route.fallback();
          return;
        }
        const response = await route.fetch();
        const tasks = (await response.json()) as { id: number }[];
        await route.fulfill({
          response,
          json: tasks.filter((task) => task.id === a || task.id === b),
        });
      },
    );
    form = await openCreateForm(page, baseURL!, setup.classId);
    await expect(form.inputs.addTaskSelect).toBeVisible();

    await form.setTask(a.toString());
    await expect(form.inputs.addTaskSelect).toBeVisible();
    await form.setTask(b.toString());

    await expect(form.selectedItems).toHaveCount(2);
    await expect(form.inputs.addTaskSelect).toBeHidden();

    await clickRemove(page, form, a);

    await expect(form.selectedItems).toHaveCount(1);
    await expect(form.inputs.addTaskSelect).toBeVisible();
  });

  test("does nothing when the placeholder option is chosen", async ({
    page,
  }) => {
    await form.inputs.addTaskSelect.click();
    await page.getByTestId("select-option--1").click();

    await expect(form.selectedItems).toHaveCount(0);
    await expect(form.addTaskText).toHaveText(placeholderText);
    await expect(form.submitButton).toBeDisabled();
    await expect(form.allBadges).toHaveCount(0);

    await form.setTask(a.toString());
    await expect(form.selectedItems).toHaveCount(1);
    await form.inputs.addTaskSelect.click();
    await page.getByTestId("select-option--1").click();

    await expect.poll(() => form.getSelectedTaskIds()).toEqual([a]);
  });

  // On the empty create form the list counts as changed once a task was added,
  // even when it is empty again (as with the cleared title). Undecided.
  test("keeps submit enabled when the only task is removed again (known quirk?)", async ({
    page,
  }) => {
    await expect(form.submitButton).toBeDisabled();

    await form.setTask(a.toString());
    await expect(form.selectedItems).toHaveCount(1);
    await expect(form.submitButton).toBeEnabled();

    await clickRemove(page, form, a);

    await expect(form.selectedItems).toHaveCount(0);
    await expect(form.submitButton).toBeEnabled();
  });

  test("lists two tasks with the same title as two items which are removed one by one", async ({
    request,
    apiURL,
    page,
    baseURL,
  }) => {
    const title = unique("list twin");
    const [first, second] = await createStoredTasks(request, apiURL, [
      title,
      title,
    ]);
    form = await openCreateForm(page, baseURL!, setup.classId);

    await addTask(form, first);
    await addTask(form, second);

    await expect(form.selectedItems).toHaveCount(2);
    await expect(form.selectedItem(first)).toContainText(title);
    await expect(form.selectedItem(second)).toContainText(title);

    await clickRemove(page, form, first);

    await expect.poll(() => form.getSelectedTaskIds()).toEqual([second]);
    await expect(form.selectedItem(second)).toContainText(title);
  });
});
