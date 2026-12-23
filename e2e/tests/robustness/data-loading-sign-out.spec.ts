import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  askToDeleteFromList,
  confirmButton,
  createStoredTask,
  deletedText,
  deleteFailedText,
  expectNotShown,
  openTaskBank,
  routeRealTasks,
  taskPath,
  taskStatus,
  toast,
  unique,
} from "../task/task-list-helpers";
import {
  closeStudents,
  getLesson,
  joinAsStudent,
  paths,
  waitForAppReady,
} from "../task/solve-submit-helpers";
import { downloadPath } from "../task/task-form-submit-helpers";
import {
  answerWith,
  blockExternalHosts,
  classesPath,
  connectivityText,
  countRequests,
  genericLoadText,
  jsonAnswer,
  spinner,
  watchConsole,
  watchStorageRemovals,
  watchTexts,
} from "./data-loading-helpers";

const storageKey = "authenticationState";

test.describe("a request which the server refuses with 401", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("takes the user to the sign-out page, removes the stored login and ends on the login page", async ({
    page,
    baseURL,
  }) => {
    await blockExternalHosts(page);
    const storage = await watchStorageRemovals(page);
    await answerWith(page, "GET", classesPath, jsonAnswer(401));
    const signOut = page.waitForRequest(
      (request) =>
        new URL(request.url()).pathname.replace(/\/$/, "") === "/logout",
    );

    await page.goto(`${baseURL}/class`);

    await signOut;
    await page.waitForURL(
      (url) => url.pathname.replace(/\/$/, "") === "/login",
    );
    expect(storage.removed()).toEqual([storageKey]);
  });

  test("shows no error message on the way out", async ({ page, baseURL }) => {
    await blockExternalHosts(page);
    const texts = await watchTexts(page, [genericLoadText, connectivityText]);
    await answerWith(page, "GET", classesPath, jsonAnswer(401));

    await page.goto(`${baseURL}/class`);

    await page.waitForURL(
      (url) => url.pathname.replace(/\/$/, "") === "/login",
    );
    await expect(page.getByText(genericLoadText)).toHaveCount(0);
    await expect(page.getByText(connectivityText)).toHaveCount(0);
    expect(texts.shown()).toEqual([]);
  });

  test("signs the user out and shows no toast when a delete is refused", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await blockExternalHosts(page);
    const storage = await watchStorageRemovals(page);
    const taskId = await createStoredTask(request, apiURL, {
      title: unique("signed out delete"),
      description: "A stored description.",
    });
    await routeRealTasks(page, [taskId]);
    await answerWith(page, "DELETE", taskPath(taskId), jsonAnswer(401));
    await openTaskBank(page, baseURL!);
    await askToDeleteFromList(page, taskId);

    await confirmButton(page).click();

    await page.waitForURL(
      (url) => url.pathname.replace(/\/$/, "") === "/login",
    );
    await expectNotShown(toast(page, deleteFailedText));
    await expectNotShown(toast(page, deletedText));
    expect(storage.removed()).toEqual([storageKey]);
    expect(await taskStatus(request, apiURL, taskId)).toBe(200);
  });

  test("does not sign the user out when the download of the task file is refused (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const taskId = await createStoredTask(request, apiURL, {
      title: unique("refused file"),
      description: "A stored description.",
    });
    const downloads = await answerWith(
      page,
      "GET",
      downloadPath(taskId),
      jsonAnswer(401),
    );
    const signOuts = countRequests(page, "GET", "/logout");
    const storage = await watchStorageRemovals(page);

    await page.goto(`${baseURL}/task/${taskId}/detail`);

    // the page treats the refusal like any failed load: the general message
    await expect(page.getByText(genericLoadText)).toBeVisible();
    expect(downloads.seen()).toBe(1);
    await expect(spinner(page)).toHaveCount(0);
    expect(new URL(page.url()).pathname).toBe(`/task/${taskId}/detail`);
    expect(signOuts.count()).toBe(0);
    expect(storage.removed()).toEqual([]);
  });
});

test.describe("the login of the user", () => {
  test("is sent as a bearer token with the data requests", async ({
    context,
    page,
    baseURL,
  }) => {
    await useAdminUser(context);
    const listed = page.waitForRequest(
      (request) =>
        request.method() === "GET" &&
        new URL(request.url()).pathname === classesPath,
    );

    await page.goto(`${baseURL}/class`);

    const stored = await page.evaluate(
      (key) => JSON.parse(localStorage.getItem(key)!).authenticationToken,
      storageKey,
    );
    expect(stored).toEqual(expect.any(String));
    expect((await listed).headers()["authorization"]).toBe(`Bearer ${stored}`);
  });

  test("is needed: without it the class list is not asked for", async ({
    page,
    baseURL,
  }) => {
    await blockExternalHosts(page);
    const lists = countRequests(page, "GET", classesPath);

    await page.goto(`${baseURL}/class`);

    await page.waitForURL(
      (url) => url.pathname.replace(/\/$/, "") !== "/class",
    );
    // record where the guard of the app sends the user
    expect(new URL(page.url()).pathname.replace(/\/$/, "")).toBe("/login");
    expect(lists.count()).toBe(0);
  });
});

test.describe("an answer without content", () => {
  test.afterEach(async () => {
    await closeStudents();
  });

  test("is no error: the activity of a student is accepted with 204 and the page shows no message", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinAsStudent(browser, lesson);
    const logs = watchConsole(page);
    const tracked = page.waitForResponse(
      (response) =>
        response.request().method() === "POST" &&
        new URL(response.url()).pathname === paths(lesson).activity,
    );

    // the app reports the task it started with, and the platform stores that
    await page.reload();
    await waitForAppReady(page);

    expect((await tracked).status()).toBe(204);
    await expect(page.getByText(genericLoadText)).toHaveCount(0);
    await expect(page.getByText(connectivityText)).toHaveCount(0);
    expect(
      logs.lines.filter((line) => line.text.startsWith("[ErrorMessage]")),
    ).toEqual([]);
  });
});
