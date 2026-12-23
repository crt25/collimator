import { Request } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { SessionFormFieldsPageModel } from "./session-form-fields-page-model";
import {
  countRequests,
  createStoredClass,
  createStoredLesson,
  createStoredTasks,
  descriptionRequired,
  expectKnownDefect,
  openDetailForm,
  saveError,
  saveSuccess,
  StoredLesson,
  titleRequired,
  titleTooLong,
  unique,
} from "./session-form-fields-helpers";

test.describe("/class/{id}/session/{id}/detail form fields", () => {
  let form: SessionFormFieldsPageModel;
  let classId: number;
  let taskIds: number[];
  let taskTitles: string[];
  let lesson: StoredLesson;

  const patchPath = (): string =>
    `/api/v0/classes/${classId}/sessions/${lesson.sessionId}`;

  const isPatch = (request: Request): boolean =>
    request.method() === "PATCH" &&
    new URL(request.url()).pathname === patchPath();

  test.beforeEach(async ({ context, request, apiURL }) => {
    await useAdminUser(context);
    classId = await createStoredClass(request, apiURL, unique("detail"));
    taskTitles = [
      unique("detail task a"),
      unique("detail task b"),
      unique("detail task c"),
    ];
    taskIds = await createStoredTasks(request, apiURL, taskTitles);
  });

  const open = async (
    page: Parameters<typeof openDetailForm>[0],
    baseURL: string,
    request: Parameters<typeof createStoredLesson>[0],
    apiURL: string,
    options: Partial<Parameters<typeof createStoredLesson>[2]> = {},
  ): Promise<void> => {
    lesson = await createStoredLesson(request, apiURL, {
      classId,
      title: unique("detail lesson"),
      description: "A stored lesson description.",
      taskIds: [taskIds[0], taskIds[1]],
      isAnonymous: true,
      ...options,
    });
    form = await openDetailForm(page, baseURL, lesson);
  };

  test("fills the form with the stored anonymous lesson", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await open(page, baseURL!, request, apiURL);

    await expect(form.inputs.title).toHaveValue(lesson.title);
    await expect(form.inputs.description).toHaveValue(lesson.description);
    await expect(form.sharingTypeText).toHaveText("Anonymous");
    await expect(form.selectedItems).toHaveCount(2);
    await expect
      .poll(() => form.getSelectedTaskIds())
      .toEqual([taskIds[0], taskIds[1]]);
    await expect(form.submitButton).toBeDisabled();
    await expect(form.submitButton).toHaveValue("Save Lesson");
    await expect(form.allBadges).toHaveCount(0);
  });

  test("fills the form with the stored private lesson", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await open(page, baseURL!, request, apiURL, { isAnonymous: false });

    await expect(form.sharingTypeText).toHaveText("Private");
    await expect(form.inputs.title).toHaveValue(lesson.title);
    await expect(form.allBadges).toHaveCount(0);
  });

  test("lists the tasks in the order of the stored lesson", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await open(page, baseURL!, request, apiURL, {
      taskIds: [taskIds[2], taskIds[0], taskIds[1]],
    });

    await expect(form.selectedItems).toHaveCount(3);
    await expect
      .poll(() => form.getSelectedTaskIds())
      .toEqual([taskIds[2], taskIds[0], taskIds[1]]);
  });

  test("marks only the edited field as edited", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await open(page, baseURL!, request, apiURL);

    await form.inputs.title.fill(`${lesson.title} changed`);

    await expect(form.badge("title")).toBeVisible();
    await expect(form.badge("description")).toHaveCount(0);
    await expect(form.badge("sharingType")).toHaveCount(0);
    await expect(form.badge("tasks")).toHaveCount(0);
    await expect(form.submitButton).toBeEnabled();

    await form.inputs.description.fill("Another description.");

    await expect(form.badge("description")).toBeVisible();
    await expect(form.badge("title")).toBeVisible();
    await expect(form.allBadges).toHaveCount(2);
  });

  test("removes the badge and disables submit when the stored value is typed again", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await open(page, baseURL!, request, apiURL);
    await form.inputs.title.fill(`${lesson.title} changed`);
    await expect(form.badge("title")).toBeVisible();

    await form.inputs.title.fill(lesson.title);

    await expect(form.allBadges).toHaveCount(0);
    await expect(form.submitButton).toBeDisabled();
  });

  test("marks the sharing type as edited and clears the mark when it is changed back", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await open(page, baseURL!, request, apiURL);

    await form.setSessionSharingType(false);

    await expect(form.sharingTypeText).toHaveText("Private");
    await expect(form.badge("sharingType")).toBeVisible();
    await expect(form.allBadges).toHaveCount(1);
    await expect(form.submitButton).toBeEnabled();

    await form.setSessionSharingType(true);

    await expect(form.sharingTypeText).toHaveText("Anonymous");
    await expect(form.allBadges).toHaveCount(0);
    await expect(form.submitButton).toBeDisabled();
  });

  test("enables submit without a badge when a task is added", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await open(page, baseURL!, request, apiURL);

    await form.setTask(taskIds[2].toString());

    await expect(form.selectedItems).toHaveCount(3);
    await expect(form.submitButton).toBeEnabled();
    await expect(form.allBadges).toHaveCount(0);
  });

  test("is clean again after a successful save", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await open(page, baseURL!, request, apiURL);
    const changed = `${lesson.title} changed`;
    await form.inputs.title.fill(changed);
    await expect(form.badge("title")).toBeVisible();

    await form.submitButton.click();

    await expect(page.getByText(saveSuccess)).toBeVisible();
    await expect(form.submitButton).toBeDisabled();
    await expect(form.allBadges).toHaveCount(0);
    await expect(form.inputs.title).toHaveValue(changed);
  });

  test("shows the saved values after a reload", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await open(page, baseURL!, request, apiURL);
    const changed = `${lesson.title} changed`;
    await form.inputs.title.fill(changed);
    await form.inputs.description.fill("A saved description.");
    await form.setSessionSharingType(false);
    await form.submitButton.click();
    await expect(page.getByText(saveSuccess)).toBeVisible();

    await page.reload();

    await expect(form.inputs.title).toHaveValue(changed);
    await expect(form.inputs.description).toHaveValue("A saved description.");
    await expect(form.sharingTypeText).toHaveText("Private");
    await expect(
      page.getByText(changed, { exact: true }).first(),
    ).toBeVisible();
  });

  test("sends the changed values and the added task at the end", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await open(page, baseURL!, request, apiURL);
    await form.inputs.title.fill("changed title");
    await form.inputs.description.fill("changed description");
    await form.setSessionSharingType(false);
    await form.setTask(taskIds[2].toString());
    await expect(form.selectedItems).toHaveCount(3);

    const patch = page.waitForRequest(isPatch);
    await form.submitButton.click();

    expect((await patch).postDataJSON()).toEqual({
      title: "changed title",
      description: "changed description",
      taskIds: [taskIds[0], taskIds[1], taskIds[2]],
      isAnonymous: false,
    });
  });

  test("rejects a cleared title and sends nothing", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await open(page, baseURL!, request, apiURL);
    const patches = countRequests(page, "PATCH", patchPath());
    await form.inputs.title.fill("");

    await form.submitButton.click();

    await expect(form.error(titleRequired)).toBeVisible();
    await expect(form.error(descriptionRequired)).toHaveCount(0);
    await expect(page.getByText(saveSuccess)).toHaveCount(0);
    expect(patches.count).toBe(0);
  });

  // The form allows 60 characters, the backend 200: a lesson stored through
  // the API with a longer title cannot be saved from the form until the title
  // is cut, not even for a change of the description. Undecided.
  test("cannot save a lesson with a title longer than 60 characters until it is cut (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const longTitle = "t".repeat(100);
    await open(page, baseURL!, request, apiURL, { title: longTitle });
    const patches = countRequests(page, "PATCH", patchPath());
    await expect(form.inputs.title).toHaveValue(longTitle);
    await form.inputs.description.fill("Another description.");

    await form.submitButton.click();

    await expect(form.error(titleTooLong)).toBeVisible();
    expect(patches.count).toBe(0);

    await form.inputs.title.fill("t".repeat(60));
    await form.submitButton.click();

    await expect(page.getByText(saveSuccess)).toBeVisible();
    expect(patches.count).toBe(1);
  });

  test("keeps the edits and shows the error when the save fails", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await open(page, baseURL!, request, apiURL);
    await page.route(
      (url) => url.pathname === patchPath(),
      (route) =>
        route.request().method() === "PATCH"
          ? route.fulfill({ status: 500, body: "{}" })
          : route.fallback(),
    );
    const changed = `${lesson.title} changed`;
    await form.inputs.title.fill(changed);

    await form.submitButton.click();

    await expect(page.getByText(saveError)).toBeVisible();
    await expect(form.inputs.title).toHaveValue(changed);
    // known defect: the form is reset to the values which were not saved, so
    // it reads clean (no badge, submit disabled); the task form stays dirty
    await expectKnownDefect(
      expect(form.submitButton).toBeEnabled({ timeout: 1000 }),
    );
  });

  // A task of the lesson which the task list does not contain is not shown, but
  // the form still holds its id and sends it with the next save. Whether the
  // hidden task should be kept or dropped is undecided.
  test("keeps the id of a task the task list lacks in the saved lesson (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await page.route(
      (url) => url.pathname === "/api/v0/tasks",
      async (route) => {
        if (route.request().method() !== "GET") {
          await route.fallback();
          return;
        }
        const response = await route.fetch();
        const tasks = (await response.json()) as { id: number }[];
        await route.fulfill({
          response,
          json: tasks.filter((task) => task.id !== taskIds[1]),
        });
      },
    );
    await open(page, baseURL!, request, apiURL);
    await expect(form.selectedItems).toHaveCount(1);
    await expect.poll(() => form.getSelectedTaskIds()).toEqual([taskIds[0]]);
    await form.inputs.title.fill("changed title");

    const patch = page.waitForRequest(isPatch);
    await form.submitButton.click();

    const sent = (await patch).postDataJSON().taskIds;
    // the list shows one task, the request carries both
    expect(sent).toEqual([taskIds[0], taskIds[1]]);
  });
});
