import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  addTaskAfterDrag,
  clickRemove,
  dragHandle,
  dragTaskOver,
  isRequestOf,
  lessonCreated,
  openCreateForm,
  openLesson,
  pressAndMove,
  rowCursor,
  saveSuccess,
  Setup,
  setupClassAndTasks,
} from "./session-task-selection-helpers";

test.describe("/class/{id}/session/{id}/detail task order", () => {
  let setup: Setup;
  let [a, b, c, d]: number[] = [];

  test.beforeEach(async ({ context, request, apiURL }) => {
    await useAdminUser(context);
    setup = await setupClassAndTasks(request, apiURL, "order", 4);
    [a, b, c, d] = setup.taskIds;
  });

  test("moves a task down, up and into the middle when it is dropped on another one", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { form } = await openLesson(page, baseURL!, request, apiURL, setup, {
      taskIds: [a, b, c],
    });

    await dragTaskOver(page, form, a, c);
    await expect.poll(() => form.getSelectedTaskIds()).toEqual([b, c, a]);

    await dragTaskOver(page, form, a, b);
    await expect.poll(() => form.getSelectedTaskIds()).toEqual([a, b, c]);

    await dragTaskOver(page, form, b, c);
    await expect.poll(() => form.getSelectedTaskIds()).toEqual([a, c, b]);
  });

  test("lists the tasks in the stored order when the lesson is opened", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { form } = await openLesson(page, baseURL!, request, apiURL, setup, {
      taskIds: [c, a, b],
    });

    await expect.poll(() => form.getSelectedTaskIds()).toEqual([c, a, b]);
    await expect(form.selectedItem(c)).toContainText(setup.taskTitles[2]);
    await expect(form.submitButton).toBeDisabled();
  });

  // The row of a single task is marked disabled for assistive technology (the
  // list switches its sorting off) although the trash icon inside still works.
  // Undecided.
  test("marks the row of a single task as disabled and the rows of two tasks as enabled (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { form } = await openLesson(page, baseURL!, request, apiURL, setup, {
      taskIds: [a],
    });
    await expect(form.selectedItem(a)).toHaveAttribute("aria-disabled", "true");

    await form.setTask(b.toString());

    await expect(form.selectedItems).toHaveCount(2);
    await expect(form.selectedItem(a)).toHaveAttribute(
      "aria-disabled",
      "false",
    );
    await expect(form.selectedItem(b)).toHaveAttribute(
      "aria-disabled",
      "false",
    );
  });

  test("sends the ids in the order of the list and shows the same order after a reload", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { form, lesson } = await openLesson(
      page,
      baseURL!,
      request,
      apiURL,
      setup,
      { taskIds: [a, b, c] },
    );
    await dragTaskOver(page, form, c, a);
    await expect.poll(() => form.getSelectedTaskIds()).toEqual([c, a, b]);
    const patch = page.waitForRequest(
      isRequestOf(
        "PATCH",
        `/api/v0/classes/${lesson.classId}/sessions/${lesson.sessionId}`,
      ),
    );

    await form.submitButton.click();

    expect((await patch).postDataJSON().taskIds).toEqual([c, a, b]);
    await expect(page.getByText(saveSuccess)).toBeVisible();

    await page.reload();

    await expect(form.selectedItems).toHaveCount(3);
    await expect.poll(() => form.getSelectedTaskIds()).toEqual([c, a, b]);
  });

  test("keeps the order of the tasks of a lesson created from the form", async ({
    page,
    baseURL,
  }) => {
    const form = await openCreateForm(page, baseURL!, setup.classId);
    await form.inputs.title.fill("an ordered lesson");
    await form.inputs.description.fill("a description");
    await form.setSessionSharingType(true);
    await form.setTask(b.toString());
    await form.setTask(c.toString());
    await form.setTask(a.toString());
    await expect(form.selectedItems).toHaveCount(3);
    await dragTaskOver(page, form, a, b);
    await expect.poll(() => form.getSelectedTaskIds()).toEqual([a, b, c]);
    const created = page.waitForResponse(
      (response) =>
        response.request().method() === "POST" &&
        new URL(response.url()).pathname ===
          `/api/v0/classes/${setup.classId}/sessions`,
    );

    await form.submitButton.click();

    const lesson = await (await created).json();
    expect((await created).request().postDataJSON().taskIds).toEqual([a, b, c]);
    await expect(page.getByText(lessonCreated)).toBeVisible();

    await page.goto(
      `${baseURL}/class/${setup.classId}/session/${lesson.id}/detail`,
    );

    await expect(form.selectedItems).toHaveCount(3);
    await expect.poll(() => form.getSelectedTaskIds()).toEqual([a, b, c]);
  });

  test("shows the drag handle and the grab cursor only for two or more tasks", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { form } = await openLesson(page, baseURL!, request, apiURL, setup, {
      taskIds: [a],
    });

    await expect(dragHandle(form, a)).toHaveCount(0);
    await expect.poll(() => rowCursor(form, a)).toBe("default");

    await form.setTask(b.toString());

    await expect(form.selectedItems).toHaveCount(2);
    await expect(dragHandle(form, a)).toHaveCount(1);
    await expect(dragHandle(form, b)).toHaveCount(1);
    await expect.poll(() => rowCursor(form, a)).toBe("grab");
    await expect.poll(() => rowCursor(form, b)).toBe("grab");

    await clickRemove(page, form, b);

    await expect(form.selectedItems).toHaveCount(1);
    await expect(dragHandle(form, a)).toHaveCount(0);
    await expect.poll(() => rowCursor(form, a)).toBe("default");
  });

  test("treats a movement of 3 pixels as a click and keeps the trash icon working", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { form } = await openLesson(page, baseURL!, request, apiURL, setup, {
      taskIds: [a, b],
    });

    await pressAndMove(page, form, a, 0, 3);

    await expect.poll(() => form.getSelectedTaskIds()).toEqual([a, b]);
    await expect(form.submitButton).toBeDisabled();

    await clickRemove(page, form, a);

    await expect.poll(() => form.getSelectedTaskIds()).toEqual([b]);
  });

  test("does not move a task sideways and puts a task dragged far below the list last", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { form } = await openLesson(page, baseURL!, request, apiURL, setup, {
      taskIds: [a, b, c],
    });

    await pressAndMove(page, form, a, 250, 0);

    await expect.poll(() => form.getSelectedTaskIds()).toEqual([a, b, c]);
    await expect(form.submitButton).toBeDisabled();

    await pressAndMove(page, form, a, 0, 400);

    await expect.poll(() => form.getSelectedTaskIds()).toEqual([b, c, a]);
    await expect(form.submitButton).toBeEnabled();
  });

  // Dragging works with the pointer only; the rows are focusable buttons but
  // the arrow keys and the space key do not move them. Undecided.
  test("does not reorder with the keyboard although the rows are focusable (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { form } = await openLesson(page, baseURL!, request, apiURL, setup, {
      taskIds: [a, b],
    });
    const row = form.selectedItem(a);
    await expect(row).toHaveAttribute("role", "button");
    await expect(row).toHaveAttribute("tabindex", "0");

    await row.focus();
    await page.keyboard.press("Space");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Space");

    await expect(row).toBeFocused();
    await expect.poll(() => form.getSelectedTaskIds()).toEqual([a, b]);
    await expect(form.submitButton).toBeDisabled();
  });

  test("keeps the custom order when a task is added and another one is removed", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { form } = await openLesson(page, baseURL!, request, apiURL, setup, {
      taskIds: [a, b, c],
    });
    await dragTaskOver(page, form, c, a);
    await expect.poll(() => form.getSelectedTaskIds()).toEqual([c, a, b]);

    await addTaskAfterDrag(page, form, d);

    await expect.poll(() => form.getSelectedTaskIds()).toEqual([c, a, b, d]);

    await clickRemove(page, form, a);

    await expect.poll(() => form.getSelectedTaskIds()).toEqual([c, b, d]);
  });

  test("disables submit again when the order is put back", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { form } = await openLesson(page, baseURL!, request, apiURL, setup, {
      taskIds: [a, b],
    });
    await expect(form.submitButton).toBeDisabled();

    await dragTaskOver(page, form, b, a);
    await expect.poll(() => form.getSelectedTaskIds()).toEqual([b, a]);
    await expect(form.submitButton).toBeEnabled();

    await dragTaskOver(page, form, a, b);
    await expect.poll(() => form.getSelectedTaskIds()).toEqual([a, b]);
    await expect(form.submitButton).toBeDisabled();
  });

  test("disables submit again when an added task is removed", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { form } = await openLesson(page, baseURL!, request, apiURL, setup, {
      taskIds: [a, b],
    });

    await form.setTask(c.toString());
    await expect(form.selectedItems).toHaveCount(3);
    await expect(form.submitButton).toBeEnabled();

    await clickRemove(page, form, c);

    await expect(form.selectedItems).toHaveCount(2);
    await expect(form.submitButton).toBeDisabled();
  });

  test("saves a lesson without tasks after its last task was removed", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { form, lesson } = await openLesson(
      page,
      baseURL!,
      request,
      apiURL,
      setup,
      { taskIds: [a] },
    );
    await clickRemove(page, form, a);
    await expect(form.selectedItems).toHaveCount(0);
    await expect(form.submitButton).toBeEnabled();
    const patch = page.waitForRequest(
      isRequestOf(
        "PATCH",
        `/api/v0/classes/${lesson.classId}/sessions/${lesson.sessionId}`,
      ),
    );

    await form.submitButton.click();

    expect((await patch).postDataJSON().taskIds).toEqual([]);
    await expect(page.getByText(saveSuccess)).toBeVisible();

    await page.reload();

    await expect(form.inputs.title).not.toHaveValue("");
    await expect(form.selectedItems).toHaveCount(0);
    await expect(form.addTaskText).toBeVisible();
  });
});
