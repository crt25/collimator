import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  closeStudents,
  getLesson,
  joinAsStudent,
} from "./solve-submit-helpers";
import { TaskFormFieldsPageModel } from "./task-form-fields-page-model";

const expectReadOnly = async (form: TaskFormFieldsPageModel): Promise<void> => {
  await expect(form.inputs.title).toBeDisabled();
  await expect(form.inputs.description).toBeDisabled();
  await expect(form.inputs.type).toBeDisabled();
  await expect(form.isPublicCheckbox).toBeDisabled();
  await expect(form.editButton).toHaveCount(0);
  await expect(form.submitButton).toHaveCount(0);
};

test.describe("task form in a lesson", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test.afterEach(async () => {
    await closeStudents();
  });

  test("is read-only for a task in use by a student", async ({
    browser,
    page,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    await joinAsStudent(browser, lesson, { waitForApp: false });

    await page.goto(`${baseURL}/task/${lesson.taskIds[0]}/detail`);
    const form = await TaskFormFieldsPageModel.create(page);

    await expect(page.getByText("Task is locked")).toBeVisible();
    await expect(form.inputs.title).not.toHaveValue("");
    await expectReadOnly(form);
  });

  test("shows the stored task read-only inside a lesson", async ({
    browser,
    page,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);

    await page.goto(
      `${baseURL}/class/${lesson.classId}/session/${lesson.sessionId}/task/${lesson.taskIds[0]}/detail`,
    );
    const form = await TaskFormFieldsPageModel.create(page);

    await expect(form.inputs.title).toHaveValue(/^submit task [12] /);
    await expect(form.inputs.description).toHaveValue("A description.");
    await expectReadOnly(form);
    await expect(page.getByText("View Task").first()).toBeVisible();
  });

  test("starts an empty form for a new task inside a lesson", async ({
    browser,
    page,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);

    await page.goto(
      `${baseURL}/class/${lesson.classId}/session/${lesson.sessionId}/task/create`,
    );
    const form = await TaskFormFieldsPageModel.create(page);

    await expect(form.inputs.title).toHaveValue("");
    await expect(form.inputs.description).toHaveValue("");
    await expect(form.inputs.type).toHaveText("Scratch");
    await expect(form.isPublic).toHaveAttribute("data-state", "unchecked");
    await expect(form.editButton).toHaveText(
      "Create task in external application",
    );
    await expect(form.submitButton).toBeDisabled();
    await expect(form.submitButton).toHaveValue("Create Task");
    await expect(form.allBadges).toHaveCount(0);
  });
});
