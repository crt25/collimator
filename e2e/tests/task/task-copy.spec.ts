import fs from "fs";
import { BrowserContext, Page } from "@playwright/test";
import { adminFile, useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { FakeEditor } from "./task-fake-editor";
import {
  createTaskWithFakeEditor,
  openTaskDetail,
} from "./task-form-with-editor";
import { TaskCopyPageModel } from "./task-copy-page-model";
import { TaskListPageModel } from "./task-list-page-model";

const sourceTitle = "source task";
const copySuccess = "Task copied successfully";
const copyError = "Failed to copy task. Please try again.";
const copyUrl = /\/api\/v0\/tasks\/\d+\/copy$/;

/** Changes fields of the task the detail page loads. */
const patchLoadedTask = (
  page: Page,
  taskId: number,
  patch: Record<string, unknown>,
): Promise<unknown> =>
  page.route(
    `**/api/v0/tasks/${taskId}/with-reference-solutions`,
    async (route) => {
      const response = await route.fetch();
      const json = await response.json();
      return route.fulfill({ response, json: { ...json, ...patch } });
    },
  );

/**
 * Keeps the admin's session but stores the role TEACHER: the frontend then
 * shows what a teacher sees. The backend still answers as for the admin.
 */
const useTeacherView = async (context: BrowserContext): Promise<void> => {
  const storage = JSON.parse(fs.readFileSync(adminFile, "utf-8")) as Record<
    string,
    string
  >;
  const state = JSON.parse(storage.authenticationState);
  storage.authenticationState = JSON.stringify({ ...state, role: "TEACHER" });

  await context.addInitScript((values: Record<string, string>) => {
    if (window.location.hostname === "localhost") {
      for (const [key, value] of Object.entries(values)) {
        window.localStorage.setItem(key, value);
      }
    }
  }, storage);
};

test.describe("/task/[taskId]/detail copy task", () => {
  let taskId: number;
  let copy: TaskCopyPageModel;

  test.beforeEach(async ({ context, page, baseURL }) => {
    await useAdminUser(context);
    const editor = await FakeEditor.route(page);

    taskId = await createTaskWithFakeEditor(page, baseURL!, editor, {
      title: sourceTitle,
      description: "source description",
    });
    copy = TaskCopyPageModel.attach(page);
    await openTaskDetail(page, baseURL!, taskId);
  });

  test("suggests a title based on the source title", async () => {
    await copy.open(taskId);

    await expect(copy.titleInput).toHaveValue(`Copy of ${sourceTitle}`);
    await expect(copy.confirmButton).toBeEnabled();
  });

  test("cannot confirm an empty or blank title", async () => {
    await copy.open(taskId);

    await copy.titleInput.fill("");
    await expect(copy.confirmButton).toBeDisabled();
    await copy.titleInput.fill("   ");
    await expect(copy.confirmButton).toBeDisabled();
  });

  test("creates the copy with the trimmed title and lists it", async ({
    page,
    baseURL,
  }) => {
    await copy.open(taskId);
    await copy.titleInput.fill("  my copy  ");

    const request = page.waitForRequest((r) => copyUrl.test(r.url()));

    await copy.confirmButton.click();

    // the text matchers below ignore surrounding spaces, so check what was sent
    expect((await request).postDataJSON()).toEqual({ title: "my copy" });
    await expect(copy.modal).toBeHidden();
    await expect(copy.toast(copySuccess)).toBeVisible();
    await page.goto(`${baseURL}/task`);
    const list = await TaskListPageModel.create(page);
    await expect(list.getTitleElementByTitle("my copy")).toHaveText("my copy");
    await expect(list.getTitleElementByTitle(sourceTitle)).not.toHaveCount(0);
  });

  test("opens the copy from the success message", async ({ page }) => {
    await copy.open(taskId);
    const response = page.waitForResponse((r) => copyUrl.test(r.url()));
    await copy.confirmButton.click();
    const created = (await (await response).json()) as { id: number };

    await copy.toast(copySuccess).getByText("Go to task").click();

    await page.waitForURL(`**/task/${created.id}/detail`);
    expect(created.id).not.toBe(taskId);
    await expect(page.getByTestId("task-form")).toBeVisible();
  });

  test("keeps the modal and shows an error when copying fails", async ({
    page,
  }) => {
    await page.route(copyUrl, (route) =>
      route.fulfill({ status: 500, json: { message: "boom" } }),
    );
    await copy.open(taskId);

    await copy.confirmButton.click();

    await expect(copy.toast(copyError)).toBeVisible();
    await expect(copy.modal).toBeVisible();
    await expect(copy.confirmButton).toBeEnabled();
  });

  test("cannot be confirmed again while the copy is running", async ({
    page,
  }) => {
    let requests = 0;
    let release = (): void => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route(copyUrl, async (route) => {
      requests += 1;
      await held;
      await route.continue();
    });
    await copy.open(taskId);

    await copy.confirmButton.click();

    await expect(copy.confirmButton).toBeDisabled();
    await expect(copy.cancelButton).toBeDisabled();
    release();
    await expect(copy.modal).toBeHidden();
    expect(requests).toBe(1);
  });

  test("forgets a typed title when cancelled", async ({ page }) => {
    let requests = 0;
    page.on("request", (r) => {
      requests += copyUrl.test(r.url()) ? 1 : 0;
    });
    await copy.open(taskId);
    await copy.titleInput.fill("abandoned title");

    await copy.cancelButton.click();
    await expect(copy.modal).toBeHidden();
    await copy.open(taskId);

    await expect(copy.titleInput).toHaveValue(`Copy of ${sourceTitle}`);
    expect(requests).toBe(0);
  });

  test("is offered for a task in use, unlike deleting", async ({
    page,
    baseURL,
  }) => {
    await patchLoadedTask(page, taskId, { isInUse: true });
    await openTaskDetail(page, baseURL!, taskId);

    await copy.openActions(taskId);

    await expect(copy.copyItem(taskId)).toBeVisible();
    await expect(copy.deleteItem(taskId)).toHaveCount(0);
  });
});

test.describe("/task/[taskId]/detail copy task", () => {
  test("is offered to a teacher who can see a public task of someone else", async ({
    context,
    page,
    baseURL,
  }) => {
    await useAdminUser(context);
    const editor = await FakeEditor.route(page);
    const taskId = await createTaskWithFakeEditor(page, baseURL!, editor, {
      title: "someone else's task",
      description: "not the viewer's",
    });
    // the backend still answers as for the admin, the frontend sees a teacher
    await useTeacherView(context);
    await patchLoadedTask(page, taskId, {
      creatorId: 999999,
      isPublic: true,
    });
    await openTaskDetail(page, baseURL!, taskId);
    const copy = TaskCopyPageModel.attach(page);

    await copy.openActions(taskId);

    await expect(copy.exportItem(taskId)).toBeVisible();
    await expect(copy.copyItem(taskId)).toBeVisible();
    await expect(copy.deleteItem(taskId)).toHaveCount(0);
  });
});

test.describe("/task/[taskId]/detail copy of a long title", () => {
  test("cuts the suggested title to 60 characters", async ({
    context,
    page,
    baseURL,
  }) => {
    await useAdminUser(context);
    const editor = await FakeEditor.route(page);
    const title = "a".repeat(60);
    const taskId = await createTaskWithFakeEditor(page, baseURL!, editor, {
      title,
      description: "long title",
    });
    await openTaskDetail(page, baseURL!, taskId);
    const copy = TaskCopyPageModel.attach(page);

    await copy.open(taskId);

    await expect(copy.titleInput).toHaveValue(`Copy of ${title}`.slice(0, 60));
  });
});
