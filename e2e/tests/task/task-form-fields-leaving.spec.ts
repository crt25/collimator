import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { TaskFormFieldsPageModel } from "./task-form-fields-page-model";
import { TaskListPageModel } from "./task-list-page-model";
import {
  createStoredTask,
  expectKnownDefect,
  openCreateForm,
  openDetailForm,
  saveSuccess,
  unique,
} from "./task-form-fields-helpers";

test.describe("leaving the task form", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test.describe("/task/create", () => {
    let form: TaskFormFieldsPageModel;

    test.beforeEach(async ({ page, baseURL }) => {
      form = await openCreateForm(page, baseURL!);
    });

    test("asks before leaving a dirty form through a link and stays on the page", async ({
      page,
      baseURL,
    }) => {
      await form.inputs.title.fill("unsaved");

      await page.getByRole("link", { name: "Tasks" }).click();

      await expect(form.confirmationModal).toBeVisible();
      await expect(page).toHaveURL(`${baseURL}/task/create`);
      await expect(form.inputs.title).toHaveValue("unsaved");
    });

    test("keeps the edits when the question is cancelled", async ({
      page,
      baseURL,
    }) => {
      await form.inputs.title.fill("unsaved");
      await page.getByRole("link", { name: "Tasks" }).click();
      await expect(form.confirmationModal).toBeVisible();

      await form.cancel();

      await expect(page).toHaveURL(`${baseURL}/task/create`);
      await expect(form.inputs.title).toHaveValue("unsaved");
      await expect(form.submitButton).toBeEnabled();
    });

    test("goes to the target of the link when the question is confirmed", async ({
      page,
      baseURL,
    }) => {
      await form.inputs.title.fill("unsaved");
      await page.getByRole("link", { name: "Tasks" }).click();

      await form.confirmationModal.getByTestId("confirm-button").click();

      await expect(page).toHaveURL(`${baseURL}/task`);
    });

    test("leaves a clean form without a question", async ({
      page,
      baseURL,
    }) => {
      await page.getByRole("link", { name: "Tasks" }).click();

      await expect(page).toHaveURL(`${baseURL}/task`);
      await expect(form.confirmationModal).toHaveCount(0);
    });
  });

  test.describe("/task/{id}/detail", () => {
    let form: TaskFormFieldsPageModel;
    let taskId: number;
    let title: string;

    test.beforeEach(async ({ page, baseURL, request, apiURL }) => {
      title = unique("stored task");
      taskId = await createStoredTask(request, apiURL, {
        title,
        description: "A stored description.",
      });
      form = await openDetailForm(page, baseURL!, taskId);
    });

    test("leaves without a question after the changes were saved", async ({
      page,
      baseURL,
    }) => {
      await form.inputs.title.fill(`${title} changed`);
      await form.submitButton.click();
      await expect(page.getByText(saveSuccess)).toBeVisible();

      await page.getByTestId("task-instance-reference-solutions-tab").click();

      await expect(page).toHaveURL(
        `${baseURL}/task/${taskId}/reference-solutions`,
      );
      await expect(form.confirmationModal).toHaveCount(0);
    });

    test("leaves without a question when a change was put back", async ({
      page,
      baseURL,
    }) => {
      await form.inputs.title.fill(`${title} changed`);
      await form.inputs.title.fill(title);
      await expect(form.submitButton).toBeDisabled();

      await page.getByTestId("task-instance-reference-solutions-tab").click();

      await expect(page).toHaveURL(
        `${baseURL}/task/${taskId}/reference-solutions`,
      );
      await expect(form.confirmationModal).toHaveCount(0);
    });

    test("asks before the back button leaves a dirty form", async ({
      page,
      baseURL,
    }) => {
      await page.goto(`${baseURL}/task`);
      const list = await TaskListPageModel.create(page);
      await list.editItem(taskId);
      form = await TaskFormFieldsPageModel.create(page);
      await expect(page).toHaveURL(`${baseURL}/task/${taskId}/detail`);
      await form.inputs.title.fill("unsaved");

      await page.goBack();

      await expect(form.confirmationModal).toBeVisible();
      await form.cancel();
      await expect(form.inputs.title).toHaveValue("unsaved");
      // known defect: the address bar shows the task list, not the form
      await expectKnownDefect(
        expect(page).toHaveURL(`${baseURL}/task/${taskId}/detail`, {
          timeout: 1000,
        }),
      );
    });

    // Nothing warns about closing the tab or reloading: the guard only covers
    // navigation inside the app. Whether it should is undecided.
    test("does not guard a reload or a close of the tab", async ({
      page,
      context,
      baseURL,
    }) => {
      const dialogs: string[] = [];
      page.on("dialog", (dialog) => {
        dialogs.push(dialog.type());
        void dialog.dismiss();
      });
      await form.inputs.title.fill("unsaved");

      await page.reload();

      await expect(form.inputs.title).toHaveValue(title);

      const other = await context.newPage();
      other.on("dialog", (dialog) => {
        dialogs.push(dialog.type());
        void dialog.dismiss();
      });
      await openDetailForm(other, baseURL!, taskId);
      await other.getByTestId("title").fill("unsaved again");
      const closed = other.waitForEvent("close", { timeout: 10_000 });
      await other.close({ runBeforeUnload: true });
      await closed;

      expect(dialogs).toEqual([]);
    });
  });
});
