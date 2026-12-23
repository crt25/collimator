/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { Page } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { TaskFormFieldsPageModel } from "./task-form-fields-page-model";
import { openCreateForm } from "./task-form-fields-helpers";
import {
  createFormWithFile,
  createLessonWithTasks,
  createStoredTask,
  failRequests,
  fileRequiredText,
  findTasks,
  holdRequests,
  isResponse,
  otherUsersLessonText,
  routeEditor,
  saveErrorText,
  saveFromEditor,
  saveSuccess,
  tasksPath,
  unique,
} from "./task-form-submit-helpers";
import { countRequests, expectKnownDefect } from "./task-form-fields-helpers";

const fillText = async (form: TaskFormFieldsPageModel, title: string) => {
  await form.inputs.title.fill(title);
  await form.inputs.description.fill(`${title} description`);
};

// a click on the toast's own area is not needed: the toast text is read once
// the error toast shows, which means the page handled the failed save
const expectNoSuccess = async (page: Page) => {
  await expect(page.getByText(saveSuccess)).toHaveCount(0);
};

test.describe("/task/create without a task file", () => {
  let form: TaskFormFieldsPageModel;

  test.beforeEach(async ({ context, page, baseURL }) => {
    await useAdminUser(context);
    await routeEditor(page);
    form = await openCreateForm(page, baseURL!);
  });

  test("shows the file message twice and sends nothing", async ({
    page,
    baseURL,
  }) => {
    const posts = countRequests(page, "POST", tasksPath);
    await fillText(form, unique("no file"));

    await form.submitButton.click();

    await expect(page.getByText(fileRequiredText)).toHaveCount(2);
    await expect(form.error(fileRequiredText)).toHaveCount(1);
    expect(posts.count).toBe(0);
    await expect(page).toHaveURL(`${baseURL}/task/create`);
  });

  test("shows only the field errors when the text is invalid as well", async ({
    page,
  }) => {
    const posts = countRequests(page, "POST", tasksPath);
    await form.inputs.description.fill("A description.");

    await form.submitButton.click();

    await expect(form.error("Title is a required field")).toBeVisible();
    await expect(page.getByText(fileRequiredText)).toHaveCount(0);
    expect(posts.count).toBe(0);
  });

  test("saves with the next submit once a file was made", async ({ page }) => {
    const posts = countRequests(page, "POST", tasksPath);
    await fillText(form, unique("file later"));
    await form.submitButton.click();
    await expect(form.error(fileRequiredText)).toBeVisible();

    await saveFromEditor(form);

    await expect(form.error(fileRequiredText)).toHaveCount(0);
    const created = page.waitForResponse(isResponse("POST", tasksPath));
    await form.submitButton.click();
    expect((await created).status()).toBe(201);
    expect(posts.count).toBe(1);
  });
});

test.describe("/task/create when the save fails", () => {
  let form: TaskFormFieldsPageModel;
  let title: string;

  test.beforeEach(async ({ context, page, baseURL }) => {
    await useAdminUser(context);
    title = unique("failing task");
    ({ form } = await createFormWithFile(page, baseURL!, title));
  });

  const expectWorkKept = async (page: Page, baseURL: string) => {
    await expect(page).toHaveURL(`${baseURL}/task/create`);
    await expect(form.inputs.title).toHaveValue(title);
    await expect(form.inputs.description).toHaveValue(`${title} description`);
    await expect(form.editButton).toHaveText(
      "Edit task in external application",
    );
    await expect(form.submitButton).toBeEnabled();
  };

  test("shows the error toast and keeps the work when the server fails", async ({
    page,
    baseURL,
  }) => {
    await failRequests(page, "POST", tasksPath, { status: 500 });

    await form.submitButton.click();

    await expect(page.getByText(saveErrorText)).toBeVisible();
    await expectNoSuccess(page);
    await expectWorkKept(page, baseURL!);
  });

  test("shows the same error toast when the connection drops", async ({
    page,
    baseURL,
  }) => {
    await failRequests(page, "POST", tasksPath, "abort");

    await form.submitButton.click();

    await expect(page.getByText(saveErrorText)).toBeVisible();
    await expectNoSuccess(page);
    await expectWorkKept(page, baseURL!);
  });

  test("saves once with the next submit after a failed one", async ({
    page,
    request,
    apiURL,
  }) => {
    await failRequests(page, "POST", tasksPath, { status: 500 }, 1);
    await form.submitButton.click();
    await expect(page.getByText(saveErrorText)).toBeVisible();

    const created = page.waitForResponse(isResponse("POST", tasksPath));
    await form.submitButton.click();

    expect((await created).status()).toBe(201);
    await expect(page.getByText(saveSuccess)).toBeVisible();
    expect(await findTasks(request, apiURL, title)).toHaveLength(1);
  });

  test("still asks before leaving after a failed save", async ({
    page,
    baseURL,
  }) => {
    await failRequests(page, "POST", tasksPath, { status: 500 });
    await form.submitButton.click();
    await expect(page.getByText(saveErrorText)).toBeVisible();

    await page.getByRole("link", { name: "Tasks" }).click();

    await expect(form.confirmationModal).toBeVisible();
    await expect(page).toHaveURL(`${baseURL}/task/create`);
  });

  test("names the reason of a conflict and keeps the work", async ({
    page,
    baseURL,
  }) => {
    await failRequests(page, "POST", tasksPath, {
      status: 409,
      body: { errorCode: "TASK_IN_OTHER_USERS_LESSON" },
    });

    await form.submitButton.click();

    await expect(page.getByText(otherUsersLessonText)).toBeVisible();
    await expect(page.getByText(saveErrorText)).toHaveCount(0);
    await expectNoSuccess(page);
    await expectWorkKept(page, baseURL!);
  });

  test("signs the user out when the login is refused", async ({ page }) => {
    // the sign-out page would send the browser on to the identity provider
    await page.route("**/logout*", (route) =>
      route.fulfill({ contentType: "text/html", body: "<html></html>" }),
    );
    await failRequests(page, "POST", tasksPath, { status: 401 });

    await form.submitButton.click();

    await page.waitForURL((url) => url.pathname === "/logout");
    await expect(page.getByText(saveErrorText)).toHaveCount(0);
    await expectNoSuccess(page);
  });
});

