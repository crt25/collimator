import { Page } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { TaskFormFieldsPageModel } from "../task/task-form-fields-page-model";
import { routeEditor, saveFromEditor } from "../task/task-form-submit-helpers";
import { SessionFormFieldsPageModel } from "./session-form-fields-page-model";
import { SessionListPageModel } from "./session-list-page-model";
import {
  clickRemove,
  expectKnownDefect,
  isRequestOf,
  leaveQuestion,
  openCreateForm,
  openLesson,
  saveError,
  saveSuccess,
  Setup,
  setupClassAndTasks,
  unique,
} from "./session-task-selection-helpers";

test.describe("/class/{id}/session/{id}/detail saving and leaving with changed tasks", () => {
  let setup: Setup;
  let [a, b, c]: number[] = [];

  test.beforeEach(async ({ context, request, apiURL }) => {
    await useAdminUser(context);
    setup = await setupClassAndTasks(request, apiURL, "flow", 3);
    [a, b, c] = setup.taskIds;
  });

  test("counts the form as saved after the tasks were saved and leaves without a question", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { form } = await openLesson(page, baseURL!, request, apiURL, setup, {
      taskIds: [a, b],
    });
    await clickRemove(page, form, a);
    await expect(form.selectedItems).toHaveCount(1);
    await expect(form.submitButton).toBeEnabled();

    await form.submitButton.click();

    await expect(page.getByText(saveSuccess)).toBeVisible();
    await expect(form.submitButton).toBeDisabled();
    await expect.poll(() => form.getSelectedTaskIds()).toEqual([b]);

    await page.getByRole("link", { name: "Lessons", exact: true }).click();

    await expect(page).toHaveURL(`${baseURL}/class/${setup.classId}/session`);
    await expect(form.confirmationModal).toHaveCount(0);
  });

  test("keeps the removal in the list and shows the error when the save fails", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { form, lesson } = await openLesson(
      page,
      baseURL!,
      request,
      apiURL,
      setup,
      { taskIds: [a, b] },
    );
    await page.route(
      (url) =>
        url.pathname ===
        `/api/v0/classes/${lesson.classId}/sessions/${lesson.sessionId}`,
      (route) =>
        route.request().method() === "PATCH"
          ? route.fulfill({ status: 500, body: "{}" })
          : route.fallback(),
    );
    await clickRemove(page, form, a);
    await expect(form.selectedItems).toHaveCount(1);

    await form.submitButton.click();

    await expect(page.getByText(saveError)).toBeVisible();
    await expect.poll(() => form.getSelectedTaskIds()).toEqual([b]);
    // known defect (the form fields of the lesson form): the form is reset to
    // the values which were not saved, so submit is disabled
    await expectKnownDefect(
      expect(form.submitButton).toBeEnabled({ timeout: 1000 }),
    );
  });

  test("still asks before leaving after the save of changed tasks failed", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { form, lesson } = await openLesson(
      page,
      baseURL!,
      request,
      apiURL,
      setup,
      { taskIds: [a, b] },
    );
    await page.route(
      (url) =>
        url.pathname ===
        `/api/v0/classes/${lesson.classId}/sessions/${lesson.sessionId}`,
      (route) =>
        route.request().method() === "PATCH"
          ? route.fulfill({ status: 500, body: "{}" })
          : route.fallback(),
    );
    await clickRemove(page, form, a);
    await form.submitButton.click();
    await expect(page.getByText(saveError)).toBeVisible();

    await page.getByRole("link", { name: "Lessons", exact: true }).click();

    // known defect: nothing was saved but no question is asked
    await expectKnownDefect(
      expect(form.confirmationModal).toBeVisible({ timeout: 1000 }),
    );
  });

  test("asks before leaving with changed tasks; cancel keeps the list and confirm leaves", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { form, lesson } = await openLesson(
      page,
      baseURL!,
      request,
      apiURL,
      setup,
      { taskIds: [a, b, c] },
    );
    const detail = `${baseURL}/class/${setup.classId}/session/${lesson.sessionId}/detail`;
    await clickRemove(page, form, b);
    await expect(form.selectedItems).toHaveCount(2);

    await page.getByRole("link", { name: "Lessons", exact: true }).click();

    await expect(form.confirmationModal).toBeVisible();
    await expect(form.confirmationModal).toContainText(leaveQuestion);
    await form.cancel();
    await expect(page).toHaveURL(detail);
    await expect.poll(() => form.getSelectedTaskIds()).toEqual([a, c]);
    await expect(form.submitButton).toBeEnabled();

    await page.getByRole("link", { name: "Lessons", exact: true }).click();
    await expect(form.confirmationModal).toBeVisible();
    await form.confirm();

    await expect(page).toHaveURL(`${baseURL}/class/${setup.classId}/session`);
  });

  test("asks before the back button leaves a form with changed tasks and keeps the list on cancel", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { form } = await openLesson(page, baseURL!, request, apiURL, setup, {
      taskIds: [a, b, c],
    });
    await clickRemove(page, form, c);
    await expect(form.selectedItems).toHaveCount(2);

    await page.goBack();

    await expect(form.confirmationModal).toBeVisible();
    await form.cancel();
    await expect.poll(() => form.getSelectedTaskIds()).toEqual([a, b]);
    await expect(form.submitButton).toBeEnabled();
  });

  test("keeps the id of a task the task list lacks in the next save and shows the others", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await page.route(
      (url) => url.pathname === "/api/v0/tasks",
      async (route) => {
        if (route.request().method() !== "GET") {
          await route.fallback();
          return;
        }
        const response = await route.fetch();
        const tasks = (await response.json()) as { id: number }[];
        await route.fulfill({
          response,
          json: tasks.filter((task) => task.id !== b),
        });
      },
    );
    const { form, lesson } = await openLesson(
      page,
      baseURL!,
      request,
      apiURL,
      setup,
      { taskIds: [a, b, c], shownCount: 2 },
    );
    // the form shows the two tasks the list knows
    await expect.poll(() => form.getSelectedTaskIds()).toEqual([a, c]);
    await form.inputs.title.fill(unique("renamed lesson"));
    const patch = page.waitForRequest(
      isRequestOf(
        "PATCH",
        `/api/v0/classes/${lesson.classId}/sessions/${lesson.sessionId}`,
      ),
    );

    await form.submitButton.click();

    // undecided (as the form fields): the hidden id is sent again
    expect((await patch).postDataJSON().taskIds).toEqual([a, b, c]);
  });
});

