import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { SessionFormFieldsPageModel } from "./session-form-fields-page-model";
import {
  createCreateSetup,
  CreateSetup,
  createdText,
  errorToast,
  expectNotShown,
  fillLesson,
  fillUnique,
  lessonsPath,
  openCreateForm,
  openList,
  readLesson,
  readLessons,
  returnAction,
  returnText,
  submitAndRead,
  successToast,
  toasts,
  unique,
  countRequests,
  createStoredClass,
} from "./session-create-helpers";
import { isDocumentKept, markDocument } from "./session-update-helpers";

test.describe("/class/{id}/session/create submit", () => {
  let setup: CreateSetup;
  let form: SessionFormFieldsPageModel;

  test.beforeEach(async ({ context, page, baseURL, request, apiURL }) => {
    await useAdminUser(context);
    setup = await createCreateSetup(request, apiURL);
    form = await openCreateForm(page, baseURL!, setup.classId);
  });

  test("sends the entered title, description, private type and tasks in the order of the list, and stores them", async ({
    page,
    request,
    apiURL,
  }) => {
    const values = await fillUnique(form, {
      anonymous: false,
      taskIds: [setup.taskIds[1], setup.taskIds[0]],
    });

    const sent = await submitAndRead(page, form, setup.classId);

    expect(sent.body).toEqual({
      title: values.title,
      description: values.description,
      isAnonymous: false,
      taskIds: [setup.taskIds[1], setup.taskIds[0]],
    });
    const stored = await readLesson(request, apiURL, setup.classId, sent.id);
    expect(stored.title).toBe(values.title);
    expect(stored.description).toBe(values.description);
    expect(stored.isAnonymous).toBe(false);
  });

  test("sends the anonymous type as anonymous and stores it", async ({
    page,
    request,
    apiURL,
  }) => {
    const values = await fillUnique(form, { anonymous: true });

    const sent = await submitAndRead(page, form, setup.classId);

    expect(sent.body.isAnonymous).toBe(true);
    expect(sent.body.title).toBe(values.title);
    expect(
      (await readLesson(request, apiURL, setup.classId, sent.id)).isAnonymous,
    ).toBe(true);
  });

  test("creates a lesson without tasks (known quirk?)", async ({
    page,
    request,
    apiURL,
  }) => {
    const values = await fillUnique(form, { anonymous: false, taskIds: [] });

    const sent = await submitAndRead(page, form, setup.classId);

    expect(sent.body.taskIds).toEqual([]);
    await expect(successToast(page)).toBeVisible();
    const stored = await readLesson(request, apiURL, setup.classId, sent.id);
    expect(stored.title).toBe(values.title);
    expect(stored.tasks).toEqual([]);
  });

  test("stores the lesson as created, with its tasks in the order of the list after a task was moved to the top", async ({
    page,
    request,
    apiURL,
  }) => {
    await fillLesson(form, {
      title: unique("ordered lesson"),
      description: "A lesson with three tasks.",
      anonymous: true,
      taskIds: setup.taskIds,
    });
    await form.moveTaskToTop(setup.taskIds[2]);
    await expect
      .poll(() => form.getSelectedTaskIds())
      .toEqual([setup.taskIds[2], setup.taskIds[0], setup.taskIds[1]]);

    const sent = await submitAndRead(page, form, setup.classId);

    expect(sent.body.taskIds).toEqual([
      setup.taskIds[2],
      setup.taskIds[0],
      setup.taskIds[1],
    ]);
    const stored = await readLesson(request, apiURL, setup.classId, sent.id);
    expect(stored.status).toBe("CREATED");
    expect(stored.tasks?.map((task) => task.id)).toEqual([
      setup.taskIds[2],
      setup.taskIds[0],
      setup.taskIds[1],
    ]);
  });

  test("says the lesson was created, offers the way back to the list and shows the detail page of the new lesson", async ({
    page,
    baseURL,
  }) => {
    const values = await fillUnique(form, { taskIds: [setup.taskIds[0]] });

    const sent = await submitAndRead(page, form, setup.classId);

    await expect(page).toHaveURL(
      `${baseURL}/class/${setup.classId}/session/${sent.id}/detail`,
    );
    await expect(successToast(page)).toBeVisible();
    await expect(returnAction(page)).toHaveText(returnText);
    await expectNotShown(errorToast(page));
    const detail = await SessionFormFieldsPageModel.create(page);
    await expect(detail.inputs.title).toHaveValue(values.title);
  });

  test("goes to the detail page without asking whether to leave although the form was filled", async ({
    page,
    baseURL,
  }) => {
    await fillUnique(form, { taskIds: [setup.taskIds[0]] });

    const sent = await submitAndRead(page, form, setup.classId);

    await expect(page).toHaveURL(
      `${baseURL}/class/${setup.classId}/session/${sent.id}/detail`,
    );
    await expect(successToast(page)).toBeVisible();
    await expectNotShown(form.confirmationModal);
  });

  test("closes the success message with its close button", async ({ page }) => {
    await fillUnique(form);
    await submitAndRead(page, form, setup.classId);
    const toast = toasts(page, createdText);
    await expect(toast).toHaveCount(1);

    await toast.locator('[data-part="close-trigger"]').click();

    await expect(toast).toHaveCount(0);
  });

  test("opens the list of the lessons of the class from the toast, with the new lesson in it and no question", async ({
    page,
    baseURL,
  }) => {
    const values = await fillUnique(form);
    const sent = await submitAndRead(page, form, setup.classId);

    await returnAction(page).click();

    await expect(page).toHaveURL(`${baseURL}/class/${setup.classId}/session`);
    await expect(page.getByTestId(`session-${sent.id}-title`)).toHaveText(
      values.title,
    );
    await expectNotShown(form.confirmationModal);
  });

  test("creates the lesson for the class of the route and not for another class", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const otherId = await createStoredClass(
      request,
      apiURL,
      unique("other class"),
    );
    const posts = countRequests(page, "POST", lessonsPath(otherId));
    const values = await fillUnique(form);

    const sent = await submitAndRead(page, form, setup.classId);

    expect(
      (await readLessons(request, apiURL, setup.classId)).map(
        (lesson) => lesson.id,
      ),
    ).toEqual([sent.id]);
    expect(await readLessons(request, apiURL, otherId)).toEqual([]);
    expect(posts.count()).toBe(0);
    await expect(page).toHaveURL(
      `${baseURL}/class/${setup.classId}/session/${sent.id}/detail`,
    );
    expect(
      (await readLesson(request, apiURL, setup.classId, sent.id)).title,
    ).toBe(values.title);
  });
});

test.describe("/class/{id}/session/create list refresh", () => {
  test("shows the new lesson in a list which was loaded before, without loading the page again", async ({
    context,
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await useAdminUser(context);
    const setup = await createCreateSetup(request, apiURL);
    const list = await openList(page, baseURL!, setup.classId);
    await expect(page.getByText("There are no lessons yet")).toBeVisible();
    await markDocument(page);
    await list.createItem();
    const form = await SessionFormFieldsPageModel.create(page);
    const values = await fillUnique(form);
    const sent = await submitAndRead(page, form, setup.classId);

    await returnAction(page).click();

    await expect(page.getByTestId(`session-${sent.id}-title`)).toHaveText(
      values.title,
    );
    expect(await isDocumentKept(page)).toBe(true);
  });
});
