import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  breadcrumb,
  closeStudents,
  createFreeLesson,
  createStoredTaskWithSolutions,
  editButtonText,
  entryOf,
  expectIds,
  formLocator,
  formOf,
  joinLesson,
  loadFailedText,
  lockedExplanation,
  lockedTitle,
  openReferenceSolutions,
  paragraph,
  putIntoUse,
  removeButton,
  sharedLesson,
  tab,
  taskRoute,
  viewOnlyTitle,
} from "./reference-solution-pages-helpers";
import { actAsOtherTeacher } from "./task-detail-pages-helpers";

test.describe("/task/{id}/reference-solutions page", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test.afterEach(async () => {
    await closeStudents();
  });

  test("lists the solutions of the task with their titles, descriptions and edit buttons", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { taskId, entries } = await createStoredTaskWithSolutions(
      request,
      apiURL,
      3,
    );

    const model = await openReferenceSolutions(page, baseURL!, taskId, entries);

    await expectIds(
      model,
      entries.map((entry) => entry.id),
    );
    for (const entry of entries) {
      await expect(model.getTitleInput(entry.id)).toHaveValue(entry.title);
      await expect(model.getDescriptionTextarea(entry.id)).toHaveValue(
        entry.description,
      );
      await expect(model.getEditSolutionButton(entry.id)).toHaveText(
        editButtonText,
      );
    }
  });

  test("does not list the initial solution", async ({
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

    const model = await openReferenceSolutions(page, baseURL!, taskId, entries);

    await expectIds(
      model,
      entries.map((entry) => entry.id),
    );
    // the stored task has a third solution, the initial one, titled "initial"
    await expect(page.getByTestId(/^solution-/)).toHaveCount(2);
    await expect(
      formLocator(page).locator("input[value='initial']"),
    ).toHaveCount(0);
  });

  test("shows an empty list and no Save button for a task with only the initial solution", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { taskId } = await createStoredTaskWithSolutions(request, apiURL, 0);

    const model = await openReferenceSolutions(page, baseURL!, taskId);

    await expectIds(model, []);
    await expect(page.getByTestId(/^solution-/)).toHaveCount(0);
    await expect(model.submitButton).toHaveCount(0);
    await expect(model.addReferenceSolutionButton).toBeVisible();
  });

  test("shows the title and the description of the task, names it in the tab title and selects its tab", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { taskId, title, entries } = await createStoredTaskWithSolutions(
      request,
      apiURL,
      1,
    );

    await openReferenceSolutions(page, baseURL!, taskId, entries);

    await expect(page).toHaveTitle(
      new RegExp(`^\\S+ - Edit Reference Solution - ${title}$`),
    );
    await expect(page.getByRole("tab")).toHaveText([
      "Task Details",
      "Reference Solutions",
      "View Task",
    ]);
    await expect(paragraph(page, title)).toHaveCount(1);
    await expect(paragraph(page, "A stored description.")).toBeVisible();
    await expect(tab(page, "Reference Solutions")).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(tab(page, "Task Details")).toHaveAttribute(
      "aria-selected",
      "false",
    );
    await expect(tab(page, "View Task")).toHaveAttribute(
      "aria-selected",
      "false",
    );
    await expect(breadcrumb(page).getByRole("listitem")).toContainText([
      "Home",
      "Tasks",
      title,
    ]);
    await expect(
      page.getByTestId(`task-${taskId}-actions-dropdown-button`),
    ).toBeVisible();
  });

  test("leads from the tabs and the breadcrumb to the other pages of the task", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { taskId, title, entries } = await createStoredTaskWithSolutions(
      request,
      apiURL,
      1,
    );
    await openReferenceSolutions(page, baseURL!, taskId, entries);

    await tab(page, "Task Details").click();
    await page.waitForURL(`${baseURL}/task/${taskId}/detail`);
    await page.goBack();
    await page.waitForURL(`${baseURL}${taskRoute(taskId)}`);
    await formOf(page);

    await tab(page, "View Task").click();
    await page.waitForURL(`${baseURL}/task/${taskId}/view`);
    await page.goBack();
    await page.waitForURL(`${baseURL}${taskRoute(taskId)}`);
    await formOf(page);

    await breadcrumb(page).getByRole("link", { name: title }).click();
    await page.waitForURL(`${baseURL}/task/${taskId}/detail`);
  });

  test("offers the add button and the edit and remove controls to the admin, without an alert", async ({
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

    const model = await openReferenceSolutions(page, baseURL!, taskId, entries);

    await expect(model.addReferenceSolutionButton).toBeVisible();
    await expect(model.addReferenceSolutionButton).toBeEnabled();
    for (const entry of entries) {
      await expect(model.getTitleInput(entry.id)).toBeEnabled();
      await expect(model.getDescriptionTextarea(entry.id)).toBeEnabled();
      await expect(model.getEditSolutionButton(entry.id)).toBeVisible();
      await expect(removeButton(page, entry.id)).toBeVisible();
    }
    await expect(page.getByText(viewOnlyTitle)).toHaveCount(0);
    await expect(page.getByText(lockedTitle)).toHaveCount(0);
  });

  test("locks the page when a student has joined a lesson of the task: alert, disabled fields, no controls", async ({
    page,
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const { taskId, entries } = await createStoredTaskWithSolutions(
      request,
      apiURL,
      2,
    );
    await putIntoUse(browser, baseURL!, taskId);

    const model = await openReferenceSolutions(page, baseURL!, taskId, entries);

    await expect(page.getByText(lockedTitle)).toBeVisible();
    await expect(page.getByText(lockedExplanation)).toBeVisible();
    await expectIds(
      model,
      entries.map((entry) => entry.id),
    );
    for (const entry of entries) {
      await expect(model.getTitleInput(entry.id)).toBeDisabled();
      await expect(model.getDescriptionTextarea(entry.id)).toBeDisabled();
      await expect(model.getEditSolutionButton(entry.id)).toHaveCount(0);
      await expect(removeButton(page, entry.id)).toHaveCount(0);
      await expect(entryOf(page, entry.id)).toBeVisible();
    }
    await expect(model.addReferenceSolutionButton).toHaveCount(0);
    await expect(model.submitButton).toHaveCount(0);
    await expect(page.getByText(viewOnlyTitle)).toHaveCount(0);
  });

  test("does not lock a task which is in a lesson without students", async ({
    page,
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await createFreeLesson(
      browser,
      baseURL!,
      request,
      apiURL,
      2,
    );

    const model = await openReferenceSolutions(
      page,
      baseURL!,
      lesson.taskId,
      lesson.entries,
    );

    await expect(page.getByText(lockedTitle)).toHaveCount(0);
    await expect(model.addReferenceSolutionButton).toBeVisible();
    for (const entry of lesson.entries) {
      await expect(model.getTitleInput(entry.id)).toBeEnabled();
    }
  });

  test("sends an anonymous student to the teacher login and shows no solutions", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }, testInfo) => {
    const lesson = await sharedLesson(
      "free",
      browser,
      baseURL!,
      request,
      apiURL,
      testInfo,
    );
    const student = await joinLesson(browser, lesson);

    await student.goto(`${baseURL}${taskRoute(lesson.taskId)}`);

    await expect(
      student.getByRole("heading", { name: "Teacher Login" }),
    ).toBeVisible();
    // the student is sent to the teacher login, which returns to the route
    await expect(student).toHaveURL(
      `${baseURL}/login?redirectUri=${taskRoute(lesson.taskId)}`,
    );
    await expect(student.getByText(loadFailedText)).toHaveCount(0);
    await expect(formLocator(student)).toHaveCount(0);
    await expect(student.getByText(lesson.entries[0].title)).toHaveCount(0);
    await expect(student.locator("input[value^='entry']")).toHaveCount(0);
  });
});

