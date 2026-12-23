/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { closeStudents, joinAsStudent } from "./solve-submit-helpers";
import {
  createFreeLesson,
  deleteTaskThroughApi,
} from "./task-detail-pages-helpers";
import {
  answerAsInUse,
  askToDelete,
  confirmButton,
  countDeletes,
  createStoredTask,
  deletedText,
  deleteFailedText,
  inUseGuardText,
  openTaskPage,
  taskStatus,
  toast,
  unique,
  waitForDelete,
} from "./task-actions-helpers";
import {
  expectNotShown,
  failRequests,
  inLessonWithStudentsText,
  otherUsersLessonText,
  solutionsPath,
  taskPath,
} from "./task-form-submit-helpers";
import { refocusAll } from "./task-update-helpers";

test.describe("a delete of a task which does not succeed", () => {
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
      title: unique("failing delete task"),
      description: "A stored description.",
    });

  test("shows the reason and keeps the task when a student joined after the page was loaded", async ({
    browser,
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const taskId = await stored(request, apiURL);
    const lesson = await createFreeLesson(
      browser,
      baseURL!,
      request,
      apiURL,
      taskId,
    );
    await openTaskPage(page, baseURL!, taskId);
    await askToDelete(page, taskId);
    await joinAsStudent(
      browser,
      { ...lesson, taskIds: [taskId] },
      { stub: true, waitForApp: false },
    );
    const answered = waitForDelete(page, taskId);

    await confirmButton(page).click();

    expect((await answered).status()).toBe(409);
    await expect(toast(page, inLessonWithStudentsText)).toBeVisible();
    expect(page.url()).toBe(`${baseURL}/task/${taskId}/detail`);
    await expectNotShown(toast(page, deletedText));
    expect(await taskStatus(request, apiURL, taskId)).toBe(200);
  });

  test("shows its own text for a task in the lesson of another user", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const taskId = await stored(request, apiURL);
    await failRequests(page, "DELETE", taskPath(taskId), {
      status: 409,
      body: { errorCode: "TASK_IN_OTHER_USERS_LESSON" },
    });
    await openTaskPage(page, baseURL!, taskId);
    await askToDelete(page, taskId);

    await confirmButton(page).click();

    await expect(toast(page, otherUsersLessonText)).toBeVisible();
    expect(page.url()).toBe(`${baseURL}/task/${taskId}/detail`);
    await expectNotShown(toast(page, deleteFailedText));
    await expectNotShown(toast(page, deletedText));
  });

  test("shows the general error and stays on the page when the server fails", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const taskId = await stored(request, apiURL);
    await failRequests(page, "DELETE", taskPath(taskId), { status: 500 });
    await openTaskPage(page, baseURL!, taskId);
    await askToDelete(page, taskId);

    await confirmButton(page).click();

    await expect(toast(page, deleteFailedText)).toBeVisible();
    expect(page.url()).toBe(`${baseURL}/task/${taskId}/detail`);
    await expectNotShown(toast(page, deletedText));
    expect(await taskStatus(request, apiURL, taskId)).toBe(200);
  });

  test("shows the general error when the server does not allow the delete", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const taskId = await stored(request, apiURL);
    await failRequests(page, "DELETE", taskPath(taskId), { status: 403 });
    await openTaskPage(page, baseURL!, taskId);
    await askToDelete(page, taskId);

    await confirmButton(page).click();

    await expect(toast(page, deleteFailedText)).toBeVisible();
    expect(page.url()).toBe(`${baseURL}/task/${taskId}/detail`);
    await expectNotShown(toast(page, deletedText));
  });

  test("shows the general error when the task was deleted elsewhere in the meantime", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const taskId = await stored(request, apiURL);
    await openTaskPage(page, baseURL!, taskId);
    await askToDelete(page, taskId);
    await deleteTaskThroughApi(request, apiURL, taskId);
    const answered = waitForDelete(page, taskId);

    await confirmButton(page).click();

    expect((await answered).status()).toBe(404);
    await expect(toast(page, deleteFailedText)).toBeVisible();
    expect(page.url()).toBe(`${baseURL}/task/${taskId}/detail`);
    await expectNotShown(toast(page, deletedText));
  });

  test("shows the general error when the network drops", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const taskId = await stored(request, apiURL);
    await failRequests(page, "DELETE", taskPath(taskId), "abort");
    await openTaskPage(page, baseURL!, taskId);
    await askToDelete(page, taskId);

    await confirmButton(page).click();

    await expect(toast(page, deleteFailedText)).toBeVisible();
    expect(page.url()).toBe(`${baseURL}/task/${taskId}/detail`);
    await expectNotShown(toast(page, deletedText));
    expect(await taskStatus(request, apiURL, taskId)).toBe(200);
  });

  test("signs the user out when the login is refused", async ({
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
    await openTaskPage(page, baseURL!, taskId);
    await askToDelete(page, taskId);

    await confirmButton(page).click();

    await page.waitForURL((url) => url.pathname === "/logout");
    await expectNotShown(toast(page, deleteFailedText));
    await expectNotShown(toast(page, deletedText));
    expect(await taskStatus(request, apiURL, taskId)).toBe(200);
  });

  test("deletes the task at the next try after a failed one", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const taskId = await stored(request, apiURL);
    await failRequests(page, "DELETE", taskPath(taskId), { status: 500 }, 1);
    await openTaskPage(page, baseURL!, taskId);
    await askToDelete(page, taskId);
    await confirmButton(page).click();
    await expect(toast(page, deleteFailedText)).toBeVisible();

    await askToDelete(page, taskId);
    const answered = waitForDelete(page, taskId);
    await confirmButton(page).click();

    expect((await answered).status()).toBe(200);
    await expect(toast(page, deletedText)).toBeVisible();
    await page.waitForURL(`${baseURL}/task`);
    expect(await taskStatus(request, apiURL, taskId)).toBe(404);
  });

  test("refuses without a request when the page learns that the task is in use while the question is open", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const taskId = await stored(request, apiURL);
    const deletes = countDeletes(page, taskId);
    await openTaskPage(page, baseURL!, taskId);
    await askToDelete(page, taskId);
    await answerAsInUse(page, [solutionsPath(taskId)]);
    await refocusAll(page, [solutionsPath(taskId)]);

    await confirmButton(page).click();

    await expect(toast(page, inUseGuardText)).toBeVisible();
    expect(deletes.count).toBe(0);
    expect(page.url()).toBe(`${baseURL}/task/${taskId}/detail`);
    expect(await taskStatus(request, apiURL, taskId)).toBe(200);
  });
});
