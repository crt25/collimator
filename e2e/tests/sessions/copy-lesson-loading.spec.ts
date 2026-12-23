import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  apiPath,
  createStoredClass,
  createStoredLesson,
  failAlways,
  holdRequests,
  openList,
  unique,
} from "./copy-lesson-helpers";

test.describe("/class/{id}/session copy dialog: loading and failures", () => {
  let targetId: number;
  let sourceId: number;
  let sourceName: string;
  let lessonTitle: string;
  let lessonId: number;

  test.beforeEach(async ({ context, request, apiURL }) => {
    await useAdminUser(context);
    sourceName = unique("loading source");
    targetId = await createStoredClass(
      request,
      apiURL,
      unique("loading target"),
    );
    sourceId = await createStoredClass(request, apiURL, sourceName);
    lessonTitle = unique("loading lesson");
    lessonId = (
      await createStoredLesson(request, apiURL, {
        classId: sourceId,
        title: lessonTitle,
      })
    ).sessionId;
  });

  test("says that there are no classes and offers no selects when the class list is empty", async ({
    page,
    baseURL,
  }) => {
    await page.route(
      (url) => url.pathname === apiPath.classes,
      (route) =>
        route.request().method() === "GET"
          ? route.fulfill({
              status: 200,
              contentType: "application/json",
              body: "[]",
            })
          : route.fallback(),
    );
    const copy = await openList(page, baseURL!, targetId);

    await copy.open();

    await expect(copy.noClasses).toBeVisible();
    await expect(copy.classSelect.root).toHaveCount(0);
    await expect(copy.lessonSelect.root).toHaveCount(0);
    await expect(copy.confirmButton).toBeDisabled();
    await expect(copy.cancelButton).toBeEnabled();
  });

  test("disables the class select and shows Loading while the class list loads", async ({
    page,
    baseURL,
  }) => {
    const hold = await holdRequests(page, apiPath.classes, "GET");
    const copy = await openList(page, baseURL!, targetId);

    await copy.open();

    await expect(copy.classSelect.text).toHaveText("Loading…");
    await expect(copy.classSelect.trigger).toBeDisabled();
    await expect(copy.noClasses).toHaveCount(0);
    await expect.poll(() => hold.held()).toBeGreaterThan(0);

    hold.release();

    await expect(copy.classSelect.text).toHaveText("Select a class");
    await expect(copy.classSelect.trigger).toBeEnabled();
  });

  test("disables the lesson select and shows Loading while the lessons of the chosen class load", async ({
    page,
    baseURL,
  }) => {
    const hold = await holdRequests(page, apiPath.lessons(sourceId), "GET");
    const copy = await openList(page, baseURL!, targetId);
    await copy.open();

    await copy.classSelect.choose(sourceId);

    await expect(copy.lessonSelect.text).toHaveText("Loading…");
    await expect(copy.lessonSelect.trigger).toBeDisabled();
    await expect(copy.noLessons).toHaveCount(0);
    await expect(copy.confirmButton).toBeDisabled();

    hold.release();

    await expect(copy.lessonSelect.text).toHaveText("Select a lesson");
    await expect(copy.lessonSelect.trigger).toBeEnabled();
    await expect
      .poll(() => copy.lessonSelect.ids())
      .toEqual([lessonId.toString()]);
  });

  test("shows the network text and no selects when the class list fails, and Cancel closes", async ({
    page,
    baseURL,
  }) => {
    await failAlways(page, apiPath.classes, "GET", 500);
    const copy = await openList(page, baseURL!, targetId);

    await copy.open();

    await expect(copy.networkError).toBeVisible();
    await expect(copy.classSelect.root).toHaveCount(0);
    await expect(copy.lessonSelect.root).toHaveCount(0);
    await expect(copy.description).toHaveCount(0);
    await expect(copy.confirmButton).toBeDisabled();

    await copy.cancelButton.click();

    await expect(copy.modal).toBeHidden();
  });

  test("replaces the form by the network text when the lessons of the chosen class fail", async ({
    page,
    baseURL,
  }) => {
    await failAlways(page, apiPath.lessons(sourceId), "GET", 500);
    const copy = await openList(page, baseURL!, targetId);
    await copy.open();

    await copy.classSelect.choose(sourceId);

    await expect(copy.networkError).toBeVisible();
    await expect(copy.classSelect.root).toHaveCount(0);
    await expect(copy.lessonSelect.root).toHaveCount(0);
    await expect(copy.confirmButton).toBeDisabled();
  });

  test("gives an empty form that works again after a failed lesson list, Cancel and reopening", async ({
    page,
    baseURL,
  }) => {
    await failAlways(page, apiPath.lessons(sourceId), "GET", 500);
    const copy = await openList(page, baseURL!, targetId);
    await copy.open();
    await copy.classSelect.choose(sourceId);
    await expect(copy.networkError).toBeVisible();
    await page.unrouteAll({ behavior: "ignoreErrors" });

    await copy.cancelButton.click();
    await expect(copy.modal).toBeHidden();
    await copy.open();

    await expect(copy.networkError).toHaveCount(0);
    await expect(copy.classSelect.text).toHaveText("Select a class");
    await expect(copy.lessonSelect.text).toHaveText("Select a lesson");
    await expect(copy.lessonSelect.trigger).toBeDisabled();
    await copy.classSelect.choose(sourceId);
    await expect
      .poll(() => copy.lessonSelect.ids())
      .toEqual([lessonId.toString()]);
    await expect(copy.lessonSelect.trigger).toBeEnabled();
  });
});
