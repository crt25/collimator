import { useAdminUser } from "../../authentication-helpers";
import { closeStudents } from "../task/solve-submit-helpers";
import { expect, test } from "../../helpers";
import {
  createStoredClass,
  createStoredLesson,
  createStoredTasks,
  joinLessonAsStudent,
  openDetailForm,
  saveSuccess,
  StoredLesson,
  unique,
} from "./session-form-fields-helpers";

test.describe("/class/{id}/session/{id}/detail editing modes", () => {
  let classId: number;
  let taskIds: number[];
  let lesson: StoredLesson;

  test.beforeEach(async ({ context, request, apiURL }) => {
    await useAdminUser(context);
    classId = await createStoredClass(request, apiURL, unique("modes"));
    taskIds = await createStoredTasks(request, apiURL, [
      unique("modes task a"),
      unique("modes task b"),
    ]);
    lesson = await createStoredLesson(request, apiURL, {
      classId,
      title: unique("modes lesson"),
      taskIds: [taskIds[0]],
      isAnonymous: true,
    });
  });

  test.afterEach(async () => {
    await closeStudents();
  });

  test("fixes the sharing type and the stored tasks of a lesson with students but keeps the texts and new tasks editable", async ({
    browser,
    page,
    baseURL,
  }) => {
    await joinLessonAsStudent(browser, page, baseURL!, lesson);
    const form = await openDetailForm(page, baseURL!, lesson);

    await expect(page.getByText("Lesson is locked")).toBeVisible();
    await expect(form.sharingTypeTrigger).toBeDisabled();
    await expect(form.inputs.title).toBeEnabled();
    await expect(form.inputs.description).toBeEnabled();
    await expect(form.inputs.addTaskSelect).toBeVisible();
    // the stored task cannot be removed
    await expect(
      form.selectedItem(taskIds[0]).getByTestId("remove-task"),
    ).toHaveCount(0);

    await form.setTask(taskIds[1].toString());

    await expect(form.selectedItems).toHaveCount(2);
    // a task added now can be removed again
    await expect(
      form.selectedItem(taskIds[1]).getByTestId("remove-task"),
    ).toBeVisible();
    await form.inputs.title.fill("a title for students");
    await expect(form.badge("title")).toBeVisible();

    await form.submitButton.click();

    await expect(page.getByText(saveSuccess)).toBeVisible();
    await expect(form.inputs.title).toHaveValue("a title for students");
  });

  test("shows a lesson of another teacher read-only", async ({
    context,
    page,
    baseURL,
  }) => {
    // the stored login is the admin's: it is changed in the page to a teacher
    // who is not the teacher of the class
    await context.addInitScript(() => {
      const raw = window.localStorage.getItem("authenticationState");
      if (raw) {
        const state = JSON.parse(raw);
        state.role = "TEACHER";
        state.userId = state.userId + 1000;
        window.localStorage.setItem(
          "authenticationState",
          JSON.stringify(state),
        );
      }
    });

    const form = await openDetailForm(page, baseURL!, lesson);

    await expect(page.getByText("View only")).toBeVisible();
    await expect(form.inputs.title).toBeDisabled();
    await expect(form.inputs.description).toBeDisabled();
    await expect(form.sharingTypeTrigger).toBeDisabled();
    await expect(form.inputs.addTaskSelect).toHaveCount(0);
    await expect(form.submitButton).toHaveCount(0);
    await expect(page.getByTestId("task-create-button")).toHaveCount(0);
    await expect(
      form.selectedItem(taskIds[0]).getByTestId("remove-task"),
    ).toHaveCount(0);
  });
});
