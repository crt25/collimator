import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { SessionFormFieldsPageModel } from "./session-form-fields-page-model";
import {
  createStoredClass,
  createStoredTasks,
  openCreateForm,
  unique,
} from "./session-form-fields-helpers";

test.describe("/class/{id}/session/create form fields", () => {
  let form: SessionFormFieldsPageModel;
  let taskIds: number[];
  let taskTitles: string[];

  test.beforeEach(async ({ context, page, baseURL, request, apiURL }) => {
    await useAdminUser(context);
    const classId = await createStoredClass(
      request,
      apiURL,
      unique("fields class"),
    );
    taskTitles = [
      unique("fields task a"),
      unique("fields task b"),
      unique("fields task c"),
    ];
    taskIds = await createStoredTasks(request, apiURL, taskTitles);
    form = await openCreateForm(page, baseURL!, classId);
  });

  test("starts empty without a sharing type and with a disabled submit", async () => {
    await expect(form.inputs.title).toHaveValue("");
    await expect(form.inputs.description).toHaveValue("");
    await expect(form.selectedItems).toHaveCount(0);
    await expect(form.addTaskText).toHaveText("Select a task to add");
    await expect(form.sharingTypeText).toHaveText("");
    await expect(form.submitButton).toBeDisabled();
    await expect(form.submitButton).toHaveValue("Create Lesson");
    await expect(form.allBadges).toHaveCount(0);
    await expect(form.error("is a required field")).toHaveCount(0);
  });

  test("offers Anonymous and Private as sharing types", async () => {
    await form.inputs.sharingType.click();

    await expect(form.options).toHaveText(["Anonymous", "Private"]);
  });

  test("shows the chosen sharing type and enables submit", async () => {
    await form.setSessionSharingType(false);

    await expect(form.sharingTypeText).toHaveText("Private");
    await expect(form.submitButton).toBeEnabled();

    await form.setSessionSharingType(true);

    await expect(form.sharingTypeText).toHaveText("Anonymous");
  });

  // The empty form has no title value at all (not an empty string), so a title
  // that is cleared again differs from it and the form stays dirty. The task
  // form and the stored lesson form disable Submit again. Undecided.
  test("keeps submit enabled when the first edit is undone (known quirk?)", async () => {
    await form.inputs.title.fill("x");
    await expect(form.submitButton).toBeEnabled();

    await form.inputs.title.fill("");

    await expect(form.inputs.title).toHaveValue("");
    await expect(form.submitButton).toBeEnabled();
  });

  test("shows no edited badge while typing in a new lesson", async () => {
    await form.inputs.title.fill("a title");
    await form.inputs.description.fill("a description");
    await form.setSessionSharingType(true);
    await form.setTask(taskIds[0].toString());
    await expect(form.submitButton).toBeEnabled();

    await expect(form.allBadges).toHaveCount(0);
  });

  test("offers every task by its title", async ({ page }) => {
    await form.inputs.addTaskSelect.click();

    for (const [index, id] of taskIds.entries()) {
      await expect(page.getByTestId(`select-option-${id}`)).toHaveText(
        taskTitles[index],
      );
    }
    await expect(page.getByTestId("select-option--1")).toHaveText(
      "Select a task to add",
    );
  });

  test("moves an added task from the options to the list and resets the select", async ({
    page,
  }) => {
    await form.setTask(taskIds[1].toString());

    await expect(form.selectedItem(taskIds[1])).toContainText(taskTitles[1]);
    await expect(form.addTaskText).toHaveText("Select a task to add");
    await expect(form.submitButton).toBeEnabled();

    await form.inputs.addTaskSelect.click();
    await expect(page.getByTestId(`select-option-${taskIds[1]}`)).toHaveCount(
      0,
    );
    await expect(page.getByTestId(`select-option-${taskIds[0]}`)).toBeVisible();
  });

  test("lists the tasks in the order they were added", async () => {
    const order = [taskIds[2], taskIds[0], taskIds[1]];
    for (const [index, id] of order.entries()) {
      await form.setTask(id.toString());
      await expect(form.selectedItems).toHaveCount(index + 1);
    }

    await expect.poll(() => form.getSelectedTaskIds()).toEqual(order);
  });
});
