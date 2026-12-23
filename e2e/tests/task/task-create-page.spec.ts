import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import checkXPositionWithAssertion from "../sessions/tasks/scratch/check-x-position-with-assertion";
import { TaskFormFieldsPageModel } from "./task-form-fields-page-model";
import { countRequests, openCreateForm } from "./task-form-fields-helpers";
import { TaskListPageModel } from "./task-list-page-model";
import { holdMatching } from "./task-create-helpers";
import {
  findTasks,
  isResponse,
  readStored,
  routeEditor,
  saveFromEditor,
  tasksPath,
  unique,
} from "./task-form-submit-helpers";

test.describe("/task/create creating a task", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("creates a task with the typed text and one initial solution from the real editor", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const title = unique("real editor task");
    const form = await openCreateForm(page, baseURL!);
    await form.inputs.title.fill(title);
    await form.inputs.description.fill(`${title} description`);
    await form.openEditTaskModal();
    const chooser = page.waitForEvent("filechooser");
    await form.importTask();
    await (
      await chooser
    ).setFiles({
      name: "task template",
      mimeType: checkXPositionWithAssertion.mimeType.template,
      buffer: await checkXPositionWithAssertion.template(),
    });
    await form.saveTask();
    const posts = countRequests(page, "POST", tasksPath);
    const created = page.waitForResponse(isResponse("POST", tasksPath));

    await form.submitButton.click();

    const response = await created;
    expect(response.status()).toBe(201);
    const task = await response.json();
    expect(task).toMatchObject({
      title,
      description: `${title} description`,
      type: "SCRATCH",
      isPublic: false,
    });
    // the file parts of a request made by the browser cannot be read back, so
    // the solutions are read from the stored task
    const stored = await readStored(request, apiURL, task.id);
    expect(stored.task).toMatchObject({
      title,
      type: "SCRATCH",
      isPublic: false,
    });
    expect(stored.solutions).toHaveLength(1);
    expect(stored.solutions[0].isInitial).toBe(true);
    await expect(page).toHaveURL(`${baseURL}/task/${task.id}/detail`);
    expect(posts.count).toBe(1);
    const found = await findTasks(request, apiURL, title);
    expect(found.map((listed) => listed.id)).toEqual([task.id]);
  });

  // The create refreshes the reads of the created task but puts nothing into
  // the key which the detail page reads: the page waits for a read of its own.
  test("loads the detail page of the created task with a read of its own and lists the task", async ({
    page,
    baseURL,
  }) => {
    const title = unique("cached task");
    await routeEditor(page);
    const form = await openCreateForm(page, baseURL!);
    await form.inputs.title.fill(title);
    await form.inputs.description.fill(`${title} description`);
    await saveFromEditor(form);
    const held = await holdMatching(
      page,
      /^\/api\/v0\/tasks\/\d+\/with-reference-solutions$/,
    );
    const created = page.waitForResponse(isResponse("POST", tasksPath));

    await form.submitButton.click();

    const id = (await (await created).json()).id;
    await expect(page).toHaveURL(`${baseURL}/task/${id}/detail`);
    await expect(page.getByTestId("task-form")).toHaveCount(0);
    held.release();
    const detail = await TaskFormFieldsPageModel.create(page);
    await expect(detail.inputs.title).toHaveValue(title);
    await expect(detail.inputs.description).toHaveValue(`${title} description`);

    await page
      .getByRole("navigation", { name: "breadcrumb" })
      .getByRole("link", { name: "Tasks" })
      .click();
    const list = await TaskListPageModel.create(page);

    await expect(list.getTitleElementByTitle(title)).toHaveCount(1);
  });
});
