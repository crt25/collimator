import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  jsonAnswer,
  watchStorageRemovals,
  watchTexts,
  focusUntil,
} from "../robustness/data-loading-helpers";
import {
  answerWith,
  blockExternalHosts,
  closeStudents,
  createStoredLesson,
  createUpdateSetup,
  errorToast,
  expectNotShown,
  heading,
  isGetOf,
  joinLessonAsStudent,
  openDetail,
  patchLesson,
  readLesson,
  saveError,
  saveLesson,
  saveSuccess,
  startLesson,
  successToast,
  unique,
  UpdateSetup,
  lessonPath,
} from "./session-update-helpers";

test.describe("/class/{id}/session/{id}/detail failing saves", () => {
  let setup: UpdateSetup;

  test.beforeEach(async ({ context, request, apiURL }) => {
    await useAdminUser(context);
    setup = await createUpdateSetup(request, apiURL, { isAnonymous: false });
  });

  test.afterEach(async () => {
    await closeStudents();
  });

  test("shows the error and no success when the server fails, and stores nothing", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const form = await openDetail(page, baseURL!, setup);
    await answerWith(
      page,
      "PATCH",
      lessonPath(setup.classId, setup.sessionId),
      jsonAnswer(500),
    );
    await form.inputs.title.fill(unique("not saved"));

    await saveLesson(page, form, setup);

    await expect(errorToast(page)).toBeVisible();
    await expectNotShown(successToast(page));
    expect((await readLesson(request, apiURL, setup)).title).toBe(setup.title);
  });

  test("shows the same error when the connection drops during the save", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const form = await openDetail(page, baseURL!, setup);
    await answerWith(
      page,
      "PATCH",
      lessonPath(setup.classId, setup.sessionId),
      "abort",
    );
    await form.inputs.title.fill(unique("not saved"));

    await form.submitButton.click();

    await expect(errorToast(page)).toBeVisible();
    await expectNotShown(successToast(page));
    expect((await readLesson(request, apiURL, setup)).title).toBe(setup.title);
  });

  test("refuses the removal of a task when students joined after the page was opened", async ({
    context,
    page,
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await createStoredLesson(request, apiURL, {
      classId: setup.classId,
      title: unique("late students"),
      taskIds: [setup.allTaskIds[0], setup.allTaskIds[1]],
      isAnonymous: true,
    });
    const form = await openDetail(page, baseURL!, lesson);
    await expect(form.selectedItems).toHaveCount(2);
    await joinLessonAsStudent(
      browser,
      await context.newPage(),
      baseURL!,
      lesson,
    );
    await form.removeTask(setup.allTaskIds[0]);
    await expect(form.selectedItems).toHaveCount(1);

    const response = await saveLesson(page, form, lesson);

    expect(response.status()).toBe(409);
    await expect(errorToast(page)).toBeVisible();
    await expectNotShown(successToast(page));
    expect(
      (await readLesson(request, apiURL, lesson)).tasks.map((task) => task.id),
    ).toEqual([setup.allTaskIds[0], setup.allTaskIds[1]]);
  });

  test("refuses a change of the sharing type when students joined after the page was opened", async ({
    context,
    page,
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await createStoredLesson(request, apiURL, {
      classId: setup.classId,
      title: unique("late students"),
      taskIds: [setup.allTaskIds[0]],
      isAnonymous: true,
    });
    const form = await openDetail(page, baseURL!, lesson);
    await joinLessonAsStudent(
      browser,
      await context.newPage(),
      baseURL!,
      lesson,
    );
    await form.setSessionSharingType(false);

    const response = await saveLesson(page, form, lesson);

    expect(response.status()).toBe(409);
    await expect(errorToast(page)).toBeVisible();
    await expectNotShown(successToast(page));
    expect((await readLesson(request, apiURL, lesson)).isAnonymous).toBe(true);
  });

  test("refuses to save a lesson which has been started", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await startLesson(request, apiURL, setup);
    const form = await openDetail(page, baseURL!, setup);
    await form.inputs.title.fill(unique("not saved"));

    const response = await saveLesson(page, form, setup);

    expect(response.status()).toBe(404);
    await expect(errorToast(page)).toBeVisible();
    await expectNotShown(successToast(page));
    expect((await readLesson(request, apiURL, setup)).title).toBe(setup.title);
  });

  test("signs the user out when the login is no longer accepted during the save", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await blockExternalHosts(page);
    // the watches are in place from the first document on
    const storage = await watchStorageRemovals(page);
    const texts = await watchTexts(page, [saveError, saveSuccess]);
    const form = await openDetail(page, baseURL!, setup);
    await answerWith(
      page,
      "PATCH",
      lessonPath(setup.classId, setup.sessionId),
      jsonAnswer(401),
    );
    await form.inputs.title.fill(unique("not saved"));

    await form.submitButton.click();

    await page.waitForURL(
      (url) => url.pathname.replace(/\/$/, "") === "/login",
    );
    expect(storage.removed()).toEqual(["authenticationState"]);
    expect(texts.shown()).toEqual([]);
    expect((await readLesson(request, apiURL, setup)).title).toBe(setup.title);
  });

  // The form keeps what was loaded: a change made elsewhere while the page is
  // open reaches the heading but not the fields, and the next save writes the
  // old title back. Undecided.
  test("shows a change made elsewhere in the heading but not in the form, and the next save writes the old title back (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const form = await openDetail(page, baseURL!, setup);
    let lessonRequests = 0;
    page.on("request", (request) => {
      if (isGetOf(setup)(request)) {
        lessonRequests++;
      }
    });
    const elsewhere = unique("changed elsewhere");
    await patchLesson(request, apiURL, setup, {
      title: elsewhere,
      description: "A stored lesson description.",
      taskIds: [setup.allTaskIds[0], setup.allTaskIds[1]],
      isAnonymous: false,
    });

    await focusUntil(page, () => lessonRequests > 0);

    await expect(heading(page, elsewhere)).toHaveCount(1);
    await expect(form.inputs.title).toHaveValue(setup.title);
    await form.inputs.description.fill("Another description.");
    await saveLesson(page, form, setup);
    await expect(successToast(page)).toBeVisible();
    const stored = await readLesson(request, apiURL, setup);
    expect(stored.description).toBe("Another description.");
    expect(stored.title).toBe(setup.title);
  });
});
