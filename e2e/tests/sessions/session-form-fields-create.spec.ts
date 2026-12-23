import { Response } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { SessionFormFieldsPageModel } from "./session-form-fields-page-model";
import {
  countRequests,
  createError,
  createStoredClass,
  createStoredTasks,
  expectKnownDefect,
  openCreateForm,
  unique,
} from "./session-form-fields-helpers";

const isCreate =
  (classId: number) =>
  (response: Response): boolean =>
    response.request().method() === "POST" &&
    new URL(response.url()).pathname === `/api/v0/classes/${classId}/sessions`;

test.describe("/class/{id}/session/create saving", () => {
  let form: SessionFormFieldsPageModel;
  let classId: number;
  let taskIds: number[];
  let taskTitles: string[];

  const fillValid = async (): Promise<void> => {
    await form.inputs.title.fill("a title");
    await form.inputs.description.fill("a description");
    await form.setSessionSharingType(true);
  };

  test.beforeEach(async ({ context, request, apiURL }) => {
    await useAdminUser(context);
    classId = await createStoredClass(request, apiURL, unique("saving"));
    taskTitles = [unique("saving task a"), unique("saving task b")];
    taskIds = await createStoredTasks(request, apiURL, taskTitles);
  });

  test("sends the entered values, the tasks in order and the anonymous type", async ({
    page,
    baseURL,
  }) => {
    form = await openCreateForm(page, baseURL!, classId);
    await form.inputs.title.fill("anonymous lesson");
    await form.inputs.description.fill("an anonymous description");
    await form.setSessionSharingType(true);
    await form.setTask(taskIds[1].toString());
    await form.setTask(taskIds[0].toString());
    await expect(form.selectedItems).toHaveCount(2);

    const response = page.waitForResponse(isCreate(classId));
    await form.submitButton.click();

    expect((await response).request().postDataJSON()).toEqual({
      title: "anonymous lesson",
      description: "an anonymous description",
      taskIds: [taskIds[1], taskIds[0]],
      isAnonymous: true,
    });
  });

  test("sends the private type as not anonymous", async ({ page, baseURL }) => {
    form = await openCreateForm(page, baseURL!, classId);
    await form.inputs.title.fill("private lesson");
    await form.inputs.description.fill("a private description");
    await form.setSessionSharingType(false);

    const response = page.waitForResponse(isCreate(classId));
    await form.submitButton.click();

    expect((await response).request().postDataJSON()).toEqual({
      title: "private lesson",
      description: "a private description",
      taskIds: [],
      isAnonymous: false,
    });
  });

  test("disables submit while the lesson is being saved and sends it once", async ({
    page,
    baseURL,
  }) => {
    const posts = countRequests(
      page,
      "POST",
      `/api/v0/classes/${classId}/sessions`,
    );
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(
      (url) => url.pathname === `/api/v0/classes/${classId}/sessions`,
      async (route) => {
        if (route.request().method() !== "POST") {
          await route.fallback();
          return;
        }
        await gate;
        await route.continue();
      },
    );
    form = await openCreateForm(page, baseURL!, classId);
    await fillValid();

    await form.submitButton.click();

    await expect(form.submitButton).toBeDisabled();
    // a second send by the keyboard, while the first one is still running
    await form.inputs.title.press("Enter");
    release();
    await expect(page).toHaveURL(/\/session\/\d+\/detail$/);
    expect(posts.count).toBe(1);
  });

  test("keeps the typed values and shows the error when the lesson cannot be created", async ({
    page,
    baseURL,
  }) => {
    await page.route(
      (url) => url.pathname === `/api/v0/classes/${classId}/sessions`,
      (route) =>
        route.request().method() === "POST"
          ? route.fulfill({ status: 500, body: "{}" })
          : route.fallback(),
    );
    form = await openCreateForm(page, baseURL!, classId);
    await fillValid();

    await form.submitButton.click();

    await expect(page.getByText(createError)).toBeVisible();
    await expect(form.inputs.title).toHaveValue("a title");
    await expect(form.inputs.description).toHaveValue("a description");
    await expect(form.sharingTypeText).toHaveText("Anonymous");
    await expect(page).toHaveURL(/\/session\/create$/);
    // known defect: the form is reset to the values which were not saved, so
    // it reads clean and submit is disabled; the task form stays dirty
    await expectKnownDefect(
      expect(form.submitButton).toBeEnabled({ timeout: 1000 }),
    );
  });

  test("goes to the detail page of the new lesson without asking", async ({
    page,
    baseURL,
  }) => {
    form = await openCreateForm(page, baseURL!, classId);
    await fillValid();

    const response = page.waitForResponse(isCreate(classId));
    await form.submitButton.click();
    const sessionId = (await (await response).json()).id;

    await expect(page).toHaveURL(
      `${baseURL}/class/${classId}/session/${sessionId}/detail`,
    );
    await expect(form.confirmationModal).toHaveCount(0);
  });

  test("shows no form when the task list cannot be loaded", async ({
    page,
    baseURL,
  }) => {
    await page.route(
      (url) => url.pathname === "/api/v0/tasks",
      (route) => route.fulfill({ status: 500, body: "{}" }),
    );

    await page.goto(`${baseURL}/class/${classId}/session`);
    await page.getByTestId("session-create-button").click();

    await expect(page).toHaveURL(/\/session\/create$/);
    await expect(page.getByTestId("session-form")).toHaveCount(0);
    await expect(page.getByText("Create Lesson").first()).toBeVisible();
  });
});
