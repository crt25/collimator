import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { closeStudents } from "../task/solve-submit-helpers";
import { expectNotShown, failRequests } from "../task/task-form-submit-helpers";
import {
  askToDelete,
  confirmButton,
  countDeletes,
  createActionsSetup,
  deletedText,
  deleteFailedText,
  deleteThroughApi,
  lessonPath,
  lessonStatus,
  listPath,
  modal,
  openLessonPage,
  pagePath,
  startLesson,
  titleCells,
  toast,
  trigger,
  waitForDelete,
} from "./session-actions-helpers";
import { joinLessonAsStudent } from "./session-form-fields-helpers";

test.describe("a delete of a lesson which does not succeed", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test.afterEach(async () => {
    await closeStudents();
  });

  for (const status of [500, 403]) {
    test(`shows only the general error, keeps the page and the lesson when the server answers ${status}`, async ({
      page,
      baseURL,
      request,
      apiURL,
    }) => {
      const setup = await createActionsSetup(request, apiURL);
      const lesson = setup.lessons[0];
      await failRequests(page, "DELETE", lessonPath(lesson), { status });
      await openLessonPage(page, baseURL!, lesson);
      await askToDelete(page, lesson.sessionId);

      await confirmButton(page).click();

      await expect(toast(page, deleteFailedText)).toBeVisible();
      await expect(modal(page)).toBeHidden();
      await expectNotShown(toast(page, deletedText));
      expect(new URL(page.url()).pathname).toBe(pagePath(lesson, "detail"));
      await expect(trigger(page, lesson.sessionId)).toBeVisible();
      expect(await lessonStatus(request, apiURL, lesson)).toBe(200);
      // the lesson is still in the list of its class
      await page.unroute((url) => url.pathname === lessonPath(lesson));
      await page.goto(`${baseURL}${listPath(setup.classId)}`);
      await expect(titleCells(page)).toHaveText([lesson.title]);
    });
  }

  test("shows the general error and does not leave the page when the network drops", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createActionsSetup(request, apiURL);
    const lesson = setup.lessons[0];
    await failRequests(page, "DELETE", lessonPath(lesson), "abort");
    await openLessonPage(page, baseURL!, lesson);
    await askToDelete(page, lesson.sessionId);

    await confirmButton(page).click();

    await expect(toast(page, deleteFailedText)).toBeVisible();
    await expectNotShown(toast(page, deletedText));
    expect(new URL(page.url()).pathname).toBe(pagePath(lesson, "detail"));
    expect(await lessonStatus(request, apiURL, lesson)).toBe(200);
  });

  test("deletes the lesson at the next try after a failed one", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createActionsSetup(request, apiURL);
    const lesson = setup.lessons[0];
    await failRequests(page, "DELETE", lessonPath(lesson), { status: 500 }, 1);
    await openLessonPage(page, baseURL!, lesson);
    await askToDelete(page, lesson.sessionId);
    await confirmButton(page).click();
    await expect(toast(page, deleteFailedText)).toBeVisible();

    await askToDelete(page, lesson.sessionId);
    const deleted = waitForDelete(page, lesson);
    await confirmButton(page).click();

    expect((await deleted).status()).toBe(200);
    await expect(toast(page, deletedText)).toBeVisible();
    await page.waitForURL(`${baseURL}${listPath(setup.classId)}`);
    expect(await lessonStatus(request, apiURL, lesson)).toBe(404);
  });

  test("signs the user out when the login is refused", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createActionsSetup(request, apiURL);
    const lesson = setup.lessons[0];
    // the sign-out page would send the browser on to the identity provider
    await page.route("**/logout*", (route) =>
      route.fulfill({ contentType: "text/html", body: "<html></html>" }),
    );
    await failRequests(page, "DELETE", lessonPath(lesson), { status: 401 });
    await openLessonPage(page, baseURL!, lesson);
    await askToDelete(page, lesson.sessionId);

    await confirmButton(page).click();

    await page.waitForURL((url) => url.pathname === "/logout");
    await expectNotShown(toast(page, deleteFailedText));
    await expectNotShown(toast(page, deletedText));
    expect(await lessonStatus(request, apiURL, lesson)).toBe(200);
  });

  test("refuses to delete a lesson which was started and shows only the general error", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createActionsSetup(request, apiURL);
    const lesson = setup.lessons[0];
    await startLesson(request, apiURL, lesson);
    await openLessonPage(page, baseURL!, lesson);
    await askToDelete(page, lesson.sessionId);

    const answered = waitForDelete(page, lesson);
    await confirmButton(page).click();

    // the backend answers like for a lesson which does not exist, so the page cannot say why
    expect((await answered).status()).toBe(404);
    await expect(toast(page, deleteFailedText)).toBeVisible();
    await expectNotShown(toast(page, deletedText));
    expect(new URL(page.url()).pathname).toBe(pagePath(lesson, "detail"));
    expect(await lessonStatus(request, apiURL, lesson)).toBe(200);
    await page.goto(`${baseURL}${listPath(setup.classId)}`);
    await expect(titleCells(page)).toHaveText([lesson.title]);
  });

  test("tells that the lesson was deleted when it was already deleted elsewhere, because the backend answers 200 (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createActionsSetup(request, apiURL, [{}, {}]);
    const [lesson, other] = setup.lessons;
    await openLessonPage(page, baseURL!, lesson);
    await deleteThroughApi(request, apiURL, lesson);
    await askToDelete(page, lesson.sessionId);

    const answered = waitForDelete(page, lesson);
    await confirmButton(page).click();

    // the delete of a lesson which is gone is answered like a delete which worked
    expect((await answered).status()).toBe(200);
    await expect(toast(page, deletedText)).toBeVisible();
    await expectNotShown(toast(page, deleteFailedText));
    await page.waitForURL(`${baseURL}${listPath(setup.classId)}`);
    await expect(titleCells(page)).toHaveText([other.title]);
  });

  test("sends a second request when the delete is confirmed again while the first is still on its way (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createActionsSetup(request, apiURL);
    const lesson = setup.lessons[0];
    const deletes = countDeletes(page, lesson);
    let release = (): void => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route(
      (url) => url.pathname === lessonPath(lesson),
      async (route) => {
        if (route.request().method() !== "DELETE") {
          return route.fallback();
        }
        await held;
        try {
          await route.fallback();
        } catch {
          // the page went away while the answer was held
        }
      },
    );
    await openLessonPage(page, baseURL!, lesson);
    await askToDelete(page, lesson.sessionId);
    await confirmButton(page).click();
    await expect(modal(page)).toBeHidden();

    // the menu is still there and offers a second delete while the first is on its way
    await askToDelete(page, lesson.sessionId);
    await confirmButton(page).click();
    await expect(modal(page)).toBeHidden();
    release();

    await expect(toast(page, deletedText).first()).toBeVisible();
    await page.waitForURL(`${baseURL}${listPath(setup.classId)}`);
    // the menu offers a second delete: both requests leave the page
    expect(deletes.count).toBe(2);
    expect(await lessonStatus(request, apiURL, lesson)).toBe(404);
  });

  test("deletes a lesson which an anonymous student has joined", async ({
    browser,
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createActionsSetup(request, apiURL);
    const lesson = setup.lessons[0];
    await joinLessonAsStudent(browser, page, baseURL!, lesson);
    await openLessonPage(page, baseURL!, lesson);
    await askToDelete(page, lesson.sessionId);

    const answered = waitForDelete(page, lesson);
    await confirmButton(page).click();

    const status = (await answered).status();
    expect(status).toBe(200);
    await expect(toast(page, deletedText)).toBeVisible();
    await page.waitForURL(`${baseURL}${listPath(setup.classId)}`);
    expect(await lessonStatus(request, apiURL, lesson)).toBe(404);
  });
});
