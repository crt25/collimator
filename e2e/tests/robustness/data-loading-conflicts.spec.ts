/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  askToDeleteFromList,
  confirmButton,
  createStoredTask,
  deletedText,
  deleteFailedText,
  expectNotShown,
  genericApiErrorText,
  openTaskBank,
  routeRealTasks,
  taskPath,
  taskStatus,
  toast,
  unique,
} from "../task/task-list-helpers";
import { deleteTaskThroughApi } from "../task/task-detail-pages-helpers";
import {
  failRequests,
  openStoredTask,
  routeEditor,
  saveSuccess,
} from "../task/task-form-submit-helpers";
import {
  answerWith,
  gatewayAnswer,
  jsonAnswer,
  knownErrorTexts,
  watchConsole,
} from "./data-loading-helpers";

// Passes while the defect exists and fails once the assertion holds. Only wrap
// the assertion about the defect, after the setup has been asserted.
const expectKnownDefect = (assertion: Promise<unknown>): Promise<void> =>
  expect(assertion).rejects.toThrow();

test.describe("a delete which the server refuses", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  /** A stored task, listed alone, with its confirmation open. */
  const askToDelete = async (
    page: Parameters<typeof openTaskBank>[0],
    baseURL: string,
    request: Parameters<typeof createStoredTask>[0],
    apiURL: string,
  ) => {
    const taskId = await createStoredTask(request, apiURL, {
      title: unique("refused delete"),
      description: "A stored description.",
    });
    await routeRealTasks(page, [taskId]);

    return taskId;
  };

  const open = async (
    page: Parameters<typeof openTaskBank>[0],
    baseURL: string,
    taskId: number,
  ) => {
    await openTaskBank(page, baseURL);
    await askToDeleteFromList(page, taskId);
  };

  for (const [code, text] of Object.entries(knownErrorTexts)) {
    test(`shows the text of the code ${code} in a toast and keeps the task`, async ({
      page,
      baseURL,
      request,
      apiURL,
    }) => {
      const taskId = await askToDelete(page, baseURL!, request, apiURL);
      await failRequests(page, "DELETE", taskPath(taskId), {
        status: 409,
        body: { message: "refused by the test", errorCode: code },
      });
      await open(page, baseURL!, taskId);

      await confirmButton(page).click();

      await expect(toast(page, text)).toBeVisible();
      await expectNotShown(toast(page, deleteFailedText));
      await expectNotShown(toast(page, deletedText));
      await expect(page.getByTestId(`task-${taskId}-title`)).toBeVisible();
      expect(await taskStatus(request, apiURL, taskId)).toBe(200);
    });
  }

  test("shows the general text of the API for a code it does not know", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const taskId = await askToDelete(page, baseURL!, request, apiURL);
    await failRequests(page, "DELETE", taskPath(taskId), {
      status: 409,
      body: { message: "refused by the test", errorCode: "SOMETHING_NEW" },
    });
    await open(page, baseURL!, taskId);

    await confirmButton(page).click();

    await expect(toast(page, genericApiErrorText)).toBeVisible();
    await expectNotShown(toast(page, deleteFailedText));
  });

  test("shows the general text of the API when the conflict has no code", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const taskId = await askToDelete(page, baseURL!, request, apiURL);
    await failRequests(page, "DELETE", taskPath(taskId), {
      status: 409,
      body: { message: "refused by the test" },
    });
    await open(page, baseURL!, taskId);

    await confirmButton(page).click();

    await expect(toast(page, genericApiErrorText)).toBeVisible();
    await expectNotShown(toast(page, deleteFailedText));
  });

  for (const name of ["constructor", "toString"]) {
    test(`shows the general text of the API for the code ${name}, which is a name every object has (known defect)`, async ({
      page,
      baseURL,
      request,
      apiURL,
    }) => {
      const taskId = await askToDelete(page, baseURL!, request, apiURL);
      const refused = await answerWith(page, "DELETE", taskPath(taskId), {
        status: 409,
        contentType: "application/json",
        body: JSON.stringify({
          message: "refused by the test",
          errorCode: name,
        }),
      });
      await open(page, baseURL!, taskId);

      await confirmButton(page).click();

      // the question is closed: the page has handled the answer
      await expect(page.getByTestId("confirmation-modal")).toHaveCount(0);
      expect(refused.seen()).toBe(1);
      await expectNotShown(toast(page, deletedText));
      await expectNotShown(toast(page, deleteFailedText));
      await expect(page.getByTestId(`task-${taskId}-title`)).toBeVisible();
      // known defect: the text is looked up with `in`, which finds the
      // properties every object has, and the handler fails: no toast at all
      await expectKnownDefect(
        expect(toast(page, genericApiErrorText)).toBeVisible({ timeout: 2000 }),
      );
    });
  }

  test("writes a line to the console for every text it looks up (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const logs = watchConsole(page);
    const taskId = await askToDelete(page, baseURL!, request, apiURL);
    await failRequests(page, "DELETE", taskPath(taskId), {
      status: 409,
      body: { message: "refused by the test", errorCode: "USER_OWNS_CLASSES" },
    });
    await open(page, baseURL!, taskId);

    await confirmButton(page).click();

    await expect(toast(page, knownErrorTexts.USER_OWNS_CLASSES)).toBeVisible();
    expect(
      logs.lines.filter(
        (line) =>
          line.type === "log" &&
          line.text ===
            "Getting error message for error code: USER_OWNS_CLASSES",
      ),
    ).toHaveLength(1);
  });

  test("shows the delete error when a conflict arrives as a page of a gateway", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const taskId = await askToDelete(page, baseURL!, request, apiURL);
    await answerWith(page, "DELETE", taskPath(taskId), gatewayAnswer(409));
    await open(page, baseURL!, taskId);

    await confirmButton(page).click();

    await expect(toast(page, deleteFailedText)).toBeVisible();
    await expectNotShown(toast(page, genericApiErrorText));
    await expect(page.getByTestId(`task-${taskId}-title`)).toBeVisible();
  });

  test("shows the delete error for a server error", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const taskId = await askToDelete(page, baseURL!, request, apiURL);
    await answerWith(page, "DELETE", taskPath(taskId), jsonAnswer(500));
    await open(page, baseURL!, taskId);

    await confirmButton(page).click();

    await expect(toast(page, deleteFailedText)).toBeVisible();
    await expectNotShown(toast(page, deletedText));
    await expect(page.getByTestId(`task-${taskId}-title`)).toBeVisible();
  });

  test("shows the delete error and keeps a stale row when the answer is 204 without a body (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const taskId = await askToDelete(page, baseURL!, request, apiURL);
    // the task is really deleted, the answer the page gets has no body
    await page.route(
      (url) => url.pathname === taskPath(taskId),
      async (route) => {
        if (route.request().method() !== "DELETE") {
          return route.fallback();
        }
        await deleteTaskThroughApi(request, apiURL, taskId);
        await route.fulfill({
          status: 204,
          headers: { "Access-Control-Allow-Origin": "*" },
        });
      },
    );
    await open(page, baseURL!, taskId);

    await confirmButton(page).click();

    // the request layer returns nothing for 204; the caller reads the result
    // and fails, so the page reports a failure and does not refresh the list
    await expect(toast(page, deleteFailedText)).toBeVisible();
    await expectNotShown(toast(page, deletedText));
    expect(await taskStatus(request, apiURL, taskId)).toBe(404);
    await expect(page.getByTestId(`task-${taskId}-title`)).toBeVisible();
  });
});

test.describe("a save which the server refuses with a conflict", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("shows the text of the code and builds the form again", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await routeEditor(page);
    const { form, taskId, title } = await openStoredTask(
      page,
      baseURL!,
      request,
      apiURL,
    );
    await form.inputs.title.fill(`${title} changed`);
    await failRequests(page, "PATCH", taskPath(taskId), {
      status: 409,
      body: {
        message: "refused by the test",
        errorCode: "DUPLICATE_REFERENCE_SOLUTION",
      },
    });

    await form.submitButton.click();

    await expect(
      page.getByText(knownErrorTexts.DUPLICATE_REFERENCE_SOLUTION),
    ).toBeVisible();
    await expect(page.getByText(saveSuccess)).toHaveCount(0);
    // the form is built again from the stored task
    await expect(form.inputs.title).toHaveValue(title);
    await expect(form.submitButton).toBeDisabled();
  });
});
