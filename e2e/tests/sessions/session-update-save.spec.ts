import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  breadcrumb,
  browserTitle,
  closeStudents,
  createStoredLesson,
  createUpdateSetup,
  heading,
  isDocumentKept,
  isGetOf,
  isPatchOf,
  joinLessonAsStudent,
  markDocument,
  openDetail,
  readLesson,
  saveLesson,
  saveSuccess,
  successToast,
  toasts,
  unique,
  UpdateSetup,
} from "./session-update-helpers";
import { SessionFormFieldsPageModel } from "./session-form-fields-page-model";
import { SessionListPageModel } from "./session-list-page-model";

test.describe("/class/{id}/session/{id}/detail save", () => {
  let setup: UpdateSetup;

  test.beforeEach(async ({ context, request, apiURL }) => {
    await useAdminUser(context);
    setup = await createUpdateSetup(request, apiURL, { isAnonymous: false });
  });

  test.afterEach(async () => {
    await closeStudents();
  });

  test("sends the title, the description, the task ids and the sharing flag, says so and stores them", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const form = await openDetail(page, baseURL!, setup);
    const title = unique("saved title");
    await form.inputs.title.fill(title);
    await form.inputs.description.fill("A saved description.");
    await form.setTask(setup.allTaskIds[2].toString());
    await expect(form.selectedItems).toHaveCount(3);

    const patch = page.waitForRequest(isPatchOf(setup));
    await form.submitButton.click();

    expect((await patch).postDataJSON()).toEqual({
      title,
      description: "A saved description.",
      taskIds: [setup.allTaskIds[0], setup.allTaskIds[1], setup.allTaskIds[2]],
      isAnonymous: false,
    });
    await expect(successToast(page)).toBeVisible();
    const stored = await readLesson(request, apiURL, setup);
    expect(stored.title).toBe(title);
    expect(stored.description).toBe("A saved description.");
    expect(stored.isAnonymous).toBe(false);
    expect(stored.tasks.map((task) => task.id)).toEqual([
      setup.allTaskIds[0],
      setup.allTaskIds[1],
      setup.allTaskIds[2],
    ]);
  });

  test("sends a private lesson which is made anonymous as anonymous", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const form = await openDetail(page, baseURL!, setup);
    await form.setSessionSharingType(true);

    const patch = page.waitForRequest(isPatchOf(setup));
    await form.submitButton.click();

    expect((await patch).postDataJSON().isAnonymous).toBe(true);
    await expect(successToast(page)).toBeVisible();
    expect((await readLesson(request, apiURL, setup)).isAnonymous).toBe(true);
  });

  test("sends an anonymous lesson which is made private as private", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const anonymous = await createStoredLesson(request, apiURL, {
      classId: setup.classId,
      title: unique("anonymous lesson"),
      taskIds: [setup.allTaskIds[0]],
      isAnonymous: true,
    });
    const form = await openDetail(page, baseURL!, anonymous);
    await form.setSessionSharingType(false);

    const patch = page.waitForRequest(isPatchOf(anonymous));
    await form.submitButton.click();

    expect((await patch).postDataJSON().isAnonymous).toBe(false);
    await expect(successToast(page)).toBeVisible();
    expect((await readLesson(request, apiURL, anonymous)).isAnonymous).toBe(
      false,
    );
  });

  test("keeps the sharing flag of an anonymous lesson when only the title is changed", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const anonymous = await createStoredLesson(request, apiURL, {
      classId: setup.classId,
      title: unique("anonymous lesson"),
      taskIds: [setup.allTaskIds[0]],
      isAnonymous: true,
    });
    const form = await openDetail(page, baseURL!, anonymous);
    await form.inputs.title.fill(`${anonymous.title} changed`);

    const patch = page.waitForRequest(isPatchOf(anonymous));
    await form.submitButton.click();

    expect((await patch).postDataJSON().isAnonymous).toBe(true);
    await expect(successToast(page)).toBeVisible();
    expect((await readLesson(request, apiURL, anonymous)).isAnonymous).toBe(
      true,
    );
  });

  test("shows the new title in the heading, the browser title and the breadcrumb without loading the page again", async ({
    page,
    baseURL,
  }) => {
    const form = await openDetail(page, baseURL!, setup);
    await markDocument(page);
    const title = unique("renamed lesson");
    await form.inputs.title.fill(title);

    await saveLesson(page, form, setup);

    await expect(successToast(page)).toBeVisible();
    await expect(heading(page, title)).toHaveCount(1);
    await expect(heading(page, setup.title)).toHaveCount(0);
    await expect(page).toHaveTitle(browserTitle(title));
    await expect(breadcrumb(page).getByRole("listitem").last()).toHaveText(
      title,
    );
    expect(await isDocumentKept(page)).toBe(true);
  });

  test("asks for the lesson again after a save and shows the tasks the lesson stores", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const form = await openDetail(page, baseURL!, setup);
    const requests: string[] = [];
    page.on("request", (candidate) => {
      if (isPatchOf(setup)(candidate)) {
        requests.push("PATCH");
      } else if (isGetOf(setup)(candidate)) {
        requests.push("GET");
      }
    });
    await form.removeTask(setup.allTaskIds[0]);
    await form.setTask(setup.allTaskIds[2].toString());
    await expect(form.selectedItems).toHaveCount(2);

    await saveLesson(page, form, setup);

    await expect(successToast(page)).toBeVisible();
    await expect.poll(() => requests).toEqual(["PATCH", "GET"]);
    await expect
      .poll(() => form.getSelectedTaskIds())
      .toEqual([setup.allTaskIds[1], setup.allTaskIds[2]]);
    expect(
      (await readLesson(request, apiURL, setup)).tasks.map((task) => task.id),
    ).toEqual([setup.allTaskIds[1], setup.allTaskIds[2]]);
  });

  test("shows the new title in the list of the lessons reached from the breadcrumb, without loading the page again", async ({
    page,
    baseURL,
  }) => {
    // the list is read first, so that it is in the cache of the page
    await page.goto(`${baseURL}/class/${setup.classId}/session`);
    const list = await SessionListPageModel.create(page);
    await expect(list.getTitle(setup.sessionId)).toHaveText(setup.title);
    await markDocument(page);
    await list.editItem(setup.sessionId);
    await page.getByTestId("session-lesson-details-tab").click();
    const form = await SessionFormFieldsPageModel.create(page);
    await expect(form.inputs.title).toHaveValue(setup.title);
    const title = unique("renamed lesson");
    await form.inputs.title.fill(title);
    await saveLesson(page, form, setup);
    await expect(successToast(page)).toBeVisible();

    await breadcrumb(page).getByRole("link", { name: "Lessons" }).click();

    const reached = await SessionListPageModel.create(page);
    await expect(reached.getTitle(setup.sessionId)).toHaveText(title);
    expect(await isDocumentKept(page)).toBe(true);
  });

  test("makes a task which was added to a lesson with students fixed once it is saved", async ({
    page,
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await createStoredLesson(request, apiURL, {
      classId: setup.classId,
      title: unique("students lesson"),
      taskIds: [setup.allTaskIds[0]],
      isAnonymous: true,
    });
    await joinLessonAsStudent(browser, page, baseURL!, lesson);
    const form = await openDetail(page, baseURL!, lesson);
    await form.setTask(setup.allTaskIds[2].toString());
    const added = form.selectedItem(setup.allTaskIds[2]);
    await expect(added.getByTestId("remove-task")).toBeVisible();

    await saveLesson(page, form, lesson);

    await expect(successToast(page)).toBeVisible();
    await expect(added.getByTestId("remove-task")).toHaveCount(0);
    await expect(
      form.selectedItem(setup.allTaskIds[0]).getByTestId("remove-task"),
    ).toHaveCount(0);
    expect(
      (await readLesson(request, apiURL, lesson)).tasks.map((task) => task.id),
    ).toEqual([setup.allTaskIds[0], setup.allTaskIds[2]]);
  });

  test("shows one toast when the lesson is saved twice in a row", async ({
    page,
    baseURL,
  }) => {
    const form = await openDetail(page, baseURL!, setup);
    await form.inputs.title.fill(unique("first title"));
    await saveLesson(page, form, setup);
    await expect(toasts(page, saveSuccess)).toHaveCount(1);
    const first = Date.now();
    await form.inputs.title.fill(unique("second title"));
    await expect(form.submitButton).toBeEnabled();

    await saveLesson(page, form, setup);

    await expect(successToast(page).first()).toBeVisible();
    // the second answer came while the first toast was still on show
    expect(Date.now() - first).toBeLessThan(2400);
    await expect(toasts(page, saveSuccess)).toHaveCount(1);
  });
});
