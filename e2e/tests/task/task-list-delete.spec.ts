/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  askToDeleteFromList,
  cancelButton,
  choose,
  confirmButton,
  countDeletes,
  createStoredTask,
  deleteButton,
  deletedText,
  deleteFailedText,
  deleteTaskThroughApi,
  expectNotShown,
  expectTitles,
  filterLabels,
  filterTrigger,
  modal,
  nextButton,
  openTaskBank,
  rows,
  routeRealTasks,
  sortIconOf,
  taskStatus,
  titleHeader,
  titles,
  toast,
  unique,
  waitForDelete,
} from "./task-list-helpers";

const stored = (
  request: Parameters<typeof createStoredTask>[0],
  apiURL: string,
  title: string,
  isPublic = false,
) =>
  createStoredTask(request, apiURL, {
    title,
    description: "A stored description.",
    isPublic,
  });

test.describe("deleting a task from the task bank", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("asks before it deletes and sends nothing while the question is open", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const taskId = await stored(request, apiURL, unique("ask first"));
    const deletes = countDeletes(page, taskId);
    await routeRealTasks(page, [taskId]);
    await openTaskBank(page, baseURL!);

    await deleteButton(page, taskId).click();

    await expect(modal(page)).toBeVisible();
    await expect(modal(page)).toContainText("Delete Task");
    await expect(modal(page)).toContainText(
      "Are you sure you want to delete this task?",
    );
    await expect(confirmButton(page)).toBeVisible();
    await expect(cancelButton(page)).toBeVisible();
    expect(deletes.count).toBe(0);
    expect(page.url()).toBe(`${baseURL}/task`);
    await expect(page.getByTestId(`task-${taskId}-title`)).toBeVisible();
    expect(await taskStatus(request, apiURL, taskId)).toBe(200);
  });

  test("keeps the task and sends nothing when the question is cancelled", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const taskId = await stored(request, apiURL, unique("cancelled"));
    const deletes = countDeletes(page, taskId);
    await routeRealTasks(page, [taskId]);
    await openTaskBank(page, baseURL!);
    await askToDeleteFromList(page, taskId);

    await cancelButton(page).click();

    await expect(modal(page)).toBeHidden();
    expect(deletes.count).toBe(0);
    expect(page.url()).toBe(`${baseURL}/task`);
    await expect(page.getByTestId(`task-${taskId}-title`)).toBeVisible();
    await expectNotShown(toast(page, deletedText));

    await page.reload();

    await expect(page.getByTestId(`task-${taskId}-title`)).toBeVisible();
    expect(await taskStatus(request, apiURL, taskId)).toBe(200);
  });

  test("deletes the task when it is confirmed, shows the message, drops the row without a reload and keeps the other task", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const doomedTitle = unique("doomed");
    const keptTitle = unique("kept");
    const doomed = await stored(request, apiURL, doomedTitle);
    const kept = await stored(request, apiURL, keptTitle);
    await routeRealTasks(page, [doomed, kept]);
    await openTaskBank(page, baseURL!);
    await expect(rows(page)).toHaveCount(2);
    await askToDeleteFromList(page, doomed);
    const answered = waitForDelete(page, doomed);

    await confirmButton(page).click();

    expect((await answered).status()).toBe(200);
    await expect(toast(page, deletedText)).toBeVisible();
    await expect(page.getByTestId(`task-${doomed}-title`)).toHaveCount(0);
    await expect(titles(page)).toHaveText([keptTitle]);
    await expect(modal(page)).toBeHidden();
    expect(await taskStatus(request, apiURL, doomed)).toBe(404);
    expect(await taskStatus(request, apiURL, kept)).toBe(200);
  });

  test("deletes the task of the row which was asked about last, when another row was asked about and cancelled before", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const first = await stored(request, apiURL, unique("asked first"));
    const second = await stored(request, apiURL, unique("asked second"));
    const firstDeletes = countDeletes(page, first);
    await routeRealTasks(page, [first, second]);
    await openTaskBank(page, baseURL!);
    await askToDeleteFromList(page, first);
    await cancelButton(page).click();
    await expect(modal(page)).toBeHidden();
    await askToDeleteFromList(page, second);
    const answered = waitForDelete(page, second);

    await confirmButton(page).click();

    expect((await answered).status()).toBe(200);
    await expect(page.getByTestId(`task-${second}-title`)).toHaveCount(0);
    await expect(page.getByTestId(`task-${first}-title`)).toBeVisible();
    expect(firstDeletes.count).toBe(0);
    expect(await taskStatus(request, apiURL, first)).toBe(200);
    expect(await taskStatus(request, apiURL, second)).toBe(404);
  });

  test("keeps the filter but drops the sort when a task is deleted (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const prefix = unique("keep view");
    const ids = [
      await stored(request, apiURL, `${prefix} b`),
      await stored(request, apiURL, `${prefix} a`),
      await stored(request, apiURL, `${prefix} c`),
      await stored(request, apiURL, `${prefix} public`, true),
    ];
    await routeRealTasks(page, ids);
    await openTaskBank(page, baseURL!);
    await expect(titleHeader(page)).toBeVisible();
    const unsortedIcon = await sortIconOf(titleHeader(page));
    expect(unsortedIcon).not.toBeNull();
    await titleHeader(page).click();
    await titleHeader(page).click();
    await choose(page, "private");
    await expectTitles(page, [`${prefix} c`, `${prefix} b`, `${prefix} a`]);
    expect(await sortIconOf(titleHeader(page))).not.toBe(unsortedIcon);

    await deleteButton(page, ids[0]).click();
    await confirmButton(page).click();

    await expect(page.getByTestId(`task-${ids[0]}-title`)).toHaveCount(0);
    await expect(filterTrigger(page)).toHaveText(filterLabels.private);
    await expectTitles(page, [`${prefix} a`, `${prefix} c`]);
    expect(await sortIconOf(titleHeader(page))).toBe(unsortedIcon);
  });

  test("returns to the first page when a task is deleted from the second page (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const prefix = unique("keep page");
    const ids: number[] = [];
    for (let i = 0; i < 12; i++) {
      ids.push(await stored(request, apiURL, `${prefix} ${i}`));
    }
    await routeRealTasks(page, ids);
    await openTaskBank(page, baseURL!);
    await nextButton(page).click();
    await expect(rows(page)).toHaveCount(2);

    await deleteButton(page, ids[11]).click();
    await confirmButton(page).click();

    await expect(page.getByTestId(`task-${ids[11]}-title`)).toHaveCount(0);
    await expect(rows(page)).toHaveCount(10);
    await expect(page.getByTestId(`task-${ids[0]}-title`)).toBeVisible();
    await expect(nextButton(page)).toBeEnabled();
  });

  test("shows the failure and keeps the row when the task was deleted elsewhere before (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const gone = await stored(request, apiURL, unique("gone elsewhere"));
    const other = await stored(request, apiURL, unique("gone other"));
    await routeRealTasks(page, [gone, other]);
    await openTaskBank(page, baseURL!);
    await expect(rows(page)).toHaveCount(2);
    await deleteTaskThroughApi(request, apiURL, gone);
    await askToDeleteFromList(page, gone);
    const answered = waitForDelete(page, gone);

    await confirmButton(page).click();

    expect((await answered).ok()).toBe(false);
    await expect(toast(page, deleteFailedText)).toBeVisible();
    await expect(page.getByTestId(`task-${gone}-title`)).toBeVisible();
    await expectNotShown(toast(page, deletedText));
  });
});
