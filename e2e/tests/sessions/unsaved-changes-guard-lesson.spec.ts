import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { openCreateFormFromList } from "../classes/class-create-helpers";
import { openCreateForm as openTaskForm } from "../task/task-form-fields-helpers";
import {
  createStoredClass,
  openCreateForm,
  unique,
} from "./session-form-fields-helpers";

test.describe("the guard on the lesson form", () => {
  let classId: number;

  test.beforeEach(async ({ context, request, apiURL }) => {
    await useAdminUser(context);
    classId = await createStoredClass(request, apiURL, unique("guard class"));
  });

  test("stops the button which opens the task form and stays on the lesson form", async ({
    page,
    baseURL,
  }) => {
    const form = await openCreateForm(page, baseURL!, classId);
    await form.inputs.title.fill("unsaved");

    await page.getByTestId("task-create-button").click();

    await expect(form.confirmationModal).toBeVisible();
    await expect(page).toHaveURL(`${baseURL}/class/${classId}/session/create`);
    await expect(form.inputs.title).toHaveValue("unsaved");
  });

  test("keeps the query of the stopped target when the question is confirmed", async ({
    page,
    baseURL,
  }) => {
    const form = await openCreateForm(page, baseURL!, classId);
    await form.inputs.title.fill("unsaved");
    await page.getByTestId("task-create-button").click();
    await expect(form.confirmationModal).toBeVisible();

    await form.confirm();

    const returnPath = `/class/${classId}/session/create`;
    await expect(page).toHaveURL(
      `${baseURL}/task/create?returnUrl=${encodeURIComponent(returnPath)}`,
    );
  });

  test("words the button of the question by the form: discard on the class and lesson forms, no need to save on the task form", async ({
    page,
    baseURL,
  }) => {
    const confirmButton = page.getByTestId("confirm-button");

    const classForm = await openCreateFormFromList(page, baseURL!);
    await classForm.inputs.className.fill("unsaved");
    await page.getByRole("link", { name: "Classes", exact: true }).click();
    await expect(confirmButton).toHaveText("Yes, discard changes");

    const lessonForm = await openCreateForm(page, baseURL!, classId);
    await lessonForm.inputs.title.fill("unsaved");
    await page.getByRole("tab", { name: "Lessons" }).click();
    await expect(confirmButton).toHaveText("Yes, discard changes");

    const taskForm = await openTaskForm(page, baseURL!);
    await taskForm.inputs.title.fill("unsaved");
    await page.getByRole("link", { name: "Tasks" }).click();
    await expect(confirmButton).toHaveText("Yes, I don't need to save.");
  });
});
