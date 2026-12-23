import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { closeStudents, joinAsStudent } from "./solve-submit-helpers";
import { TaskFormFieldsPageModel } from "./task-form-fields-page-model";
import {
  lockedExplanation,
  lockedTitle,
  sharedLesson,
  viewOnlyTitle,
} from "./task-detail-pages-helpers";

test.describe("/task/{id}/detail page of a task in use by a student", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test.afterEach(async () => {
    await closeStudents();
  });

  test("shows the lock notice with its explanation and a read-only form with the stored values", async ({
    browser,
    page,
    baseURL,
    request,
    apiURL,
  }, testInfo) => {
    const lesson = await sharedLesson(
      "used",
      browser,
      baseURL!,
      request,
      apiURL,
      testInfo,
    );

    await page.goto(`${baseURL}/task/${lesson.taskId}/detail`);
    const form = await TaskFormFieldsPageModel.create(page);

    await expect(page.getByText(lockedTitle)).toBeVisible();
    await expect(page.getByText(lockedExplanation)).toBeVisible();
    await expect(page.getByText(viewOnlyTitle)).toHaveCount(0);
    await expect(form.inputs.title).toHaveValue(lesson.title);
    await expect(form.inputs.description).toHaveValue(lesson.description);
    await expect(form.inputs.title).toBeDisabled();
    await expect(form.inputs.description).toBeDisabled();
    await expect(form.inputs.type).toBeDisabled();
    await expect(form.isPublicCheckbox).toBeDisabled();
    await expect(form.editButton).toHaveCount(0);
    await expect(form.submitButton).toHaveCount(0);
  });

  test("offers Export but not Delete in the actions menu of a locked task", async ({
    browser,
    page,
    baseURL,
    request,
    apiURL,
  }, testInfo) => {
    const lesson = await sharedLesson(
      "used",
      browser,
      baseURL!,
      request,
      apiURL,
      testInfo,
    );
    await page.goto(`${baseURL}/task/${lesson.taskId}/detail`);
    await TaskFormFieldsPageModel.create(page);

    await page
      .getByTestId(`task-${lesson.taskId}-actions-dropdown-button`)
      .click();

    await expect(
      page.getByTestId(`task-${lesson.taskId}-export-button`),
    ).toBeVisible();
    await expect(
      page.getByTestId(`task-${lesson.taskId}-delete-button`),
    ).toHaveCount(0);
  });

  test("sends a student who opens the page to the teacher login", async ({
    browser,
    request,
    apiURL,
    baseURL,
  }, testInfo) => {
    const lesson = await sharedLesson(
      "used",
      browser,
      baseURL!,
      request,
      apiURL,
      testInfo,
    );
    const student = await joinAsStudent(
      browser,
      { ...lesson, taskIds: [lesson.taskId] },
      { stub: true, waitForApp: false },
    );
    const asked: string[] = [];
    student.on("request", (request) =>
      asked.push(new URL(request.url()).pathname),
    );

    await student.goto(`${baseURL}/task/${lesson.taskId}/detail`);

    // a student is sent to the teacher login, and the task is never requested
    await student.waitForURL(
      (url) =>
        url.pathname === "/login" &&
        url.searchParams.get("redirectUri") === `/task/${lesson.taskId}/detail`,
    );
    await expect(
      student.getByRole("heading", { name: "Teacher Login" }),
    ).toBeVisible();
    await expect(student.getByTestId("task-form")).toHaveCount(0);
    expect(asked.filter((path) => path.startsWith("/api/v0/tasks"))).toEqual(
      [],
    );
  });
});
