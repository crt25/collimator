/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { Page } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  askToDelete,
  cancelButton,
  closeIcon,
  confirmButton,
  countDeletes,
  createStoredTask,
  deletedText,
  deleteItem,
  exportItem,
  modal,
  openMenu,
  openTaskPage,
  taskPages,
  taskStatus,
  toast,
  trigger,
  unique,
  waitForDelete,
} from "./task-actions-helpers";
import { TaskListPageModel } from "./task-list-page-model";
import { expectNotShown, holdRequests } from "./task-form-submit-helpers";

const storedTask = (
  request: Parameters<typeof createStoredTask>[0],
  apiURL: string,
) =>
  createStoredTask(request, apiURL, {
    title: unique("delete task"),
    description: "A stored description.",
  });

const expectOnTaskList = (page: Page, baseURL: string) =>
  page.waitForURL(`${baseURL}/task`);

test.describe("deleting a task from its pages", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("asks first and shows the fixed texts without deleting anything", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const taskId = await storedTask(request, apiURL);
    const deletes = countDeletes(page, taskId);
    await openTaskPage(page, baseURL!, taskId);

    await askToDelete(page, taskId);

    await expect(modal(page).getByRole("heading")).toHaveText("Delete Task");
    await expect(modal(page)).toContainText(
      "Are you sure? You can't undo this action afterwards.",
    );
    await expect(confirmButton(page)).toHaveText("Delete Task");
    await expect(cancelButton(page)).toBeVisible();
    expect(deletes.count).toBe(0);
    expect(await taskStatus(request, apiURL, taskId)).toBe(200);
  });

  test("keeps the task and the page when the question is cancelled", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const taskId = await storedTask(request, apiURL);
    const deletes = countDeletes(page, taskId);
    await openTaskPage(page, baseURL!, taskId);
    await askToDelete(page, taskId);

    await cancelButton(page).click();

    await expect(modal(page)).toBeHidden();
    expect(deletes.count).toBe(0);
    expect(page.url()).toBe(`${baseURL}/task/${taskId}/detail`);
    expect(await taskStatus(request, apiURL, taskId)).toBe(200);
  });

  test("keeps the task when the question is closed with the cross", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const taskId = await storedTask(request, apiURL);
    const deletes = countDeletes(page, taskId);
    await openTaskPage(page, baseURL!, taskId);
    await askToDelete(page, taskId);

    await closeIcon(page).click();

    await expect(modal(page)).toBeHidden();
    expect(deletes.count).toBe(0);
    expect(await taskStatus(request, apiURL, taskId)).toBe(200);
  });

  test("keeps the task when the question is closed with the escape key", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const taskId = await storedTask(request, apiURL);
    const deletes = countDeletes(page, taskId);
    await openTaskPage(page, baseURL!, taskId);
    await askToDelete(page, taskId);

    await page.keyboard.press("Escape");

    await expect(modal(page)).toBeHidden();
    expect(deletes.count).toBe(0);
    expect(page.url()).toBe(`${baseURL}/task/${taskId}/detail`);
    expect(await taskStatus(request, apiURL, taskId)).toBe(200);
  });

  test("asks again after a cancel and deletes when that is confirmed", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const taskId = await storedTask(request, apiURL);
    await openTaskPage(page, baseURL!, taskId);
    await askToDelete(page, taskId);
    await cancelButton(page).click();
    await expect(modal(page)).toBeHidden();

    await askToDelete(page, taskId);
    const deleted = waitForDelete(page, taskId);
    await confirmButton(page).click();

    expect((await deleted).status()).toBe(200);
    await expectOnTaskList(page, baseURL!);
    expect(await taskStatus(request, apiURL, taskId)).toBe(404);
  });

  test("deletes the task, says so and goes to the task list", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const taskId = await storedTask(request, apiURL);
    const deletes = countDeletes(page, taskId);
    await openTaskPage(page, baseURL!, taskId);
    await askToDelete(page, taskId);
    const deleted = waitForDelete(page, taskId);

    await confirmButton(page).click();

    expect((await deleted).status()).toBe(200);
    await expect(toast(page, deletedText)).toBeVisible();
    await expectOnTaskList(page, baseURL!);
    const list = await TaskListPageModel.create(page);
    await expect(list.getTitle(taskId)).toHaveCount(0);
    expect(deletes.count).toBe(1);
    expect(await taskStatus(request, apiURL, taskId)).toBe(404);
  });

  for (const which of taskPages.slice(1)) {
    test(`deletes the task from the ${which} page`, async ({
      page,
      baseURL,
      request,
      apiURL,
    }) => {
      const taskId = await storedTask(request, apiURL);
      await openTaskPage(page, baseURL!, taskId, which);
      await askToDelete(page, taskId);
      const deleted = waitForDelete(page, taskId);

      await confirmButton(page).click();

      expect((await deleted).status()).toBe(200);
      await expect(toast(page, deletedText)).toBeVisible();
      await expectOnTaskList(page, baseURL!);
      expect(await taskStatus(request, apiURL, taskId)).toBe(404);
    });
  }

  test("leaves a task list which was already loaded without the deleted task and without a reload", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const taskId = await storedTask(request, apiURL);
    const otherId = await storedTask(request, apiURL);
    await page.goto(`${baseURL}/task`);
    const list = await TaskListPageModel.create(page);
    await expect(list.getTitle(taskId)).toBeVisible();
    await list.getTitle(taskId).click();
    await page.waitForURL(`${baseURL}/task/${taskId}/detail`);
    await expect(trigger(page, taskId)).toBeVisible();
    await askToDelete(page, taskId);

    await confirmButton(page).click();

    await expectOnTaskList(page, baseURL!);
    await expect(list.getTitle(otherId)).toBeVisible();
    await expect(list.getTitle(taskId)).toHaveCount(0);
  });

  test("closes the question at once and waits for the answer on the task page", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const taskId = await storedTask(request, apiURL);
    const pending = await holdRequests(
      page,
      "DELETE",
      `/api/v0/tasks/${taskId}`,
    );
    const deletes = countDeletes(page, taskId);
    await openTaskPage(page, baseURL!, taskId);
    await askToDelete(page, taskId);

    await confirmButton(page).click();

    await expect(modal(page)).toBeHidden();
    await expect.poll(() => deletes.count).toBe(1);
    expect(page.url()).toBe(`${baseURL}/task/${taskId}/detail`);
    await expectNotShown(toast(page, deletedText));

    pending.release();

    await expect(toast(page, deletedText)).toBeVisible();
    await expectOnTaskList(page, baseURL!);
  });

  test("closes the menu after delete was chosen", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const taskId = await storedTask(request, apiURL);
    await openTaskPage(page, baseURL!, taskId);
    await openMenu(page, taskId);

    await deleteItem(page, taskId).click();

    await expect(modal(page)).toBeVisible();
    await expect(exportItem(page, taskId)).toBeHidden();
  });
});
