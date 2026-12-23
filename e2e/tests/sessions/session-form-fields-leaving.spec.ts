import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { SessionFormFieldsPageModel } from "./session-form-fields-page-model";
import {
  createStoredClass,
  createStoredLesson,
  createStoredTasks,
  expectKnownDefect,
  openCreateForm,
  openDetailForm,
  saveSuccess,
  StoredLesson,
  unique,
} from "./session-form-fields-helpers";

test.describe("leaving the lesson form", () => {
  let classId: number;
  let taskIds: number[];

  test.beforeEach(async ({ context, request, apiURL }) => {
    await useAdminUser(context);
    classId = await createStoredClass(request, apiURL, unique("leaving"));
    taskIds = await createStoredTasks(request, apiURL, [
      unique("leaving task"),
    ]);
  });

  test.describe("/class/{id}/session/create", () => {
    let form: SessionFormFieldsPageModel;

    test.beforeEach(async ({ page, baseURL }) => {
      form = await openCreateForm(page, baseURL!, classId);
    });

    test("asks before leaving a dirty form through a link and stays on the page", async ({
      page,
      baseURL,
    }) => {
      await form.inputs.title.fill("unsaved");

      await page.getByRole("tab", { name: "Lessons" }).click();

      await expect(form.confirmationModal).toBeVisible();
      await expect(form.confirmationModal).toContainText(
        "Attention: you may lose your work!",
      );
      await expect(page).toHaveURL(
        `${baseURL}/class/${classId}/session/create`,
      );
      await expect(form.inputs.title).toHaveValue("unsaved");
    });

    test("keeps the edits when the question is cancelled", async ({
      page,
      baseURL,
    }) => {
      await form.inputs.title.fill("unsaved");
      await page.getByRole("tab", { name: "Lessons" }).click();
      await expect(form.confirmationModal).toBeVisible();

      await form.cancel();

      await expect(page).toHaveURL(
        `${baseURL}/class/${classId}/session/create`,
      );
      await expect(form.inputs.title).toHaveValue("unsaved");
      await expect(form.submitButton).toBeEnabled();
    });

    test("goes to the target of the link when the question is confirmed", async ({
      page,
      baseURL,
    }) => {
      await form.inputs.title.fill("unsaved");
      await page.getByRole("tab", { name: "Lessons" }).click();
      await expect(form.confirmationModal).toBeVisible();

      await form.confirm();

      await expect(page).toHaveURL(`${baseURL}/class/${classId}/session`);
    });

    test("leaves a clean form without a question", async ({
      page,
      baseURL,
    }) => {
      await page.getByRole("tab", { name: "Lessons" }).click();

      await expect(page).toHaveURL(`${baseURL}/class/${classId}/session`);
      await expect(form.confirmationModal).toHaveCount(0);
    });

    test("asks when only a task was added", async ({ page, baseURL }) => {
      await form.setTask(taskIds[0].toString());
      await expect(form.selectedItems).toHaveCount(1);

      await page.getByRole("tab", { name: "Lessons" }).click();

      await expect(form.confirmationModal).toBeVisible();
      await expect(page).toHaveURL(
        `${baseURL}/class/${classId}/session/create`,
      );
    });
  });

  test.describe("/class/{id}/session/{id}/detail", () => {
    let form: SessionFormFieldsPageModel;
    let lesson: StoredLesson;

    test.beforeEach(async ({ page, baseURL, request, apiURL }) => {
      lesson = await createStoredLesson(request, apiURL, {
        classId,
        title: unique("leaving lesson"),
        taskIds,
      });
      form = await openDetailForm(page, baseURL!, lesson);
    });

    test("asks before leaving through a link; cancel keeps the edit and confirm leaves", async ({
      page,
      baseURL,
    }) => {
      const detail = `${baseURL}/class/${classId}/session/${lesson.sessionId}/detail`;
      await form.inputs.title.fill("unsaved");
      await page.getByRole("link", { name: "Lessons", exact: true }).click();
      await expect(form.confirmationModal).toBeVisible();

      await form.cancel();

      await expect(page).toHaveURL(detail);
      await expect(form.inputs.title).toHaveValue("unsaved");

      await page.getByRole("link", { name: "Lessons", exact: true }).click();
      await expect(form.confirmationModal).toBeVisible();
      await form.confirm();

      await expect(page).toHaveURL(`${baseURL}/class/${classId}/session`);
    });

    test("leaves without a question after the changes were saved", async ({
      page,
      baseURL,
    }) => {
      await form.inputs.title.fill(`${lesson.title} changed`);
      await form.submitButton.click();
      await expect(page.getByText(saveSuccess)).toBeVisible();
      await expect(form.submitButton).toBeDisabled();

      await page.getByRole("link", { name: "Lessons", exact: true }).click();

      await expect(page).toHaveURL(`${baseURL}/class/${classId}/session`);
      await expect(form.confirmationModal).toHaveCount(0);
    });

    test("leaves without a question when a change was put back", async ({
      page,
      baseURL,
    }) => {
      await form.inputs.title.fill(`${lesson.title} changed`);
      await form.inputs.title.fill(lesson.title);
      await expect(form.submitButton).toBeDisabled();

      await page.getByRole("link", { name: "Lessons", exact: true }).click();

      await expect(page).toHaveURL(`${baseURL}/class/${classId}/session`);
      await expect(form.confirmationModal).toHaveCount(0);
    });

    test("asks before the back button leaves a dirty form", async ({
      page,
      baseURL,
    }) => {
      const detail = `${baseURL}/class/${classId}/session/${lesson.sessionId}/detail`;
      await expect(page).toHaveURL(detail);
      await form.inputs.title.fill("unsaved");

      await page.goBack();

      await expect(form.confirmationModal).toBeVisible();
      await form.cancel();
      await expect(form.inputs.title).toHaveValue("unsaved");
      // known defect: the address bar shows the lesson list, not the form
      await expectKnownDefect(
        expect(page).toHaveURL(detail, { timeout: 1000 }),
      );
    });
  });
});
