import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import checkXPositionWithAssertion from "../sessions/tasks/scratch/check-x-position-with-assertion";
import {
  modalLocators,
  openLoadedModal,
  prepareModal,
  toasts,
} from "./solution-editor-modal-helpers";

const taskText = async (): Promise<string> =>
  (await checkXPositionWithAssertion.template()).toString("utf-8");

test.describe("the dialog of a reference solution loads its content", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("loads only the task into the app for an entry without a file", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const opened = await openLoadedModal(page, baseURL!, request, apiURL, {
      stored: false,
    });

    expect(opened.app.summary()).toEqual(["getHeight", "loadTask:en"]);
    expect(opened.app.requests("loadTask")[0].task).toBe(await taskText());
    await expect(opened.save).toBeEnabled();
  });

  test("loads the task and the stored file as a submission for an entry with a file", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const opened = await openLoadedModal(page, baseURL!, request, apiURL, {
      stored: true,
    });

    expect(opened.app.summary()).toEqual(["getHeight", "loadSubmission:en"]);
    const load = opened.app.requests("loadSubmission")[0];
    expect(load.task).toBe(await taskText());
    expect(load.submission).toBe(opened.content);
  });

  test("keeps the buttons which act on the app disabled until the app has answered the load", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const opened = await prepareModal(page, baseURL!, request, apiURL, {
      stored: false,
      before: (app) => app.behave("loadTask", "hold"),
    });

    await opened.open();
    await opened.app.waitForRequests("loadTask", 1);

    for (const button of [opened.import, opened.export, opened.save]) {
      await expect(button).toBeDisabled();
    }
    await expect(opened.cancel).toBeEnabled();

    opened.app.release("loadTask");

    for (const button of [opened.import, opened.export, opened.save]) {
      await expect(button).toBeEnabled();
    }
  });

  test("shows the reason in a toast when the task cannot be loaded, and enables the buttons anyway", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const opened = await prepareModal(page, baseURL!, request, apiURL, {
      stored: false,
      before: (app) => app.behave("loadTask", "error"),
    });

    await opened.open();

    await expect(
      page.getByText(
        "Cannot load content of the task: the app refused loadTask",
      ),
    ).toBeVisible();
    await expect(toasts(page)).toHaveCount(1);
    await expect(opened.save).toBeEnabled();
    await expect(opened.import).toBeEnabled();
    await expect(opened.export).toBeEnabled();
  });

  test("shows the reason in a toast when the stored file cannot be loaded, and enables the buttons anyway", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const opened = await prepareModal(page, baseURL!, request, apiURL, {
      stored: true,
      before: (app) => app.behave("loadSubmission", "error"),
    });

    await opened.open();

    await expect(
      page.getByText("Cannot load submission: the app refused loadSubmission"),
    ).toBeVisible();
    await expect(opened.save).toBeEnabled();
    await expect(opened.import).toBeEnabled();
    expect(opened.app.requests("loadTask")).toHaveLength(0);
  });

  test("loads the content of the entry which is opened next, not the one before", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const opened = await prepareModal(page, baseURL!, request, apiURL, {
      stored: true,
      count: 2,
    });
    const [first, second] = opened.entries;

    await opened.model.getEditSolutionButton(first.id).click();
    await expect(opened.save).toBeEnabled();
    await opened.app.waitForRequests("loadSubmission", 1);
    await opened.cancel.click();
    await opened.questionConfirm.click();
    await expect(opened.modal).toHaveCount(0);

    await opened.model.getEditSolutionButton(second.id).click();
    await expect(opened.save).toBeEnabled();
    await opened.app.waitForRequests("loadSubmission", 2);

    const loaded = opened.app
      .requests("loadSubmission")
      .map((request) => request.submission);
    expect(loaded).toEqual([first.content, second.content]);
  });
});

test.describe("the dialog of a reference solution shows what it was asked for", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("is hidden until the entry is opened and has Import, Export, Save and Cancel but no Reset", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const opened = await prepareModal(page, baseURL!, request, apiURL, {
      stored: false,
    });
    const locators = modalLocators(page);

    await expect(locators.modal).toBeHidden();

    await opened.open();
    await expect(opened.save).toBeEnabled();

    await expect(locators.import).toBeVisible();
    await expect(locators.export).toBeVisible();
    await expect(locators.save).toBeVisible();
    await expect(locators.cancel).toBeVisible();
    await expect(locators.reset).toHaveCount(0);
    await expect(locators.modal.getByRole("heading")).toHaveCount(0);
    await expect(locators.frame).toHaveCount(1);
  });

  test("cannot be opened for a second entry while it is open", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const opened = await prepareModal(page, baseURL!, request, apiURL, {
      stored: true,
      count: 2,
    });
    const [first, second] = opened.entries;

    await opened.model.getEditSolutionButton(first.id).click();
    await expect(opened.save).toBeEnabled();

    await expect(
      opened.model
        .getEditSolutionButton(second.id)
        .click({ trial: true, timeout: 2000 }),
    ).rejects.toThrow(/intercepts pointer events/);
    await expect(modalLocators(page).modal).toHaveCount(1);
  });
});
