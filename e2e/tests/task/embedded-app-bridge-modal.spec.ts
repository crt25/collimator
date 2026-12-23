import { Page } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { UserFormPageModel } from "../users/user-form-page-model";
import { UserListPageModel } from "../users/user-list-page-model";
import { openCreateForm, unique } from "./task-form-fields-helpers";
import { EditorDialogs, editText } from "./task-editor-dialogs-helpers";
import { chooseFrench, toasts } from "./task-view-helpers";
import { BridgeApp, push, routeBridgeApp } from "./embedded-app-bridge-helpers";
import { UserType } from "@/api/collimator/generated/models";

test.describe("the embedded app in the task editor", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  /** The create form with the stand-in app routed and its editor loaded. */
  const openEditor = async (
    page: Page,
    baseURL: string,
  ): Promise<{
    app: BridgeApp;
    form: Awaited<ReturnType<typeof openCreateForm>>;
    dialogs: EditorDialogs;
  }> => {
    const app = await routeBridgeApp(page);
    const form = await openCreateForm(page, baseURL);
    const dialogs = new EditorDialogs(page, form);

    return { app, form, dialogs };
  };

  test("reaches the app through the editor: Save asks it for the task and closes after the answer", async ({
    page,
    baseURL,
  }) => {
    const { app, form, dialogs } = await openEditor(page, baseURL!);
    await dialogs.openLoadedEditor();
    expect(app.requests("getTask")).toEqual([]);

    await dialogs.saveButton.click();

    await expect(dialogs.editor).toHaveCount(0);
    expect(app.requests("getTask")).toHaveLength(1);
    await expect(form.editButton).toHaveText(editText);
  });

  test("puts the mode in the path for the Scratch app and in crtMode for the Jupyter app, in the editor", async ({
    page,
    baseURL,
  }) => {
    const { app, form, dialogs } = await openEditor(page, baseURL!);
    await dialogs.openLoadedEditor();
    await expect(dialogs.editorFrame).toHaveCount(1);
    await dialogs.quitEditor();

    await form.setTaskType("JUPYTER");
    await dialogs.openLoadedEditor();

    await expect(dialogs.editorFrame).toHaveCount(1);
    const urls = app.served.map((served) => new URL(served));
    expect(urls.map((url) => url.pathname)).toEqual([
      "/scratch/edit",
      "/jupyter/lab/index.html",
    ]);
    expect(urls.map((url) => [...url.searchParams.entries()])).toEqual([
      [],
      [["crtMode", "edit"]],
    ]);
  });

  test("tells the failure of the app in a message with the error of the app", async ({
    page,
    baseURL,
  }) => {
    const { app, dialogs } = await openEditor(page, baseURL!);
    app.behave("getTask", "error");
    await dialogs.openLoadedEditor();

    await dialogs.saveButton.click();

    await expect(
      page.getByText("Cannot save task: the app refused getTask"),
    ).toBeVisible();
    await expect(dialogs.editor).toBeVisible();
    await expect(dialogs.saveButton).toBeEnabled();
    expect(app.requests("getTask")).toHaveLength(1);
  });

  test("tells the failure of the app in French when the page is in French", async ({
    page,
    baseURL,
  }) => {
    const { app, dialogs } = await openEditor(page, baseURL!);
    app.behave("getTask", "error");
    await chooseFrench(page);
    await dialogs.openLoadedEditor();

    await dialogs.saveButton.click();

    await expect(
      page.getByText(
        /Impossible de sauvegarder l.activité\s*: the app refused getTask/,
      ),
    ).toBeVisible();
    await expect(dialogs.saveButton).toBeEnabled();
    expect(app.requests("getTask")).toHaveLength(1);
  });

  test("keeps the editor open after a failure, and saves with a second click when the app works", async ({
    page,
    baseURL,
  }) => {
    const { app, form, dialogs } = await openEditor(page, baseURL!);
    app.behave("getTask", "error");
    await dialogs.openLoadedEditor();
    await dialogs.saveButton.click();
    await expect(
      page.getByText("Cannot save task: the app refused getTask"),
    ).toBeVisible();
    await expect(dialogs.saveButton).toBeEnabled();
    await expect(form.editButton).not.toHaveText(editText);

    app.behave("getTask", "ok");
    // the button ignores clicks for a moment after its result: click until the app was asked
    await expect(async () => {
      if (app.requests("getTask").length < 2) {
        await dialogs.saveButton.click();
      }
      expect(app.requests("getTask")).toHaveLength(2);
    }).toPass();

    await expect(dialogs.editor).toHaveCount(0);
    await expect(form.editButton).toHaveText(editText);
    expect(app.requests("getTask")).toHaveLength(2);
  });

  test("shows the success text of an export for sixty seconds and then removes it", async ({
    page,
    baseURL,
  }) => {
    await page.clock.install();
    const { app, dialogs } = await openEditor(page, baseURL!);
    await dialogs.openLoadedEditor();
    const download = page.waitForEvent("download");

    await dialogs.exportButton.click();

    expect((await download).suggestedFilename()).toBe(
      "exported-by-the-stub.sb3",
    );
    const message = page.getByText("Task created successfully");
    await expect(message).toBeVisible();
    expect(app.requests("exportTask")).toHaveLength(1);

    // the clock flows on its own after it was installed: keep a margin
    await page.clock.runFor(55_000);
    await expect(message).toBeVisible();

    await page.clock.runFor(8_000);
    await expect(message).toHaveCount(0);
  });

  test("removes the success text of an export as soon as it is closed", async ({
    page,
    baseURL,
  }) => {
    const { dialogs } = await openEditor(page, baseURL!);
    await dialogs.openLoadedEditor();

    await dialogs.exportButton.click();
    const message = page.getByText("Task created successfully");
    await expect(message).toBeVisible();
    await expect(toasts(page)).toHaveCount(1);

    await toasts(page).click();

    await expect(message).toHaveCount(0);
  });

  test("shows a failure of the app for sixty seconds as well", async ({
    page,
    baseURL,
  }) => {
    await page.clock.install();
    const { app, dialogs } = await openEditor(page, baseURL!);
    app.behave("exportTask", "error");
    await dialogs.openLoadedEditor();

    await dialogs.exportButton.click();

    const message = page.getByText(
      "Failed to export task: the app refused exportTask",
    );
    await expect(message).toBeVisible();
    await page.clock.runFor(55_000);
    await expect(message).toBeVisible();
    await page.clock.runFor(8_000);
    await expect(message).toHaveCount(0);
  });

  test("answers the app a request it sends itself even while the editor waits for an answer", async ({
    page,
    baseURL,
  }) => {
    const { app, dialogs } = await openEditor(page, baseURL!);
    app.behave("getTask", "hold");
    await dialogs.openLoadedEditor();
    await dialogs.saveButton.click();
    await app.waitForRequests("getTask", 1);

    const answer = await push(
      page,
      "postMessage",
      "{ title: '', message: '', type: 'info' }",
    );

    expect(answer).toEqual({ method: "postMessage", outcome: "ok" });
    await expect(dialogs.saveButton).toBeDisabled();
    app.release("getTask");
    await expect(dialogs.editor).toHaveCount(0);
  });
});

