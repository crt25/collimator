import { Locator, Page } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { TaskFormFieldsPageModel } from "../task/task-form-fields-page-model";
import { unique } from "../task/task-form-fields-helpers";
import { adminHeaders } from "../task/solve-submit-helpers";
import {
  createStoredClass,
  createStoredLesson,
  createStoredTask,
  expectKnownDefect,
  openTaskCreate,
  openTaskDetail,
} from "./form-checkbox-and-ranges-helpers";

const description = "A stored description.";

const saveSuccess = "The task was saved successfully.";

// the hidden input of the box: it stays reachable while a question covers the page
const box = (form: TaskFormFieldsPageModel): Locator =>
  form.isPublic.locator('input[type="checkbox"]');

test.describe("checkbox of the task form", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  const openStored = async (
    page: Page,
    baseURL: string,
    request: Parameters<typeof createStoredTask>[0],
    apiURL: string,
    isPublic: boolean,
  ): Promise<{ form: TaskFormFieldsPageModel; taskId: number }> => {
    const taskId = await createStoredTask(request, apiURL, {
      title: unique("checkbox task"),
      description,
      isPublic,
    });

    return { form: await openTaskDetail(page, baseURL, taskId), taskId };
  };

  test("shows an unticked box with its label on a new task", async ({
    page,
    baseURL,
  }) => {
    const form = await openTaskCreate(page, baseURL!);

    await expect(form.isPublic).toBeVisible();
    await expect(form.isPublic).toHaveText("This task is public");
    await expect(form.isPublic).toHaveAttribute("data-state", "unchecked");
    await expect(box(form)).not.toBeChecked();
    await expect(box(form)).toBeEnabled();
    await expect(form.allBadges).toHaveCount(0);
  });

  test("shows a ticked box and no mark for a task which is public", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { form } = await openStored(page, baseURL!, request, apiURL, true);

    await expect(form.isPublic).toHaveAttribute("data-state", "checked");
    await expect(box(form)).toBeChecked();
    await expect(form.isPublic).toHaveText("This task is public");
    await expect(form.allBadges).toHaveCount(0);
    await expect(form.submitButton).toBeDisabled();
  });

  test("keeps the drawn box unticked while the question about making it public is open and after it is cancelled", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { form } = await openStored(page, baseURL!, request, apiURL, false);

    await form.isPublic.click();

    await expect(form.confirmationModal).toBeVisible();
    await expect(form.isPublic).toHaveAttribute("data-state", "unchecked");
    await expect(form.submitButton).toBeDisabled();
    await expect(form.allBadges).toHaveCount(0);

    await form.cancel();

    await expect(form.isPublic).toHaveAttribute("data-state", "unchecked");
    await expect(form.submitButton).toBeDisabled();
    await expect(form.allBadges).toHaveCount(0);
  });

  test("keeps the native box unticked while the question about making it public is open (known defect)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { form } = await openStored(page, baseURL!, request, apiURL, false);
    await expect(box(form)).not.toBeChecked();

    await form.isPublic.click();

    await expect(form.confirmationModal).toBeVisible();
    await expect(form.isPublic).toHaveAttribute("data-state", "unchecked");
    // the click flips the native input and nothing flips it back
    await expectKnownDefect(
      expect(box(form)).not.toBeChecked({ timeout: 1000 }),
    );
  });

  test("ticks the box only after the question is confirmed", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { form } = await openStored(page, baseURL!, request, apiURL, false);
    await form.isPublic.click();
    await expect(form.confirmationModal).toBeVisible();
    await expect(form.isPublic).toHaveAttribute("data-state", "unchecked");

    await form.confirm();

    await expect(form.isPublic).toHaveAttribute("data-state", "checked");
    await expect(box(form)).toBeChecked();
    await expect(form.submitButton).toBeEnabled();
  });

  test("unticks a public task at once, with no question", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { form } = await openStored(page, baseURL!, request, apiURL, true);

    await form.isPublic.click();

    await expect(box(form)).not.toBeChecked();
    await expect(form.confirmationModal).toHaveCount(0);
    await expect(form.submitButton).toBeEnabled();
  });

  test("marks only its own label as edited when the value differs from the stored one", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { form } = await openStored(page, baseURL!, request, apiURL, false);

    await form.isPublic.click();
    await form.confirm();

    await expect(form.badge("isPublic")).toBeVisible();
    await expect(
      form.isPublic.getByText("Edited", { exact: true }),
    ).toBeVisible();
    await expect(form.badge("title")).toHaveCount(0);
    await expect(form.badge("description")).toHaveCount(0);
    await expect(form.allBadges).toHaveCount(1);
  });

  test("takes the mark away and cleans the form when the stored value is put back", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { form } = await openStored(page, baseURL!, request, apiURL, false);
    await form.isPublic.click();
    await form.confirm();
    await expect(form.badge("isPublic")).toBeVisible();
    await expect(form.submitButton).toBeEnabled();

    await form.isPublic.click();

    await expect(box(form)).not.toBeChecked();
    await expect(form.badge("isPublic")).toHaveCount(0);
    await expect(form.allBadges).toHaveCount(0);
    await expect(form.submitButton).toBeDisabled();
    await expect(form.confirmationModal).toHaveCount(0);
  });

  test("shows no mark on a new task, also after the box is ticked", async ({
    page,
    baseURL,
  }) => {
    const form = await openTaskCreate(page, baseURL!);

    await form.isPublic.click();
    await form.confirm();

    await expect(box(form)).toBeChecked();
    await expect(form.allBadges).toHaveCount(0);
  });

  test("ignores a click on a task which is shown inside a lesson", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const classId = await createStoredClass(
      request,
      apiURL,
      unique("checkbox class"),
    );
    const taskId = await createStoredTask(request, apiURL, {
      title: unique("checkbox lesson task"),
      description,
    });
    const lesson = await createStoredLesson(request, apiURL, {
      classId,
      title: unique("checkbox lesson"),
      taskIds: [taskId],
      isAnonymous: true,
    });
    await page.goto(
      `${baseURL}/class/${classId}/session/${lesson.sessionId}/task/${taskId}/detail`,
    );
    const form = await TaskFormFieldsPageModel.create(page);
    await expect(form.inputs.title).not.toHaveValue("");
    await expect(box(form)).toBeDisabled();
    const label = (await form.isPublic.boundingBox())!;

    // a click of the mouse where the label is: the checkbox cannot be clicked
    await page.mouse.click(label.x + 10, label.y + label.height / 2);

    await expect(box(form)).not.toBeChecked();
    await expect(form.isPublic).toHaveAttribute("data-state", "unchecked");
    await expect(form.confirmationModal).toHaveCount(0);
  });

  test("sends the ticked value when the task is saved and shows it again after a reload", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { form, taskId } = await openStored(
      page,
      baseURL!,
      request,
      apiURL,
      false,
    );
    await form.isPublic.click();
    await form.confirm();

    await form.submitButton.click();

    await expect(page.getByText(saveSuccess)).toBeVisible();
    const stored = await request.get(`${apiURL}/api/v0/tasks/${taskId}`, {
      headers: adminHeaders(),
    });
    expect((await stored.json()).isPublic).toBe(true);

    await page.reload();

    await expect(form.inputs.title).not.toHaveValue("");
    await expect(box(form)).toBeChecked();
    await expect(form.isPublic).toHaveAttribute("data-state", "checked");
    await expect(form.allBadges).toHaveCount(0);
  });
});