test.describe("loading the task list of the lesson form", () => {
  let setup: Setup;

  test.beforeEach(async ({ context, request, apiURL }) => {
    await useAdminUser(context);
    setup = await setupClassAndTasks(request, apiURL, "loading", 2);
  });

  test("shows the form only after the task list has arrived", async ({
    page,
    baseURL,
  }) => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(
      (url) => url.pathname === "/api/v0/tasks",
      async (route) => {
        if (route.request().method() !== "GET") {
          await route.fallback();
          return;
        }
        await gate;
        await route.fallback();
      },
    );
    const asked = page.waitForRequest(isRequestOf("GET", "/api/v0/tasks"));
    await page.goto(`${baseURL}/class/${setup.classId}/session`);
    const list = await SessionListPageModel.create(page);

    await list.createItem();
    await asked;

    await expect(page).toHaveURL(/\/session\/create$/);
    await expect(page.getByTestId("session-form")).toHaveCount(0);

    release();

    const form = await waitForForm(page);
    await expect(form.inputs.addTaskSelect).toBeVisible();
  });

  test("offers the tasks again after a failed load once the page is opened again", async ({
    page,
    baseURL,
  }) => {
    let fail = true;
    await page.route(
      (url) => url.pathname === "/api/v0/tasks",
      (route) =>
        fail && route.request().method() === "GET"
          ? route.fulfill({ status: 500, body: "{}" })
          : route.fallback(),
    );
    await page.goto(`${baseURL}/class/${setup.classId}/session`);
    const list = await SessionListPageModel.create(page);
    await list.createItem();
    await expect(page).toHaveURL(/\/session\/create$/);
    await expect(page.getByTestId("session-form")).toHaveCount(0);

    fail = false;
    const form = await openCreateForm(page, baseURL!, setup.classId);

    await expect(form.inputs.addTaskSelect).toBeVisible();
    await form.setTask(setup.taskIds[0].toString());
    await expect(form.selectedItems).toHaveCount(1);
  });
});

const waitForForm = async (page: Page): Promise<SessionFormFieldsPageModel> =>
  SessionFormFieldsPageModel.create(page);

