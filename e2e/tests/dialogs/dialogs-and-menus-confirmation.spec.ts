import { Locator, Page } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  allToasts,
  askToDeleteFromList,
  cancelButton,
  confirmButton,
  countTaskDeletes,
  createButton,
  createStoredTask,
  deleteButton,
  expectNotShown,
  failRequests,
  modal,
  openTaskBank,
  otherUsersLessonText,
  routeRealTasks,
  rows,
  settle,
  taskDeleteFailedText,
  taskDeletedText,
  taskPath,
  taskStatus,
  toast,
  unique,
  waitForTaskDelete,
} from "./dialogs-and-menus-helpers";

const background = (locator: Locator): Promise<string> =>
  locator.evaluate((element) => getComputedStyle(element).backgroundColor);

const taskWith = (
  request: Parameters<typeof createStoredTask>[0],
  apiURL: string,
  title: string,
): Promise<number> =>
  createStoredTask(request, apiURL, {
    title,
    description: "A stored description.",
  });

const titleOfRow = (page: Page, taskId: number): Locator =>
  page.getByTestId(`task-${taskId}-title`);

test.describe("the confirmation dialog of the task bank", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("shows its title, its question and a cancel and a confirm button with their texts", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const taskId = await taskWith(request, apiURL, unique("texts"));
    const deletes = countTaskDeletes(page, taskId);
    await routeRealTasks(page, [taskId]);
    await openTaskBank(page, baseURL!);

    await deleteButton(page, taskId).click();

    await expect(modal(page)).toBeVisible();
    await expect(modal(page).getByRole("heading")).toHaveText("Delete Task");
    await expect(modal(page)).toContainText(
      "Are you sure you want to delete this task?",
    );
    await expect(cancelButton(page)).toHaveText("Cancel");
    await expect(confirmButton(page)).toHaveText("Delete Task");
    expect(deletes.count).toBe(0);
  });

  test("holds exactly the cancel and the confirm button and no X", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const taskId = await taskWith(request, apiURL, unique("buttons"));
    await routeRealTasks(page, [taskId]);
    await openTaskBank(page, baseURL!);

    await askToDeleteFromList(page, taskId);

    await expect(modal(page).getByRole("button")).toHaveText([
      "Cancel",
      "Delete Task",
    ]);
    await expect(modal(page).getByTestId("cancel-button")).toHaveCount(1);
    await expect(modal(page).getByTestId("confirm-button")).toHaveCount(1);
    await expect(modal(page).locator("[data-part=close-trigger]")).toHaveCount(
      0,
    );
  });

  test("draws the confirm button in red, unlike the cancel button and a primary button", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const taskId = await taskWith(request, apiURL, unique("red"));
    await routeRealTasks(page, [taskId]);
    await openTaskBank(page, baseURL!);
    const primary = await background(createButton(page));
    await askToDeleteFromList(page, taskId);

    const confirm = await background(confirmButton(page));
    const cancel = await background(cancelButton(page));

    expect(confirm).not.toBe(cancel);
    expect(confirm).not.toBe(primary);
    const [red, green, blue] = (confirm.match(/\d+/g) ?? []).map(Number);
    expect(red).toBeGreaterThan(green + 50);
    expect(red).toBeGreaterThan(blue + 50);
  });

  test("closes with Cancel and sends nothing", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const taskId = await taskWith(request, apiURL, unique("cancel"));
    const deletes = countTaskDeletes(page, taskId);
    await routeRealTasks(page, [taskId]);
    await openTaskBank(page, baseURL!);
    await askToDeleteFromList(page, taskId);

    await cancelButton(page).click();

    await expect(modal(page)).toBeHidden();
    await expect(titleOfRow(page, taskId)).toBeVisible();
    await expectNotShown(allToasts(page));
    expect(deletes.count).toBe(0);
    expect(await taskStatus(request, apiURL, taskId)).toBe(200);
  });

  test("closes on Escape and sends nothing", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const taskId = await taskWith(request, apiURL, unique("escape"));
    const deletes = countTaskDeletes(page, taskId);
    await routeRealTasks(page, [taskId]);
    await openTaskBank(page, baseURL!);
    await askToDeleteFromList(page, taskId);

    await page.keyboard.press("Escape");

    await expect(modal(page)).toBeHidden();
    await expect(titleOfRow(page, taskId)).toBeVisible();
    await expectNotShown(allToasts(page));
    expect(deletes.count).toBe(0);
    expect(await taskStatus(request, apiURL, taskId)).toBe(200);
  });

  test("closes on a click beside the dialog and sends nothing", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const taskId = await taskWith(request, apiURL, unique("backdrop"));
    const deletes = countTaskDeletes(page, taskId);
    await routeRealTasks(page, [taskId]);
    await openTaskBank(page, baseURL!);
    await askToDeleteFromList(page, taskId);
    await settle(page);

    await page.mouse.click(2, 2);

    await expect(modal(page)).toBeHidden();
    await expect(titleOfRow(page, taskId)).toBeVisible();
    await expectNotShown(allToasts(page));
    expect(deletes.count).toBe(0);
    expect(await taskStatus(request, apiURL, taskId)).toBe(200);
  });

  test("deletes the task of the clicked row only, closes, tells so and stays on the list", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const firstTitle = unique("first");
    const first = await taskWith(request, apiURL, firstTitle);
    const second = await taskWith(request, apiURL, unique("second"));
    const firstDeletes = countTaskDeletes(page, first);
    const secondDeletes = countTaskDeletes(page, second);
    await routeRealTasks(page, [first, second]);
    await openTaskBank(page, baseURL!);
    await expect(rows(page)).toHaveCount(2);
    await askToDeleteFromList(page, second);

    const answered = waitForTaskDelete(page, second);
    await confirmButton(page).click();

    expect((await answered).status()).toBe(200);
    await expect(modal(page)).toBeHidden();
    await expect(toast(page, taskDeletedText)).toBeVisible();
    await expect(titleOfRow(page, second)).toHaveCount(0);
    await expect(titleOfRow(page, first)).toHaveText(firstTitle);
    expect(page.url()).toBe(`${baseURL}/task`);
    expect(secondDeletes.count).toBe(1);
    expect(firstDeletes.count).toBe(0);
    expect(await taskStatus(request, apiURL, second)).toBe(404);
    expect(await taskStatus(request, apiURL, first)).toBe(200);
  });

  test("deletes the second task when the dialog was opened for the first, cancelled and then opened for the second", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const first = await taskWith(request, apiURL, unique("asked first"));
    const second = await taskWith(request, apiURL, unique("asked second"));
    const firstDeletes = countTaskDeletes(page, first);
    await routeRealTasks(page, [first, second]);
    await openTaskBank(page, baseURL!);
    await askToDeleteFromList(page, first);
    await cancelButton(page).click();
    await expect(modal(page)).toBeHidden();
    await askToDeleteFromList(page, second);

    const answered = waitForTaskDelete(page, second);
    await confirmButton(page).click();

    expect((await answered).status()).toBe(200);
    await expect(titleOfRow(page, second)).toHaveCount(0);
    await expect(titleOfRow(page, first)).toBeVisible();
    expect(firstDeletes.count).toBe(0);
    expect(await taskStatus(request, apiURL, first)).toBe(200);
    expect(await taskStatus(request, apiURL, second)).toBe(404);
  });

  test("tells the general error and keeps the row when the delete fails", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const taskId = await taskWith(request, apiURL, unique("fails"));
    await failRequests(page, "DELETE", taskPath(taskId), { status: 500 });
    await routeRealTasks(page, [taskId]);
    await openTaskBank(page, baseURL!);
    await askToDeleteFromList(page, taskId);

    await confirmButton(page).click();

    await expect(toast(page, taskDeleteFailedText)).toBeVisible();
    await expectNotShown(toast(page, taskDeletedText));
    await expect(modal(page)).toBeHidden();
    await expect(titleOfRow(page, taskId)).toBeVisible();
    expect(await taskStatus(request, apiURL, taskId)).toBe(200);
  });

  test("tells the text of the error code, not the general error, when the delete is refused with a conflict", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const taskId = await taskWith(request, apiURL, unique("conflict"));
    await failRequests(page, "DELETE", taskPath(taskId), {
      status: 409,
      body: {
        message: "refused by the test",
        errorCode: "TASK_IN_OTHER_USERS_LESSON",
      },
    });
    await routeRealTasks(page, [taskId]);
    await openTaskBank(page, baseURL!);
    await askToDeleteFromList(page, taskId);

    await confirmButton(page).click();

    await expect(toast(page, otherUsersLessonText)).toBeVisible();
    await expectNotShown(toast(page, taskDeleteFailedText));
    await expect(titleOfRow(page, taskId)).toBeVisible();
    expect(await taskStatus(request, apiURL, taskId)).toBe(200);
  });
});
