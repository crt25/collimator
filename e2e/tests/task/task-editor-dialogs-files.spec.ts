/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { Locator, Page } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { openCreateFormWithStub } from "./task-editor-dialogs-helpers";

test.describe("import and export in the task editor", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  const importFile = async (
    page: Page,
    importButton: Locator,
    content: string,
  ) => {
    const chooser = page.waitForEvent("filechooser");
    await importButton.click();
    await (
      await chooser
    ).setFiles({
      name: "imported.sb3",
      mimeType: "application/octet-stream",
      buffer: Buffer.from(content),
    });
  };

  test("sends the chosen file and the language to the app and says so", async ({
    page,
    baseURL,
  }) => {
    const { dialogs, editor } = await openCreateFormWithStub(page, baseURL!);
    await dialogs.openLoadedEditor();
    const content = `imported bytes ${Date.now()}`;

    await importFile(page, dialogs.importButton, content);

    await expect(page.getByText("Task imported successfully")).toBeVisible();
    expect(editor.entries("importTask")).toHaveLength(1);
    expect(editor.entries("importTask")[0]).toMatchObject({
      task: content,
      language: "en",
    });
    await expect(dialogs.importButton).toBeEnabled();
    await expect(dialogs.saveButton).toBeEnabled();
  });

  test("shows the error and enables the buttons again when the app refuses the import", async ({
    page,
    baseURL,
  }) => {
    const { dialogs, editor } = await openCreateFormWithStub(page, baseURL!);
    editor.behave("importTask", "error");
    await dialogs.openLoadedEditor();

    await importFile(page, dialogs.importButton, "refused bytes");

    await expect(
      page.getByText("Cannot import task: the editor refused importTask"),
    ).toBeVisible();
    await expect(page.getByText("Task imported successfully")).toHaveCount(0);
    await expect(dialogs.importButton).toBeEnabled();
    await expect(dialogs.saveButton).toBeEnabled();
  });

  test("asks the app for the task and offers the file it returns", async ({
    page,
    baseURL,
  }) => {
    const { dialogs, editor } = await openCreateFormWithStub(page, baseURL!);
    await dialogs.openLoadedEditor();
    const download = page.waitForEvent("download");

    await dialogs.exportButton.click();

    expect((await download).suggestedFilename()).toBe(
      editor.settings.exportFilename,
    );
    expect(editor.entries("exportTask")).toHaveLength(1);
    await expect(page.getByText("Task created successfully")).toBeVisible();
  });

  test("shows the error and offers no file when the app cannot export", async ({
    page,
    baseURL,
  }) => {
    const { dialogs, editor } = await openCreateFormWithStub(page, baseURL!);
    editor.behave("exportTask", "error");
    let downloads = 0;
    page.on("download", () => downloads++);
    await dialogs.openLoadedEditor();

    await dialogs.exportButton.click();

    await expect(
      page.getByText("Failed to export task: the editor refused exportTask"),
    ).toBeVisible();
    await expect(page.getByText("Task created successfully")).toHaveCount(0);
    expect(downloads).toBe(0);
  });

  test("shows the error and enables the buttons when the app cannot load the task", async ({
    page,
    baseURL,
  }) => {
    const { dialogs, editor } = await openCreateFormWithStub(page, baseURL!);
    editor.behave("loadTask", "error");

    await dialogs.openEditor();

    await expect(
      page.getByText(
        "Cannot load content of the task: the editor refused loadTask",
      ),
    ).toBeVisible();
    await expect(dialogs.importButton).toBeEnabled();
    await expect(dialogs.exportButton).toBeEnabled();
    await expect(dialogs.saveButton).toBeEnabled();
  });
});
