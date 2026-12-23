/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { Page } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { TaskFormFieldsPageModel } from "./task-form-fields-page-model";
import { TaskListPageModel } from "./task-list-page-model";
import {
  routeEditor,
  saveSuccess,
  taskPath,
  tasksPath,
  isResponse,
} from "./task-form-submit-helpers";
import { createStoredTask, unique } from "./task-form-fields-helpers";
import { createFreeLesson, storedTask } from "./task-detail-pages-helpers";
import { spinner } from "./task-view-helpers";
import { countGets, gateGets } from "./task-update-helpers";

const pushInApp = async (page: Page, address: string) => {
  await page.evaluate(
    (target) =>
      (
        window as unknown as {
          next: { router: { push: (url: string) => void } };
        }
      ).next.router.push(target),
    address,
  );
  await page.waitForURL((url) => url.pathname === address);
};

test.describe("what a saved task changes in the lists of tasks", () => {
  test.beforeEach(async ({ context, page }) => {
    await useAdminUser(context);
    await routeEditor(page);
  });

  /** The task bank with the task in its cache, then the detail page of the task. */
  const openDetailFromList = async (
    page: Page,
    baseURL: string,
    taskId: number,
  ) => {
    await page.goto(`${baseURL}/task`);
    const list = await TaskListPageModel.create(page);
    await expect(list.getTitle(taskId)).toBeVisible();
    await list.editItem(taskId);
    await page.waitForURL(`${baseURL}/task/${taskId}/detail`);
    const form = await TaskFormFieldsPageModel.create(page);
    await expect(form.inputs.title).not.toHaveValue("");

    return form;
  };

  const saveTitle = async (
    page: Page,
    form: TaskFormFieldsPageModel,
    taskId: number,
    text: string,
  ) => {
    await form.inputs.title.fill(text);
    const saved = page.waitForResponse(isResponse("PATCH", taskPath(taskId)));
    await form.submitButton.click();
    expect((await saved).status()).toBe(200);
    await expect(page.getByText(saveSuccess)).toBeVisible();
  };

  test("shows the new title in the task bank when it is visited again without a reload", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const title = unique("list task");
    const taskId = await createStoredTask(request, apiURL, {
      title,
      description: "A stored description.",
    });
    const form = await openDetailFromList(page, baseURL!, taskId);
    const lists = countGets(page, tasksPath);
    await saveTitle(page, form, taskId, `${title} changed`);
    // the list is not shown on the detail page: nothing asked for it yet
    expect(lists.count).toBe(0);

    await page.getByRole("link", { name: "Tasks" }).click();

    const list = await TaskListPageModel.create(page);
    await expect(list.getTitle(taskId)).toHaveText(`${title} changed`);
    expect(lists.count).toBe(1);
  });

  test("shows no row while the list is on its way after a save, and the new title when it arrives", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const title = unique("list task");
    const taskId = await createStoredTask(request, apiURL, {
      title,
      description: "A stored description.",
    });
    const form = await openDetailFromList(page, baseURL!, taskId);
    await saveTitle(page, form, taskId, `${title} changed`);
    const lists = await gateGets(page, tasksPath);
    lists.close();

    await page.getByRole("link", { name: "Tasks" }).click();

    const list = await TaskListPageModel.create(page);
    await expect.poll(() => lists.gate.held).toBe(1);
    // the save emptied the cache of the list: neither title is shown
    await expect(spinner(page)).toBeVisible();
    await expect(list.getTitle(taskId)).toHaveCount(0);
    lists.open();
    await expect(list.getTitle(taskId)).toHaveText(`${title} changed`);
  });

  test("shows the new title in the task table of a lesson which has the task", async ({
    page,
    baseURL,
    request,
    apiURL,
    browser,
  }) => {
    const task = await storedTask(request, apiURL);
    const lesson = await createFreeLesson(
      browser,
      baseURL!,
      request,
      apiURL,
      task.id,
    );
    const lessonTasks = `/class/${lesson.classId}/session/${lesson.sessionId}/task`;
    await page.goto(`${baseURL}${lessonTasks}`);
    await expect(page.getByTestId(`task-${task.id}-title`)).toHaveText(
      task.title,
    );
    await pushInApp(page, `/task/${task.id}/detail`);
    const form = await TaskFormFieldsPageModel.create(page);
    await expect(form.inputs.title).toHaveValue(task.title);
    const lists = countGets(page, tasksPath);
    await saveTitle(page, form, task.id, `${task.title} changed`);

    await pushInApp(page, lessonTasks);

    await expect(page.getByTestId(`task-${task.id}-title`)).toHaveText(
      `${task.title} changed`,
    );
    expect(lists.count).toBe(1);
  });
});
