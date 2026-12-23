import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { TaskFormFieldsPageModel } from "./task-form-fields-page-model";
import { openDetailForm, saveSuccess } from "./task-form-fields-helpers";
import { TaskListPageModel } from "./task-list-page-model";
import {
  actAsOtherTeacher,
  breadcrumb,
  lockedTitle,
  paragraph,
  storedTask,
  tab,
  viewOnlyTitle,
} from "./task-detail-pages-helpers";
import { expectNotShown } from "./task-form-submit-helpers";

test.describe("/task/{id}/detail page", () => {
  let form: TaskFormFieldsPageModel;
  let task: Awaited<ReturnType<typeof storedTask>>;

  test.beforeEach(async ({ context, page, baseURL, request, apiURL }) => {
    await useAdminUser(context);
    task = await storedTask(request, apiURL);
    form = await openDetailForm(page, baseURL!, task.id);
  });

  test("shows the stored title and, under it, the description as the heading", async ({
    page,
  }) => {
    await expect(paragraph(page, task.title)).toHaveCount(1);
    await expect(paragraph(page, task.description)).toHaveCount(1);
    // the paragraphs are the heading, not the form's fields
    await expect(
      form.form.getByRole("paragraph").filter({ hasText: task.title }),
    ).toHaveCount(0);
    // title first, description second
    const paragraphs = page.getByRole("paragraph");
    const first = paragraphs.filter({ hasText: task.title }).first();
    await expect(first.locator("xpath=following::p[1]")).toHaveText(
      task.description,
    );
  });

  test("names the task in the title of the browser tab", async ({ page }) => {
    await expect(page).toHaveTitle(`ClassMosaic - Edit Task - ${task.title}`);
  });

  test("leads from the task bank to the task in the breadcrumb", async ({
    page,
  }) => {
    const items = breadcrumb(page).getByRole("listitem");

    await expect(items).toHaveText(["Home", "Tasks", task.title]);
    await expect(
      breadcrumb(page).getByRole("link", { name: "Tasks" }),
    ).toHaveAttribute("href", "/task");
    await expect(
      breadcrumb(page).getByRole("link", { name: task.title }),
    ).toHaveAttribute("href", `/task/${task.id}/detail`);
    await expect(breadcrumb(page).getByText("Users")).toHaveCount(0);
    await expect(breadcrumb(page).getByText("Classes")).toHaveCount(0);

    await breadcrumb(page).getByRole("link", { name: "Tasks" }).click();

    await page.waitForURL((url) => url.pathname === "/task");
  });

  test("offers the three tabs with Task Details selected", async ({
    page,
    baseURL,
  }) => {
    const id = task.id;

    await expect(page.getByRole("tab")).toHaveText([
      "Task Details",
      "Reference Solutions",
      "View Task",
    ]);
    await expect(tab(page, "Task Details")).toHaveAttribute(
      "href",
      `/task/${id}/detail`,
    );
    await expect(tab(page, "Reference Solutions")).toHaveAttribute(
      "href",
      `/task/${id}/reference-solutions`,
    );
    await expect(tab(page, "View Task")).toHaveAttribute(
      "href",
      `/task/${id}/view`,
    );
    await expect(tab(page, "Task Details")).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(tab(page, "Reference Solutions")).toHaveAttribute(
      "aria-selected",
      "false",
    );

    await tab(page, "Reference Solutions").click();

    await page.waitForURL(`${baseURL}/task/${id}/reference-solutions`);
  });

  test("opens the view page from the View Task tab without a question", async ({
    page,
    baseURL,
  }) => {
    await page.getByTestId("task-instance-view-task-tab").click();

    await page.waitForURL(`${baseURL}/task/${task.id}/view`);
    await expectNotShown(form.confirmationModal);
  });

  test("shows no lock and no view-only notice for an editable task", async ({
    page,
  }) => {
    await expect(form.inputs.title).toBeEnabled();
    await expect(form.submitButton).toBeDisabled();
    await expect(page.getByText(lockedTitle)).toHaveCount(0);
    await expect(page.getByText(viewOnlyTitle)).toHaveCount(0);
  });

  test("offers Export and Delete in the actions menu of an editable task", async ({
    page,
  }) => {
    await page.getByTestId(`task-${task.id}-actions-dropdown-button`).click();

    await expect(
      page.getByTestId(`task-${task.id}-export-button`),
    ).toBeVisible();
    await expect(
      page.getByTestId(`task-${task.id}-delete-button`),
    ).toBeVisible();
  });

  test("shows a saved change in the heading, the tab title and the breadcrumb without a reload", async ({
    page,
  }) => {
    const title = `${task.title} saved`;
    const description = `${task.description} saved`;
    await form.inputs.title.fill(title);
    await form.inputs.description.fill(description);

    await form.submitButton.click();

    await expect(page.getByText(saveSuccess)).toBeVisible();
    await expect(paragraph(page, title)).toHaveCount(1);
    await expect(paragraph(page, description)).toHaveCount(1);
    await expect(page).toHaveTitle(`ClassMosaic - Edit Task - ${title}`);
    await expect(breadcrumb(page).getByRole("listitem")).toHaveText([
      "Home",
      "Tasks",
      title,
    ]);
  });

  test("shows a saved change in the task list", async ({ page }) => {
    const title = `${task.title} listed`;
    await form.inputs.title.fill(title);
    await form.submitButton.click();
    await expect(page.getByText(saveSuccess)).toBeVisible();

    await breadcrumb(page).getByRole("link", { name: "Tasks" }).click();

    const list = await TaskListPageModel.create(page);
    await expect(list.getTitleElementByTitle(title)).toBeVisible();
    await expect(page.getByText(task.title, { exact: true })).toHaveCount(0);
  });
});

test.describe("/task/{id}/detail page of a task of another user", () => {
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
    const task = await storedTask(request, apiURL, { isPublic: true });

    await page.goto(`${baseURL}/task/${task.id}/detail`);
    const form = await TaskFormFieldsPageModel.create(page);

    await expect(page.getByText(viewOnlyTitle)).toBeVisible();
    await expect(
      page.getByText(
        "You are viewing a public task created by another user. Only the creator can edit this task.",
      ),
    ).toBeVisible();
    await expect(form.inputs.title).toHaveValue(task.title);
    await expect(form.inputs.title).toBeDisabled();
    await expect(form.inputs.description).toBeDisabled();
    // the public switch and the editor button are not offered at all
    await expect(form.isPublic).toHaveCount(0);
    await expect(form.editButton).toHaveCount(0);
    await expect(form.submitButton).toHaveCount(0);
    await expect(page.getByText(lockedTitle)).toHaveCount(0);
  });
});
