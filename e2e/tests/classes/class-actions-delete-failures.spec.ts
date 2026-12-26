import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { joinLessonAsStudent } from "../sessions/session-form-fields-helpers";
import { closeStudents } from "../task/solve-submit-helpers";
import { Answer, gatewayAnswer } from "../robustness/data-loading-helpers";
import {
  askToDelete,
  answerWith,
  classPath,
  classStatus,
  confirmButton,
  countDeletes,
  createStoredTasks,
  deletedText,
  deleteFailedText,
  expectNotShown,
  holdAnswer,
  jsonAnswer,
  lessonStatus,
  makeClass,
  makeLesson,
  modal,
  nameOf,
  openClassPage,
  pageOf,
  routeRealClasses,
  toast,
  trigger,
  uniqueName,
  waitForDelete,
} from "./class-actions-helpers";

test.describe("a delete of a class which does not succeed", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test.afterEach(async () => {
    await closeStudents();
  });

  const refusals: [string, Answer][] = [
    ["500", jsonAnswer(500)],
    ["403", jsonAnswer(403)],
    ["404", jsonAnswer(404)],
    [
      "409",
      jsonAnswer(409, { message: "refused by the test", errorCode: "TEST" }),
    ],
    ["502 with a page instead of a message", gatewayAnswer(502)],
  ];

  for (const [name, answer] of refusals) {
    test(`shows only the general error, keeps the page and the class when the server answers ${name}`, async ({
      page,
      baseURL,
      request,
      apiURL,
    }) => {
      const klass = await makeClass(request, apiURL);
      const answered = await answerWith(
        page,
        "DELETE",
        classPath(klass.id),
        answer,
      );
      await openClassPage(page, baseURL!, klass.id);
      await askToDelete(page, klass.id);

      await confirmButton(page).click();

      await expect(toast(page, deleteFailedText)).toBeVisible();
      await expect(modal(page)).toBeHidden();
      await expectNotShown(toast(page, deletedText));
      expect(answered.seen()).toBe(1);
      expect(new URL(page.url()).pathname).toBe(pageOf(klass.id, "detail"));
      await expect(trigger(page, klass.id)).toBeVisible();
      expect(await classStatus(request, apiURL, klass.id)).toBe(200);
      // the class is still in the list
      await page.unroute((url) => url.pathname === classPath(klass.id));
      await routeRealClasses(page, (item) => item.id === klass.id);
      await page.goto(`${baseURL}/class`);
      await expect(nameOf(page, klass.id)).toHaveText(klass.name);
    });
  }

  test("shows the general error and does not leave the page when the network drops", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const klass = await makeClass(request, apiURL);
    await answerWith(page, "DELETE", classPath(klass.id), "abort");
    await openClassPage(page, baseURL!, klass.id);
    await askToDelete(page, klass.id);

    await confirmButton(page).click();

    await expect(toast(page, deleteFailedText)).toBeVisible();
    await expectNotShown(toast(page, deletedText));
    expect(new URL(page.url()).pathname).toBe(pageOf(klass.id, "detail"));
    expect(await classStatus(request, apiURL, klass.id)).toBe(200);
  });

  test("deletes the class at the next try after a failed one", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const klass = await makeClass(request, apiURL);
    await answerWith(page, "DELETE", classPath(klass.id), jsonAnswer(500), 1);
    await openClassPage(page, baseURL!, klass.id);
    await askToDelete(page, klass.id);
    await confirmButton(page).click();
    await expect(toast(page, deleteFailedText)).toBeVisible();

    await askToDelete(page, klass.id);
    const deleted = waitForDelete(page, klass.id);
    await confirmButton(page).click();

    expect((await deleted).status()).toBe(200);
    await expect(toast(page, deletedText)).toBeVisible();
    await page.waitForURL(`${baseURL}/class`);
    expect(await classStatus(request, apiURL, klass.id)).toBe(404);
  });

  test("signs the user out when the login is refused", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const klass = await makeClass(request, apiURL);
    // the sign-out page would send the browser on to the identity provider
    await page.route("**/logout*", (route) =>
      route.fulfill({ contentType: "text/html", body: "<html></html>" }),
    );
    await answerWith(page, "DELETE", classPath(klass.id), jsonAnswer(401));
    await openClassPage(page, baseURL!, klass.id);
    await askToDelete(page, klass.id);

    await confirmButton(page).click();

    await page.waitForURL((url) => url.pathname === "/logout");
    await expectNotShown(toast(page, deleteFailedText));
    await expectNotShown(toast(page, deletedText));
    expect(await classStatus(request, apiURL, klass.id)).toBe(200);
  });

  test("shows the general error when the answer has no class in it, although the class is gone (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const klass = await makeClass(request, apiURL);
    // the server did delete the class, then the answer is cut down to nothing
    await page.route(
      (url) => url.pathname === classPath(klass.id),
      async (route) => {
        if (route.request().method() !== "DELETE") {
          return route.fallback();
        }
        const response = await route.fetch();
        expect(response.status()).toBe(200);
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: "null",
        });
      },
    );
    await openClassPage(page, baseURL!, klass.id);
    await askToDelete(page, klass.id);

    await confirmButton(page).click();

    await expect(toast(page, deleteFailedText)).toBeVisible();
    await expectNotShown(toast(page, deletedText));
    expect(new URL(page.url()).pathname).toBe(pageOf(klass.id, "detail"));
    expect(await classStatus(request, apiURL, klass.id)).toBe(404);
  });

  test("shows the general error when the server answers without any content", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const klass = await makeClass(request, apiURL);
    await page.route(
      (url) => url.pathname === classPath(klass.id),
      (route) => {
        if (route.request().method() !== "DELETE") {
          return route.fallback();
        }

        return route.fulfill({
          status: 204,
          headers: { "Access-Control-Allow-Origin": "*" },
        });
      },
    );
    await openClassPage(page, baseURL!, klass.id);
    await askToDelete(page, klass.id);

    await confirmButton(page).click();

    await expect(toast(page, deleteFailedText)).toBeVisible();
    await expectNotShown(toast(page, deletedText));
    expect(new URL(page.url()).pathname).toBe(pageOf(klass.id, "detail"));
    expect(await classStatus(request, apiURL, klass.id)).toBe(200);
  });

  test("deletes a class which has a lesson and takes the lesson along without a word of warning (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const klass = await makeClass(request, apiURL);
    const lesson = await makeLesson(request, apiURL, klass.id);
    await routeRealClasses(page, (item) => item.id === klass.id);
    await openClassPage(page, baseURL!, klass.id, "session");
    await askToDelete(page, klass.id);

    const answered = waitForDelete(page, klass.id);
    await confirmButton(page).click();

    // the delete is not refused because of the lesson
    expect((await answered).status()).toBe(200);
    await expect(toast(page, deletedText)).toBeVisible();
    await expectNotShown(toast(page, deleteFailedText));
    await page.waitForURL(`${baseURL}/class`);
    await expect(page.getByTestId("class-list")).toBeVisible();
    await expect(nameOf(page, klass.id)).toHaveCount(0);
    expect(await classStatus(request, apiURL, klass.id)).toBe(404);
    expect(await lessonStatus(request, apiURL, lesson)).toBe(404);
  });

  test("deletes a class whose lesson an anonymous student has joined", async ({
    browser,
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const klass = await makeClass(request, apiURL);
    const [taskId] = await createStoredTasks(request, apiURL, [
      `actions task ${uniqueName()}`,
    ]);
    const lesson = await makeLesson(request, apiURL, klass.id, undefined, [
      taskId,
    ]);
    await joinLessonAsStudent(browser, page, baseURL!, lesson);
    await openClassPage(page, baseURL!, klass.id);
    await askToDelete(page, klass.id);

    const answered = waitForDelete(page, klass.id);
    await confirmButton(page).click();

    expect((await answered).status()).toBe(200);
    await expect(toast(page, deletedText)).toBeVisible();
    await page.waitForURL(`${baseURL}/class`);
    expect(await classStatus(request, apiURL, klass.id)).toBe(404);
    expect(await lessonStatus(request, apiURL, lesson)).toBe(404);
  });

  test("sends a second request when the delete is confirmed again while the first is still on its way (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const klass = await makeClass(request, apiURL);
    const deletes = countDeletes(page, klass.id);
    const held = await holdAnswer(page, "DELETE", classPath(klass.id));
    await openClassPage(page, baseURL!, klass.id);
    await askToDelete(page, klass.id);
    await confirmButton(page).click();
    await expect(modal(page)).toBeHidden();
    await expect.poll(() => held.seen()).toBe(1);

    // the menu is still there and offers a second delete while the first is on its way
    await askToDelete(page, klass.id);
    await confirmButton(page).click();
    await expect(modal(page)).toBeHidden();
    await expect.poll(() => held.seen()).toBe(2);
    held.release();

    await page.waitForURL(`${baseURL}/class`);
    // both requests left the page; the second one finds no class any more
    await expect.poll(() => deletes.count).toBe(2);
    await expect(toast(page, deletedText).first()).toBeVisible();
    expect(await classStatus(request, apiURL, klass.id)).toBe(404);
  });

  test("still lists the class when Back leads to the list after a refused delete", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const klass = await makeClass(request, apiURL);
    await routeRealClasses(page, (item) => item.id === klass.id);
    await answerWith(page, "DELETE", classPath(klass.id), jsonAnswer(500));
    await page.goto(`${baseURL}/class`);
    await expect(nameOf(page, klass.id)).toBeVisible();
    await nameOf(page, klass.id).click();
    await expect(trigger(page, klass.id)).toBeVisible();
    await askToDelete(page, klass.id);

    await confirmButton(page).click();
    await expect(toast(page, deleteFailedText)).toBeVisible();
    await page.goBack();

    await page.waitForURL(`${baseURL}/class`);
    await expect(nameOf(page, klass.id)).toHaveText(klass.name);
  });
});
