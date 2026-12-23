import { BrowserContext } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { closeStudents } from "../task/solve-submit-helpers";
import {
  clickRemove,
  dragHandle,
  dragTaskOver,
  isRequestOf,
  joinLessonAsStudent,
  openDetailForm,
  createStoredLesson,
  removeButton,
  rowCursor,
  saveSuccess,
  Setup,
  setupClassAndTasks,
  unique,
} from "./session-task-selection-helpers";

/**
 * No real teacher login exists in the fast mode, so the stored login of the
 * page is changed: another user id, with the role given.
 */
const actAsOtherUser = async (
  context: BrowserContext,
  role: "ADMIN" | "TEACHER",
): Promise<void> => {
  await context.addInitScript((newRole) => {
    const raw = window.localStorage.getItem("authenticationState");
    if (raw) {
      const state = JSON.parse(raw);
      state.role = newRole;
      state.userId = state.userId + 1000;
      window.localStorage.setItem("authenticationState", JSON.stringify(state));
    }
  }, role);
};

test.describe("/class/{id}/session/{id}/detail task list in the editing modes", () => {
  let setup: Setup;
  let [a, b, c]: number[] = [];

  test.beforeEach(async ({ context, request, apiURL }) => {
    await useAdminUser(context);
    setup = await setupClassAndTasks(request, apiURL, "modes", 3);
    [a, b, c] = setup.taskIds;
  });

  test.afterEach(async () => {
    await closeStudents();
  });

  test.describe("a lesson with students", () => {
    test("offers no trash icon for the stored tasks but one for an added task, which can be removed again", async ({
      browser,
      page,
      baseURL,
      request,
      apiURL,
    }) => {
      const lesson = await createStoredLesson(request, apiURL, {
        classId: setup.classId,
        title: unique("restricted lesson"),
        taskIds: [a, b],
        isAnonymous: true,
      });
      await joinLessonAsStudent(browser, page, baseURL!, lesson);
      const form = await openDetailForm(page, baseURL!, lesson);
      await expect(form.selectedItems).toHaveCount(2);

      await expect(removeButton(form, a)).toHaveCount(0);
      await expect(removeButton(form, b)).toHaveCount(0);

      await form.setTask(c.toString());

      await expect(form.selectedItems).toHaveCount(3);
      await expect(removeButton(form, a)).toHaveCount(0);
      await expect(removeButton(form, b)).toHaveCount(0);
      await expect(removeButton(form, c)).toHaveCount(1);

      await clickRemove(page, form, c);

      await expect.poll(() => form.getSelectedTaskIds()).toEqual([a, b]);
      await expect(form.submitButton).toBeDisabled();
    });

    test("reorders the stored tasks and saves the new order", async ({
      browser,
      page,
      baseURL,
      request,
      apiURL,
    }) => {
      const lesson = await createStoredLesson(request, apiURL, {
        classId: setup.classId,
        title: unique("restricted lesson"),
        taskIds: [a, b],
        isAnonymous: true,
      });
      await joinLessonAsStudent(browser, page, baseURL!, lesson);
      const form = await openDetailForm(page, baseURL!, lesson);
      await expect(form.selectedItems).toHaveCount(2);

      await dragTaskOver(page, form, b, a);
      await expect.poll(() => form.getSelectedTaskIds()).toEqual([b, a]);
      const patch = page.waitForRequest(
        isRequestOf(
          "PATCH",
          `/api/v0/classes/${lesson.classId}/sessions/${lesson.sessionId}`,
        ),
      );

      await form.submitButton.click();

      expect((await patch).postDataJSON().taskIds).toEqual([b, a]);
      await expect(page.getByText(saveSuccess)).toBeVisible();

      await page.reload();

      await expect(form.inputs.title).not.toHaveValue("");
      await expect(form.selectedItems).toHaveCount(2);
      await expect.poll(() => form.getSelectedTaskIds()).toEqual([b, a]);
    });

    test("makes an added task permanent once the lesson was saved and reloaded", async ({
      browser,
      page,
      baseURL,
      request,
      apiURL,
    }) => {
      const lesson = await createStoredLesson(request, apiURL, {
        classId: setup.classId,
        title: unique("restricted lesson"),
        taskIds: [a],
        isAnonymous: true,
      });
      await joinLessonAsStudent(browser, page, baseURL!, lesson);
      const form = await openDetailForm(page, baseURL!, lesson);
      await expect(form.selectedItems).toHaveCount(1);
      await form.setTask(b.toString());
      await expect(removeButton(form, b)).toHaveCount(1);

      await form.submitButton.click();

      await expect(page.getByText(saveSuccess)).toBeVisible();
      await expect(form.submitButton).toBeDisabled();

      await page.reload();

      await expect(form.inputs.title).not.toHaveValue("");
      await expect(form.selectedItems).toHaveCount(2);
      await expect.poll(() => form.getSelectedTaskIds()).toEqual([a, b]);
      await expect(removeButton(form, a)).toHaveCount(0);
      await expect(removeButton(form, b)).toHaveCount(0);
    });

    // Right after the save the added task is stored, and students may have seen
    // it: the trash icon is gone at once, before any reload. Undecided whether
    // it should stay until the lesson is opened again.
    test("takes the trash icon from an added task as soon as it is saved (known quirk?)", async ({
      browser,
      page,
      baseURL,
      request,
      apiURL,
    }) => {
      const lesson = await createStoredLesson(request, apiURL, {
        classId: setup.classId,
        title: unique("restricted lesson"),
        taskIds: [a],
        isAnonymous: true,
      });
      await joinLessonAsStudent(browser, page, baseURL!, lesson);
      const form = await openDetailForm(page, baseURL!, lesson);
      await expect(form.selectedItems).toHaveCount(1);
      await form.setTask(b.toString());
      await expect(removeButton(form, b)).toHaveCount(1);

      await form.submitButton.click();

      await expect(page.getByText(saveSuccess)).toBeVisible();
      await expect(form.selectedItems).toHaveCount(2);
      await expect(removeButton(form, b)).toHaveCount(0);
    });

    test("lets an added task be moved before the stored ones", async ({
      browser,
      page,
      baseURL,
      request,
      apiURL,
    }) => {
      const lesson = await createStoredLesson(request, apiURL, {
        classId: setup.classId,
        title: unique("restricted lesson"),
        taskIds: [a, b],
        isAnonymous: true,
      });
      await joinLessonAsStudent(browser, page, baseURL!, lesson);
      const form = await openDetailForm(page, baseURL!, lesson);
      await expect(form.selectedItems).toHaveCount(2);
      await form.setTask(c.toString());
      await expect(form.selectedItems).toHaveCount(3);

      await dragTaskOver(page, form, c, a);

      await expect.poll(() => form.getSelectedTaskIds()).toEqual([c, a, b]);
      await expect(removeButton(form, c)).toHaveCount(1);
    });
  });

  test.describe("a lesson of a class of another teacher", () => {
    test("shows no drag handle and does not reorder but lets the admin remove and add tasks", async ({
      context,
      page,
      baseURL,
      request,
      apiURL,
    }) => {
      const lesson = await createStoredLesson(request, apiURL, {
        classId: setup.classId,
        title: unique("other teacher lesson"),
        taskIds: [a, b],
        isAnonymous: true,
      });
      // the stored login is the admin's: the user id is changed in the page, so
      // that the admin is not the teacher of the class
      await actAsOtherUser(context, "ADMIN");
      const form = await openDetailForm(page, baseURL!, lesson);
      await expect(form.selectedItems).toHaveCount(2);

      await expect(dragHandle(form, a)).toHaveCount(0);
      await expect(dragHandle(form, b)).toHaveCount(0);
      await expect.poll(() => rowCursor(form, a)).toBe("default");

      await dragTaskOver(page, form, b, a);

      await expect.poll(() => form.getSelectedTaskIds()).toEqual([a, b]);
      await expect(form.submitButton).toBeDisabled();

      await form.setTask(c.toString());
      await expect.poll(() => form.getSelectedTaskIds()).toEqual([a, b, c]);
      await clickRemove(page, form, a);

      await expect.poll(() => form.getSelectedTaskIds()).toEqual([b, c]);
      await expect(form.submitButton).toBeEnabled();
    });
  });

  test.describe("a lesson of another teacher shown read-only", () => {
    test("lists the tasks without trash icons, handles, the select, the Create Task button and submit", async ({
      context,
      page,
      baseURL,
      request,
      apiURL,
    }) => {
      const lesson = await createStoredLesson(request, apiURL, {
        classId: setup.classId,
        title: unique("read only lesson"),
        taskIds: [a, b],
        isAnonymous: true,
      });
      await actAsOtherUser(context, "TEACHER");
      const form = await openDetailForm(page, baseURL!, lesson);
      await expect(form.selectedItems).toHaveCount(2);

      await expect.poll(() => form.getSelectedTaskIds()).toEqual([a, b]);
      await expect(form.selectedItem(a)).toContainText(setup.taskTitles[0]);
      await expect(form.selectedItem(b)).toContainText(setup.taskTitles[1]);
      await expect(removeButton(form, a)).toHaveCount(0);
      await expect(removeButton(form, b)).toHaveCount(0);
      await expect(dragHandle(form, a)).toHaveCount(0);
      await expect(form.inputs.addTaskSelect).toHaveCount(0);
      await expect(page.getByTestId("task-create-button")).toHaveCount(0);
      await expect(form.submitButton).toHaveCount(0);
    });
  });
});
