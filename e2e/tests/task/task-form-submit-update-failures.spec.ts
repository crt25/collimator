/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { Page } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { TaskFormFieldsPageModel } from "./task-form-fields-page-model";
import { countRequests } from "./task-form-fields-helpers";
import { closeStudents, joinAsStudent } from "./solve-submit-helpers";
import {
  adminPage,
  createLessonWithTasks,
  failRequests,
  genericErrorText,
  inLessonWithStudentsText,
  isResponse,
  openStoredTask,
  otherUsersLessonText,
  readStored,
  routeEditor,
  saveErrorText,
  saveSuccess,
  taskPath,
} from "./task-form-submit-helpers";

const duplicateText =
  "Duplicate reference solutions detected. Please ensure all reference solutions are unique.";

const expectNoSuccess = async (page: Page) => {
  await expect(page.getByText(saveSuccess)).toHaveCount(0);
};

test.describe("/task/{id}/detail when the save fails", () => {
  let form: TaskFormFieldsPageModel;
  let taskId: number;
  let title: string;
  let changed: string;

  test.beforeEach(async ({ context, page, baseURL, request, apiURL }) => {
    await useAdminUser(context);
    await routeEditor(page);
    ({ form, taskId, title } = await openStoredTask(
      page,
      baseURL!,
      request,
      apiURL,
    ));
    changed = `${title} changed`;
    await form.inputs.title.fill(changed);
  });

  test.afterEach(async () => {
    await closeStudents();
  });

  const expectEditsKept = async () => {
    await expect(form.inputs.title).toHaveValue(changed);
    await expect(form.badge("title")).toBeVisible();
    await expect(form.submitButton).toBeEnabled();
  };

  const expectFormRebuilt = async () => {
    await expect(form.inputs.title).toHaveValue(title);
    await expect(form.allBadges).toHaveCount(0);
  };

  test("shows the error toast and keeps the edits when the server fails", async ({
    page,
  }) => {
    await failRequests(page, "PATCH", taskPath(taskId), { status: 500 });

    await form.submitButton.click();

    await expect(page.getByText(saveErrorText)).toBeVisible();
    await expectNoSuccess(page);
    await expectEditsKept();
  });

  test("shows the same error toast when the connection drops", async ({
    page,
  }) => {
    await failRequests(page, "PATCH", taskPath(taskId), "abort");

    await form.submitButton.click();

    await expect(page.getByText(saveErrorText)).toBeVisible();
    await expectNoSuccess(page);
    await expectEditsKept();
  });

  test("saves with the next submit after a failed one", async ({
    page,
    request,
    apiURL,
  }) => {
    const patches = countRequests(page, "PATCH", taskPath(taskId));
    await failRequests(page, "PATCH", taskPath(taskId), { status: 500 }, 1);
    await form.submitButton.click();
    await expect(page.getByText(saveErrorText)).toBeVisible();

    const saved = page.waitForResponse(isResponse("PATCH", taskPath(taskId)));
    await form.submitButton.click();

    expect((await saved).status()).toBe(200);
    await expect(page.getByText(saveSuccess)).toBeVisible();
    expect(patches.count).toBe(2);
    expect((await readStored(request, apiURL, taskId)).task.title).toBe(
      changed,
    );
  });

  test("shows the generic text for a duplicate reference solution and does not rebuild the form (known quirk?)", async ({
    page,
  }) => {
    await failRequests(page, "PATCH", taskPath(taskId), {
      status: 400,
      body: { errorCode: "DUPLICATE_REFERENCE_SOLUTION" },
    });

    await form.submitButton.click();

    await expect(page.getByText(saveErrorText)).toBeVisible();
    await expect(page.getByText(duplicateText)).toHaveCount(0);
    await expectEditsKept();
  });

  test("names the reason of a conflict with another user's lesson and rebuilds the form", async ({
    page,
  }) => {
    await failRequests(page, "PATCH", taskPath(taskId), {
      status: 409,
      body: { errorCode: "TASK_IN_OTHER_USERS_LESSON" },
    });

    await form.submitButton.click();

    await expect(page.getByText(otherUsersLessonText)).toBeVisible();
    await expectNoSuccess(page);
    await expectFormRebuilt();
    await expect(form.submitButton).toBeDisabled();
  });

  test("shows the generic text for a conflict without an error code and rebuilds the form", async ({
    page,
  }) => {
    await failRequests(page, "PATCH", taskPath(taskId), {
      status: 409,
      body: {},
    });

    await form.submitButton.click();

    await expect(page.getByText(genericErrorText)).toBeVisible();
    await expect(page.getByText(saveErrorText)).toHaveCount(0);
    await expectNoSuccess(page);
    await expectFormRebuilt();
  });

  test("signs the user out when the login is refused", async ({ page }) => {
    // the sign-out page would send the browser on to the identity provider
    await page.route("**/logout*", (route) =>
      route.fulfill({ contentType: "text/html", body: "<html></html>" }),
    );
    await failRequests(page, "PATCH", taskPath(taskId), { status: 401 });

    await form.submitButton.click();

    await page.waitForURL((url) => url.pathname === "/logout");
    await expect(page.getByText(saveErrorText)).toHaveCount(0);
    await expectNoSuccess(page);
  });

  test.describe("when the task was put into a lesson with students", () => {
    const putIntoLesson = async (
      browser: Parameters<typeof adminPage>[0],
      baseURL: string,
    ) => {
      const { context, page } = await adminPage(browser);

      try {
        const lesson = await createLessonWithTasks(page, baseURL, [taskId]);
        await joinAsStudent(browser, lesson, {
          stub: true,
          waitForApp: false,
        });
      } finally {
        await context.close();
      }
    };

    test("shows the reason, rebuilds the form with the stored task and locks it", async ({
      page,
      browser,
      baseURL,
    }) => {
      await putIntoLesson(browser, baseURL!);

      await form.submitButton.click();

      await expect(page.getByText(inLessonWithStudentsText)).toBeVisible();
      await expectNoSuccess(page);
      await expectFormRebuilt();
      await expect(page.getByText("Task is locked")).toBeVisible();
      await expect(form.inputs.title).toBeDisabled();
    });

    test("leaves the rebuilt form clean so that leaving needs no question", async ({
      page,
      browser,
      baseURL,
    }) => {
      await putIntoLesson(browser, baseURL!);
      await form.submitButton.click();
      await expect(page.getByText(inLessonWithStudentsText)).toBeVisible();
      await expectFormRebuilt();

      await page.getByRole("link", { name: "Tasks" }).click();

      await expect(page).toHaveURL(`${baseURL}/task`);
      await expect(form.confirmationModal).toHaveCount(0);
    });
  });
});
