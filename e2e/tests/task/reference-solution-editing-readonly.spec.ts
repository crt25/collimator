import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { closeStudents, joinAsStudent } from "./solve-submit-helpers";
import { adminPage, createLessonWithTasks } from "./task-form-submit-helpers";
import {
  createStoredTaskWithSolutions,
  dragEntry,
  entryOf,
  expectIds,
  openReferenceSolutions,
} from "./reference-solution-editing-helpers";

test.describe("the reference solutions of a task in use", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test.afterEach(async () => {
    await closeStudents();
  });

  test("shows the entries read-only: no Add, remove, edit, Save or dragging", async ({
    browser,
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { taskId, entries } = await createStoredTaskWithSolutions(
      request,
      apiURL,
      2,
    );
    const { context, page: adminTab } = await adminPage(browser);

    try {
      const lesson = await createLessonWithTasks(adminTab, baseURL!, [taskId]);
      await joinAsStudent(browser, lesson, { waitForApp: false });
    } finally {
      await context.close();
    }

    const model = await openReferenceSolutions(page, baseURL!, taskId, entries);

    await expect(page.getByText("Reference solution is locked")).toBeVisible();
    await expectIds(
      model,
      entries.map((entry) => entry.id),
    );
    for (const entry of entries) {
      await expect(model.getTitleInput(entry.id)).toHaveValue(entry.title);
      await expect(model.getTitleInput(entry.id)).toBeDisabled();
      await expect(model.getDescriptionTextarea(entry.id)).toHaveValue(
        entry.description,
      );
      await expect(model.getDescriptionTextarea(entry.id)).toBeDisabled();
      await expect(model.getEditSolutionButton(entry.id)).toHaveCount(0);
      await expect(page.getByTestId(`remove-task-${entry.id}`)).toHaveCount(0);
      await expect(entryOf(page, entry.id)).toBeVisible();
    }
    await expect(model.addReferenceSolutionButton).toHaveCount(0);
    await expect(model.submitButton).toHaveCount(0);

    await dragEntry(page, entries[1].id, entries[0].id);

    await expectIds(
      model,
      entries.map((entry) => entry.id),
    );
    await expect(model.submitButton).toHaveCount(0);
  });
});
