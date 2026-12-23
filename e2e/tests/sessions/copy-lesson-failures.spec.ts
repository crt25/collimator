import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  apiPath,
  copyErrorText,
  countRequests,
  createStoredClass,
  createStoredLesson,
  deleteLesson,
  expectKnownDefect,
  failAlways,
  failOnce,
  holdRequests,
  isCopyRequest,
  openList,
  readLessons,
  unique,
  waitForCopyResponse,
} from "./copy-lesson-helpers";

test.describe("/class/{id}/session copy dialog: a copy that does not work", () => {
  let targetId: number;
  let sourceId: number;
  let sourceName: string;
  let title: string;
  let lessonId: number;

  test.beforeEach(async ({ context, request, apiURL }) => {
    await useAdminUser(context);
    sourceName = unique("failing source");
    targetId = await createStoredClass(
      request,
      apiURL,
      unique("failing target"),
    );
    sourceId = await createStoredClass(request, apiURL, sourceName);
    title = unique("failing lesson");
    lessonId = (
      await createStoredLesson(request, apiURL, { classId: sourceId, title })
    ).sessionId;
  });

  test("shows the error toast, keeps the dialog and the choices, and copies on the next click", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await failOnce(page, apiPath.copy(targetId), "POST");
    const copy = await openList(page, baseURL!, targetId);
    await copy.open();
    await copy.choose(sourceId, lessonId);

    await copy.confirmButton.click();

    await expect(copy.errorToast).toContainText(copyErrorText);
    await expect(copy.modal).toBeVisible();
    await expect(copy.classSelect.text).toHaveText(sourceName);
    await expect(copy.lessonSelect.text).toHaveText(title);
    await expect(copy.confirmButton).toBeEnabled();
    expect(await readLessons(request, apiURL, targetId)).toEqual([]);
    await expect(copy.successToasts).toHaveCount(0);
    // the button ignores clicks until it has shown the result
    await expect(
      copy.confirmButton.locator("[data-testid$='-icon']"),
    ).toHaveCount(0);

    const responded = waitForCopyResponse(page);
    await copy.confirmButton.click();

    expect((await responded).status()).toBe(201);
    await expect(copy.modal).toBeHidden();
    const stored = await readLessons(request, apiURL, targetId);
    expect(stored.map((lesson) => lesson.title)).toEqual([title]);
    await expect(page.getByTestId(`session-${stored[0].id}-title`)).toHaveText(
      title,
    );
  });

  test("shows the failure state on the button when the copy fails", async ({
    page,
    baseURL,
  }) => {
    await failAlways(page, apiPath.copy(targetId), "POST", 500);
    const copy = await openList(page, baseURL!, targetId);
    await copy.open();
    await copy.choose(sourceId, lessonId);
    const icon = copy.confirmButton.locator("[data-testid$='-icon']");

    await copy.confirmButton.click();

    await expect(copy.errorToast).toContainText(copyErrorText);
    await expect(icon).toBeVisible();
    // known defect: the button reports success although nothing was copied
    await expectKnownDefect(
      expect(icon).toHaveAttribute("data-testid", "failure-icon", {
        timeout: 200,
      }),
    );
  });

  for (const status of [403, 404] as const) {
    test(`shows the same error toast and stays on the list when the copy is answered with ${status}`, async ({
      page,
      baseURL,
      request,
      apiURL,
    }) => {
      await failAlways(page, apiPath.copy(targetId), "POST", status);
      const copy = await openList(page, baseURL!, targetId);
      await copy.open();
      await copy.choose(sourceId, lessonId);

      await copy.confirmButton.click();

      await expect(copy.errorToast).toContainText(copyErrorText);
      await expect(copy.modal).toBeVisible();
      await expect(copy.successToasts).toHaveCount(0);
      await expect(page).toHaveURL(`${baseURL}/class/${targetId}/session`);
      expect(await readLessons(request, apiURL, targetId)).toEqual([]);
    });
  }

  test("shows the error toast when the copy request cannot be sent", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await failAlways(page, apiPath.copy(targetId), "POST", "abort");
    const copy = await openList(page, baseURL!, targetId);
    await copy.open();
    await copy.choose(sourceId, lessonId);

    await copy.confirmButton.click();

    await expect(copy.errorToast).toContainText(copyErrorText);
    await expect(copy.modal).toBeVisible();
    expect(await readLessons(request, apiURL, targetId)).toEqual([]);
  });

  test("shows the error toast when the lesson was deleted after the dialog had loaded it", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const copy = await openList(page, baseURL!, targetId);
    await copy.open();
    await copy.choose(sourceId, lessonId);
    await deleteLesson(request, apiURL, sourceId, lessonId);
    const responded = waitForCopyResponse(page);

    await copy.confirmButton.click();

    expect((await responded).status()).toBe(404);
    await expect(copy.errorToast).toContainText(copyErrorText);
    await expect(copy.modal).toBeVisible();
    await expect(copy.successToasts).toHaveCount(0);
    expect(await readLessons(request, apiURL, targetId)).toEqual([]);
  });

  test("sends one request and disables Copy while the copy is running", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const hold = await holdRequests(page, apiPath.copy(targetId), "POST");
    const requests = countRequests(page, isCopyRequest);
    const copy = await openList(page, baseURL!, targetId);
    await copy.open();
    await copy.choose(sourceId, lessonId);

    await copy.confirmButton.click();

    await expect(copy.confirmButton).toBeDisabled();
    await expect(
      copy.confirmButton.getByTestId("loading-spinner"),
    ).toBeAttached();
    await copy.confirmButton.dispatchEvent("click");
    await copy.confirmButton.dispatchEvent("click");
    await expect.poll(() => hold.held()).toBe(1);
    hold.release();

    await expect(copy.modal).toBeHidden();
    expect(requests.count()).toBe(1);
    expect(await readLessons(request, apiURL, targetId)).toHaveLength(1);
  });

  test("still copies when the dialog is closed while the copy is running (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const hold = await holdRequests(page, apiPath.copy(targetId), "POST");
    const copy = await openList(page, baseURL!, targetId);
    await copy.open();
    await copy.choose(sourceId, lessonId);
    await copy.confirmButton.click();
    await expect.poll(() => hold.held()).toBe(1);

    await copy.cancelButton.click();
    await expect(copy.modal).toBeHidden();
    hold.release();

    await expect
      .poll(async () => (await readLessons(request, apiURL, targetId)).length)
      .toBe(1);
    const [created] = await readLessons(request, apiURL, targetId);
    await expect(page.getByTestId(`session-${created.id}-title`)).toHaveText(
      title,
    );
    await expect(copy.successToast(created.id)).toBeVisible();
    await expect(copy.goToLesson(created.id)).toBeVisible();
    await expect(copy.modal).toBeHidden();
  });
});