test.describe("/task/{id}/reference-solutions page of a task of another user", () => {
  test("shows the view-only notice and a read-only form to a teacher who is not the creator", async ({
    context,
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    // no real teacher login exists in the fast mode: the stored login of the
    // page is changed to a teacher with another id
    await useAdminUser(context);
    await actAsOtherTeacher(context);
    const { taskId, entries } = await createStoredTaskWithSolutions(
      request,
      apiURL,
      2,
    );

    const model = await openReferenceSolutions(page, baseURL!, taskId, entries);

    await expect(page.getByText(viewOnlyTitle)).toBeVisible();
    await expect(
      page.getByText(
        "You are viewing a public reference solution created by another user. Only the creator can edit this task.",
      ),
    ).toBeVisible();
    await expect(page.getByText(lockedTitle)).toHaveCount(0);
    for (const entry of entries) {
      await expect(model.getTitleInput(entry.id)).toHaveValue(entry.title);
      await expect(model.getTitleInput(entry.id)).toBeDisabled();
      await expect(model.getDescriptionTextarea(entry.id)).toBeDisabled();
      await expect(model.getEditSolutionButton(entry.id)).toHaveCount(0);
      await expect(removeButton(page, entry.id)).toHaveCount(0);
    }
    await expect(model.addReferenceSolutionButton).toHaveCount(0);
    await expect(model.submitButton).toHaveCount(0);
  });
});