test.describe("the messages of the user form", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("shows a text given as a plain string unchanged, and the success text after a retry", async ({
    page,
    baseURL,
  }) => {
    await page.goto(`${baseURL}/user`);
    const list = await UserListPageModel.create(page);
    await list.createItem();
    const form = await UserFormPageModel.create(page);
    const stamp = unique("created user");
    await form.inputs.name.fill(stamp);
    await form.inputs.email.fill(
      `${stamp.replace(/\W+/g, ".")}@example.com`.toLowerCase(),
    );
    await form.setUserType(UserType.TEACHER);
    const isUsers = (url: URL): boolean => url.pathname === "/api/v0/users";
    const refuse = (
      route: Parameters<Parameters<Page["route"]>[1]>[0],
    ): Promise<void> =>
      route.request().method() === "POST"
        ? route.fulfill({
            status: 500,
            contentType: "application/json",
            body: JSON.stringify({ message: "refused by the test" }),
          })
        : route.fallback();
    await page.route(isUsers, refuse);

    await form.submitButton.click();

    await expect(page.getByText("Failed to create user")).toBeVisible();
    await expect(page).toHaveURL(/\/user\/create$/);
    await expect(form.form).toBeVisible();
    await expect(page.getByText("refused by the test")).toHaveCount(0);

    await page.unroute(isUsers, refuse);
    await form.submitButton.click();

    await expect(page.getByText("User created successfully")).toBeVisible();
    await expect(page).toHaveURL(/\/user$/);
  });
});
