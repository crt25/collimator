/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { Page } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { closeStudents, joinAsStudent } from "./solve-submit-helpers";
import { TaskFormReferenceSolutionsPageModel } from "./task-form-reference-solutions-page-model";
import { TaskListPageModel } from "./task-list-page-model";
import {
  addEntry,
  adminPage,
  createLessonWithTasks,
  createStoredTaskWithSolutions,
  expectIds,
  expectKnownDefect,
  openFormWithRemoval,
  openReferenceSolutions,
  openStoredSolutions,
  question,
  readStoredTask,
  removeButton,
  save,
  saveSuccess,
  tasksLink,
} from "./reference-solution-saving-helpers";

const formPath = (taskId: number) => `/task/${taskId}/reference-solutions`;

test.describe("leaving the reference solutions with unsaved changes", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test.afterEach(async () => {
    await closeStudents();
  });

  for (const [label, open] of [
    ["the Tasks link", (page: Page) => tasksLink(page).click()],
    [
      "the tab of the task",
      (page: Page) => page.getByTestId("task-instance-view-task-tab").click(),
    ],
  ] as const) {
    test(`asks before leaving a dirty form through ${label} and stays on the page`, async ({
      page,
      baseURL,
      request,
      apiURL,
    }) => {
      const { model, kept, taskId } = await openFormWithRemoval(
        page,
        baseURL!,
        request,
        apiURL,
        1,
      );
      await model.getTitleInput(kept[0].id).fill("unsaved title");

      await open(page);

      await expect(question(page)).toBeVisible();
      await expect(question(page).getByRole("heading")).toHaveText(
        "Attention: you may lose your work!",
      );
      await expect(page).toHaveURL(`${baseURL}${formPath(taskId)}`);
      await expect(model.getTitleInput(kept[0].id)).toHaveValue(
        "unsaved title",
      );
    });
  }

  test("keeps the edits and the Save button when the question is cancelled", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { model, kept, taskId } = await openFormWithRemoval(
      page,
      baseURL!,
      request,
      apiURL,
      1,
    );
    await model.getTitleInput(kept[0].id).fill("unsaved title");
    await tasksLink(page).click();
    await expect(question(page)).toBeVisible();

    await question(page).getByTestId("cancel-button").click();

    await expect(question(page)).toHaveCount(0);
    await expect(page).toHaveURL(`${baseURL}${formPath(taskId)}`);
    await expect(model.getTitleInput(kept[0].id)).toHaveValue("unsaved title");
    await expectIds(
      model,
      kept.map((entry) => entry.id),
    );
    await expect(model.submitButton).toBeEnabled();
  });

  test("leaves and drops the edits when the question is confirmed", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { model, kept, taskId } = await openFormWithRemoval(
      page,
      baseURL!,
      request,
      apiURL,
      1,
    );
    await model.getTitleInput(kept[0].id).fill("unsaved title");
    await tasksLink(page).click();
    await expect(question(page)).toBeVisible();

    await question(page).getByTestId("confirm-button").click();

    await expect(page).toHaveURL(`${baseURL}/task`);
    await expect(question(page)).toHaveCount(0);
    const stored = await readStoredTask(request, apiURL, taskId);
    expect(stored.solutions.filter((s) => !s.isInitial)).toHaveLength(2);

    await page.goto(`${baseURL}${formPath(taskId)}`);
    const reopened = await openReferenceSolutions(page, baseURL!, taskId);
    await expect(reopened.getTitleInput(kept[0].id)).toHaveValue(kept[0].title);
  });

  test("leaves a clean form without a question", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { model } = await openStoredSolutions(
      page,
      baseURL!,
      request,
      apiURL,
      1,
    );
    await expect(model.submitButton).toBeDisabled();

    await tasksLink(page).click();

    await expect(page).toHaveURL(`${baseURL}/task`);
    await expect(question(page)).toHaveCount(0);
  });

  test("asks before leaving when only an empty entry was added", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { taskId } = await createStoredTaskWithSolutions(request, apiURL, 0);
    const model = await openReferenceSolutions(page, baseURL!, taskId);
    await addEntry(model);

    await tasksLink(page).click();

    await expect(question(page)).toBeVisible();
    await expect(page).toHaveURL(`${baseURL}${formPath(taskId)}`);
  });

  test("leaves without a question after a successful save", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { model, taskId } = await openFormWithRemoval(
      page,
      baseURL!,
      request,
      apiURL,
      1,
    );
    await save(page, model, taskId);
    await expect(page.getByText(saveSuccess)).toBeVisible();

    await tasksLink(page).click();

    await expect(page).toHaveURL(`${baseURL}/task`);
    await expect(question(page)).toHaveCount(0);
  });

  test("asks again when something is changed after a successful save", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { model, entries, taskId } = await openStoredSolutions(
      page,
      baseURL!,
      request,
      apiURL,
      2,
    );
    await removeButton(page, entries[1].id).click();
    await save(page, model, taskId);
    await expect(page.getByText(saveSuccess)).toBeVisible();
    await expect(model.submitButton).toBeDisabled();
    await removeButton(page, entries[0].id).click();
    await expect(model.submitButton).toBeEnabled();

    await tasksLink(page).click();

    await expect(question(page)).toBeVisible();
    await expect(page).toHaveURL(`${baseURL}${formPath(taskId)}`);
  });

  test("asks before the back button leaves a dirty form", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { entries, taskId } = await createStoredTaskWithSolutions(
      request,
      apiURL,
      2,
    );
    await page.goto(`${baseURL}/task`);
    const list = await TaskListPageModel.create(page);
    await list.editItem(taskId);
    await expect(page).toHaveURL(`${baseURL}/task/${taskId}/detail`);
    await page.getByTestId("task-instance-reference-solutions-tab").click();
    await expect(page).toHaveURL(`${baseURL}${formPath(taskId)}`);
    const model = await openReferenceSolutions(page, baseURL!, taskId, entries);
    await removeButton(page, entries[1].id).click();
    await expect(model.submitButton).toBeEnabled();

    await page.goBack();

    await expect(question(page)).toBeVisible();
    await question(page).getByTestId("cancel-button").click();
    await expect(model.submitButton).toBeEnabled();
    // known defect: the address bar shows the page before (as in the task form)
    await expectKnownDefect(
      expect(page).toHaveURL(`${baseURL}${formPath(taskId)}`, {
        timeout: 1000,
      }),
    );
  });

  test("does not guard a reload and drops the edits (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { model, entries, taskId } = await openFormWithRemoval(
      page,
      baseURL!,
      request,
      apiURL,
      1,
    );
    const dialogs: string[] = [];
    page.on("dialog", (dialog) => {
      dialogs.push(dialog.type());
      void dialog.dismiss();
    });
    await model.getTitleInput(entries[0].id).fill("lost on reload");

    await page.reload();

    const reloaded = await openReferenceSolutions(page, baseURL!, taskId);
    await expect(reloaded.getTitleInput(entries[0].id)).toHaveValue(
      entries[0].title,
    );
    await expect(reloaded.submitButton).toBeDisabled();
    await expect.poll(() => reloaded.getReferenceSolutionCount()).toBe(2);
    expect(dialogs).toEqual([]);
  });

  test("shows a task in use read-only and leaves it without a question", async ({
    page,
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const { entries, taskId } = await createStoredTaskWithSolutions(
      request,
      apiURL,
      1,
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
    await expect(model.submitButton).toHaveCount(0);
    await expect(model.addReferenceSolutionButton).toHaveCount(0);
    await expect(model.getTitleInput(entries[0].id)).toBeDisabled();
    await expect(model.getDescriptionTextarea(entries[0].id)).toBeDisabled();
    await expect(removeButton(page, entries[0].id)).toHaveCount(0);

    await tasksLink(page).click();

    await expect(page).toHaveURL(`${baseURL}/task`);
    await expect(question(page)).toHaveCount(0);
  });

  test("shows the reference solutions of a lesson read-only and leaves them without a question", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { entries, taskId } = await createStoredTaskWithSolutions(
      request,
      apiURL,
      1,
    );
    const lesson = await createLessonWithTasks(page, baseURL!, [taskId], false);
    await page.goto(
      `${baseURL}/class/${lesson.classId}/session/${lesson.sessionId}/task/${taskId}/reference-solutions`,
    );
    const model = await TaskFormReferenceSolutionsPageModel.create(page);

    await expect(
      page.getByText("This reference solution cannot be edited here."),
    ).toBeVisible();
    await expectIds(model, [entries[0].id]);
    await expect(model.getTitleInput(entries[0].id)).toBeDisabled();
    await expect(model.getTitleInput(entries[0].id)).toHaveValue(
      entries[0].title,
    );
    await expect(model.submitButton).toHaveCount(0);
    await expect(model.addReferenceSolutionButton).toHaveCount(0);
    await expect(model.getEditSolutionButton(entries[0].id)).toHaveCount(0);
    await expect(removeButton(page, entries[0].id)).toHaveCount(0);

    await page.getByText("reference solutions detail", { exact: true }).click();

    await expect(page).toHaveURL(`${baseURL}${formPath(taskId)}`);
    await expect(question(page)).toHaveCount(0);
  });
});