test.describe("/task/create while the save is running", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  // Nothing written says a second click should be ignored, but the project's
  // own button locks itself while its action runs, and this one does not.
  test("sends a second create when submit is clicked again while the first runs (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const title = unique("double task");
    const { form } = await createFormWithFile(page, baseURL!, title);
    const posts = countRequests(page, "POST", tasksPath);
    const gate = await holdRequests(page, "POST", tasksPath);

    await form.submitButton.click();
    await expect.poll(() => posts.count).toBe(1);
    await expect(form.submitButton).toBeEnabled();
    await form.submitButton.click();
    await expect.poll(() => posts.count).toBe(2);
    gate.release();

    await expect(page.getByText(saveSuccess).first()).toBeVisible();
    await expect
      .poll(async () => (await findTasks(request, apiURL, title)).length)
      .toBe(2);
    await expectKnownDefect(
      expect
        .poll(async () => (await findTasks(request, apiURL, title)).length, {
          timeout: 1000,
        })
        .toBe(1),
    );
  });
});

test.describe("/class/{id}/session/{id}/task/create submitting", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  const openLessonForm = async (
    page: Page,
    baseURL: string,
    request: Parameters<typeof createStoredTask>[0],
    apiURL: string,
  ) => {
    const storedTitle = unique("lesson task");
    const storedId = await createStoredTask(request, apiURL, {
      title: storedTitle,
      description: "A description.",
    });
    const lesson = await createLessonWithTasks(page, baseURL, [storedId]);
    await routeEditor(page);
    await page.goto(
      `${baseURL}/class/${lesson.classId}/session/${lesson.sessionId}/task/create`,
    );
    const form = await TaskFormFieldsPageModel.create(page);

    return { form, lesson, storedTitle };
  };

  test("stays on the page, resets the form and creates another task with the next submit", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { form, lesson } = await openLessonForm(
      page,
      baseURL!,
      request,
      apiURL,
    );
    const first = unique("first lesson task");
    const second = unique("second lesson task");
    const patches = { count: 0 };
    page.on("request", (sent) => {
      if (sent.method() === "PATCH" && sent.url().includes(tasksPath)) {
        patches.count++;
      }
    });
    const posts = countRequests(page, "POST", tasksPath);
    const formUrl = `${baseURL}/class/${lesson.classId}/session/${lesson.sessionId}/task/create`;
    await fillText(form, first);
    await saveFromEditor(form);

    await form.submitButton.click();

    await expect(page.getByText(saveSuccess)).toBeVisible();
    await expect(page).toHaveURL(formUrl);
    await expect(form.submitButton).toBeDisabled();
    await expect(form.inputs.title).toHaveValue(first);

    await form.inputs.title.fill(second);
    await expect(form.submitButton).toBeEnabled();
    const created = page.waitForResponse(isResponse("POST", tasksPath));
    await form.submitButton.click();

    expect((await created).status()).toBe(201);
    expect(posts.count).toBe(2);
    expect(patches.count).toBe(0);
    expect(await findTasks(request, apiURL, first)).toHaveLength(1);
    expect(await findTasks(request, apiURL, second)).toHaveLength(1);
  });

  // Quirk: the page is called "Create Task" under the lesson, but the task it
  // creates is not added to the lesson. No document says which is intended.
  test("does not add the created task to the lesson (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { form, lesson, storedTitle } = await openLessonForm(
      page,
      baseURL!,
      request,
      apiURL,
    );
    const title = unique("outside lesson task");
    await fillText(form, title);
    await saveFromEditor(form);
    await form.submitButton.click();
    await expect(page.getByText(saveSuccess)).toBeVisible();

    await page.goto(
      `${baseURL}/class/${lesson.classId}/session/${lesson.sessionId}/task`,
    );

    await expect(page.getByText(storedTitle)).toBeVisible();
    await expect(page.getByText(title)).toHaveCount(0);
    expect(await findTasks(request, apiURL, title)).toHaveLength(1);
  });
});