test.describe("the Create Task button of the lesson form", () => {
  let setup: Setup;
  let [a, b]: number[] = [];

  test.beforeEach(async ({ context, request, apiURL }) => {
    await useAdminUser(context);
    setup = await setupClassAndTasks(request, apiURL, "create task", 2);
    [a, b] = setup.taskIds;
  });

  const createTaskInTaskForm = async (
    page: Page,
    title: string,
  ): Promise<void> => {
    const taskForm = await TaskFormFieldsPageModel.create(page);
    await taskForm.inputs.title.fill(title);
    await taskForm.inputs.description.fill(`${title} description`);
    await saveFromEditor(taskForm);
    const created = page.waitForResponse(
      (response) =>
        response.request().method() === "POST" &&
        new URL(response.url()).pathname === "/api/v0/tasks",
    );
    await taskForm.submitButton.click();
    expect((await created).status()).toBe(201);
  };

  test("opens the task form with the address of the lesson form and returns there with the new task offered", async ({
    page,
    baseURL,
  }) => {
    await routeEditor(page);
    await openCreateForm(page, baseURL!, setup.classId);
    const returnPath = `/class/${setup.classId}/session/create`;

    await page.getByTestId("task-create-button").click();

    await expect(page).toHaveURL(
      `${baseURL}/task/create?returnUrl=${encodeURIComponent(returnPath)}`,
    );
    const title = unique("returned task");
    await createTaskInTaskForm(page, title);

    await expect(page).toHaveURL(`${baseURL}${returnPath}`);
    const back = await waitForForm(page);
    await expect(back.inputs.addTaskSelect).toBeVisible();
    await back.inputs.addTaskSelect.click();
    await expect(back.options.filter({ hasText: title })).toHaveCount(1);
  });

  test("asks before the task form is opened from a changed list and stays on the lesson form on cancel", async ({
    page,
    baseURL,
  }) => {
    const form = await openCreateForm(page, baseURL!, setup.classId);
    await form.setTask(a.toString());
    await expect(form.selectedItems).toHaveCount(1);

    await page.getByTestId("task-create-button").click();

    await expect(form.confirmationModal).toBeVisible();
    await expect(page).toHaveURL(
      `${baseURL}/class/${setup.classId}/session/create`,
    );
    await form.cancel();
    await expect.poll(() => form.getSelectedTaskIds()).toEqual([a]);
    await expect(page).toHaveURL(
      `${baseURL}/class/${setup.classId}/session/create`,
    );
  });

  test("opens the task form from a clean lesson form without a question", async ({
    page,
    baseURL,
  }) => {
    const form = await openCreateForm(page, baseURL!, setup.classId);

    await page.getByTestId("task-create-button").click();

    await expect(page).toHaveURL(/\/task\/create\?returnUrl=/);
    await expect(form.confirmationModal).toHaveCount(0);
  });

  // The unsaved list and title are not carried through the task form: after
  // the return the lesson form is empty again. Undecided.
  test("loses the unsaved list and title when the task form is used (known quirk?)", async ({
    page,
    baseURL,
  }) => {
    await routeEditor(page);
    const form = await openCreateForm(page, baseURL!, setup.classId);
    await form.inputs.title.fill("an unsaved title");
    await form.setTask(b.toString());
    await expect(form.selectedItems).toHaveCount(1);
    await page.getByTestId("task-create-button").click();
    await expect(form.confirmationModal).toBeVisible();
    await form.confirm();
    await expect(page).toHaveURL(/\/task\/create\?returnUrl=/);

    await createTaskInTaskForm(page, unique("lost work task"));

    await expect(page).toHaveURL(
      `${baseURL}/class/${setup.classId}/session/create`,
    );
    await expect(form.inputs.title).toBeVisible();
    await expect(form.inputs.title).toHaveValue("");
    await expect(form.selectedItems).toHaveCount(0);
  });

  test("returns to the detail form of a lesson with the new task offered and the stored list intact", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await routeEditor(page);
    const { lesson } = await openLesson(
      page,
      baseURL!,
      request,
      apiURL,
      setup,
      {
        taskIds: [a],
      },
    );
    const returnPath = `/class/${setup.classId}/session/${lesson.sessionId}/detail`;

    await page.getByTestId("task-create-button").click();

    await expect(page).toHaveURL(
      `${baseURL}/task/create?returnUrl=${encodeURIComponent(returnPath)}`,
    );
    await createTaskInTaskForm(page, unique("detail returned task"));

    await expect(page).toHaveURL(`${baseURL}${returnPath}`);
    const form = await waitForForm(page);
    await expect(form.inputs.title).not.toHaveValue("");
    await expect(form.selectedItems).toHaveCount(1);
    await expect.poll(() => form.getSelectedTaskIds()).toEqual([a]);
  });
});
