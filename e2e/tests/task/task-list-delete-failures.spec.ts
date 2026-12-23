/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  askToDeleteFromList,
  closeStudents,
  confirmButton,
  countDeletes,
  createStoredTask,
  createUsedLesson,
  deletedText,
  deleteFailedText,
  expectNotShown,
  failRequests,
  genericApiErrorText,
  inLessonWithStudentsText,
  openTaskBank,
  otherUsersLessonText,
  routeRealTasks,
  taskPath,
  taskStatus,
  toast,
  unique,
  waitForDelete,
} from "./task-list-helpers";

test.describe("a delete from the task bank which does not succeed", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test.afterEach(async () => {
    await closeStudents();
  });

  const stored = (
    request: Parameters<typeof createStoredTask>[0],
    apiURL: string,
  ) =>
    createStoredTask(request, apiURL, {
      title: unique("failing list delete"),
      description: "A stored description.",
    });

  test("shows the conflict text and keeps the task when a lesson with students uses it", async ({
    browser,
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const taskId = await stored(request, apiURL);
    await createUsedLesson(browser, baseURL!, request, apiURL, taskId);
    await routeRealTasks(page, [taskId]);
    await openTaskBank(page, baseURL!);
    await askToDeleteFromList(page, taskId);
    const answered = waitForDelete(page, taskId);

    await confirmButton(page).click();

    expect((await answered).status()).toBe(409);
    await expect(toast(page, inLessonWithStudentsText)).toBeVisible();
    await expectNotShown(toast(page, deleteFailedText));
    await expectNotShown(toast(page, deletedText));
    await expect(page.getByTestId(`task-${taskId}-title`)).toBeVisible();
    expect(page.url()).toBe(`${baseURL}/task`);
    expect(await taskStatus(request, apiURL, taskId)).toBe(200);
  });

  test("shows the text about other users' lessons when the answer names that conflict", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const taskId = await stored(request, apiURL);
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
    await expectNotShown(toast(page, deleteFailedText));
    await expect(page.getByTestId(`task-${taskId}-title`)).toBeVisible();
    expect(await taskStatus(request, apiURL, taskId)).toBe(200);
  });

  for (const failure of [
    { name: "a server error", how: { status: 500 } },
    { name: "a refusal of the right", how: { status: 403 } },
    { name: "a missing task", how: { status: 404 } },
    { name: "a dropped connection", how: "abort" as const },
  ]) {
    test(`shows the general error and keeps the task after ${failure.name}, and deletes it at the next try`, async ({
      page,
      baseURL,
      request,
      apiURL,
    }) => {
      const taskId = await stored(request, apiURL);
      await failRequests(page, "DELETE", taskPath(taskId), failure.how, 1);
      await routeRealTasks(page, [taskId]);
      await openTaskBank(page, baseURL!);
      await askToDeleteFromList(page, taskId);

      await confirmButton(page).click();

      await expect(toast(page, deleteFailedText)).toBeVisible();
      await expectNotShown(toast(page, deletedText));
      await expect(page.getByTestId(`task-${taskId}-title`)).toBeVisible();
      expect(page.url()).toBe(`${baseURL}/task`);
      expect(await taskStatus(request, apiURL, taskId)).toBe(200);

      await askToDeleteFromList(page, taskId);
      const answered = waitForDelete(page, taskId);
      await confirmButton(page).click();

      expect((await answered).status()).toBe(200);
      await expect(toast(page, deletedText)).toBeVisible();
      await expect(page.getByTestId(`task-${taskId}-title`)).toHaveCount(0);
    });
  }

  test("shows the general conflict text, not the error of the delete, when the conflict has a code the page does not know", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const taskId = await stored(request, apiURL);
    await failRequests(page, "DELETE", taskPath(taskId), {
      status: 409,
      body: { message: "refused by the test", errorCode: "SOMETHING_NEW" },
    });
    await routeRealTasks(page, [taskId]);
    await openTaskBank(page, baseURL!);
    await askToDeleteFromList(page, taskId);

    await confirmButton(page).click();

    await expect(toast(page, genericApiErrorText)).toBeVisible();
    await expectNotShown(toast(page, deleteFailedText));
    await expect(page.getByTestId(`task-${taskId}-title`)).toBeVisible();
  });

  test("signs the user out and shows no message when the login is refused", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const taskId = await stored(request, apiURL);
    // the sign-out page would send the browser on to the identity provider
    await page.route("**/logout*", (route) =>
      route.fulfill({ contentType: "text/html", body: "<html></html>" }),
    );
    await failRequests(page, "DELETE", taskPath(taskId), { status: 401 });
    await routeRealTasks(page, [taskId]);
    await openTaskBank(page, baseURL!);
    await askToDeleteFromList(page, taskId);
    const deletes = countDeletes(page, taskId);

    await confirmButton(page).click();

    await page.waitForURL((url) => url.pathname === "/logout");
    await expectNotShown(toast(page, deleteFailedText));
    await expectNotShown(toast(page, deletedText));
    expect(deletes.count).toBe(1);
    expect(await taskStatus(request, apiURL, taskId)).toBe(200);
  });
});
