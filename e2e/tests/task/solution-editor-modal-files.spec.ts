import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { readDownload } from "./task-actions-helpers";
import {
  chooseFile,
  openLoadedModal,
  toasts,
} from "./solution-editor-modal-helpers";

const importedFile = (
  text: string,
): { name: string; mimeType: string; buffer: Buffer } => ({
  name: "imported.sb3",
  mimeType: "application/octet-stream",
  buffer: Buffer.from(text),
});

test.describe("importing into the dialog of a reference solution", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("hands the chosen file and the language to the app and reports the import", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const opened = await openLoadedModal(page, baseURL!, request, apiURL);
    const text = `imported bytes ${Date.now()}`;

    await chooseFile(page, opened, importedFile(text));

    await expect(page.getByText("Task imported successfully")).toBeVisible();
    const imports = opened.app.requests("importTask");
    expect(imports).toHaveLength(1);
    expect(imports[0].task).toBe(text);
    expect(imports[0].language).toBe("en");
    await expect(opened.import.getByTestId("success-icon")).toBeVisible();
  });

  test("disables the buttons which act on the app while the app imports", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const opened = await openLoadedModal(page, baseURL!, request, apiURL);
    opened.app.behave("importTask", "hold");

    await chooseFile(page, opened, importedFile("held import"));
    await opened.app.waitForRequests("importTask", 1);

    for (const button of [opened.import, opened.export, opened.save]) {
      await expect(button).toBeDisabled();
    }

    opened.app.release("importTask");

    for (const button of [opened.import, opened.export, opened.save]) {
      await expect(button).toBeEnabled();
    }
    await expect(page.getByText("Task imported successfully")).toBeVisible();
  });

  test("shows the reason in a toast and the failure icon when the app refuses the file, and enables the buttons again", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const opened = await openLoadedModal(page, baseURL!, request, apiURL);
    opened.app.behave("importTask", "error");

    await chooseFile(page, opened, importedFile("refused import"));

    await expect(
      page.getByText("Cannot import task: the app refused importTask"),
    ).toBeVisible();
    await expect(opened.import.getByTestId("failure-icon")).toBeVisible();
    await expect(opened.save).toBeEnabled();
    await expect(opened.import).toBeEnabled();
    await expect(opened.export).toBeEnabled();
    await expect(page.getByText("Task imported successfully")).toHaveCount(0);
  });

  test("keeps the dialog usable without a request or a message, but shows the failure icon, when the file chooser is dismissed (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const opened = await openLoadedModal(page, baseURL!, request, apiURL);
    const chooser = page.waitForEvent("filechooser");

    await opened.import.click();
    const input = await (await chooser).element();
    await input.evaluate((element) =>
      element.dispatchEvent(new Event("cancel")),
    );

    await expect(opened.import.getByTestId("failure-icon")).toBeVisible();
    await expect(opened.save).toBeEnabled();
    await expect(opened.import).toBeEnabled();
    await expect(opened.modal).toBeVisible();
    await expect(toasts(page)).toHaveCount(0);
    expect(opened.app.requests("importTask")).toHaveLength(0);
  });
});

test.describe("exporting from the dialog of a reference solution", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("downloads the file of the app under the name of the app and shows the success text of a creation (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const opened = await openLoadedModal(page, baseURL!, request, apiURL);
    const download = page.waitForEvent("download");

    await opened.export.click();

    const file = await download;
    expect(file.suggestedFilename()).toBe("exported-by-the-stub.sb3");
    expect((await readDownload(file)).toString()).toBe("task of the stub");
    expect(opened.app.requests("exportTask")).toHaveLength(1);
    // the same text as after a creation, although nothing was created
    await expect(page.getByText("Task created successfully")).toBeVisible();
  });

  test("shows the reason in a toast and downloads nothing when the app cannot export", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const opened = await openLoadedModal(page, baseURL!, request, apiURL);
    let downloads = 0;
    page.on("download", () => downloads++);
    opened.app.behave("exportTask", "error");

    await opened.export.click();

    await expect(
      page.getByText("Failed to export task: the app refused exportTask"),
    ).toBeVisible();
    await expect(opened.export.getByTestId("failure-icon")).toBeVisible();
    await expect(opened.export).toBeEnabled();
    expect(downloads).toBe(0);
    await expect(page.getByText("Task created successfully")).toHaveCount(0);
  });
});
