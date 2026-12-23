/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { closeStudents } from "./solve-submit-helpers";
import { sharedLesson } from "./task-detail-pages-helpers";
import {
  createStoredJupyterTask,
  createStoredTask,
  exportFailedText,
  exportItem,
  jupyterExportName,
  openMenu,
  openTaskPage,
  readDownload,
  scratchExportName,
  storedFile,
  taskPages,
  toast,
  unique,
} from "./task-actions-helpers";

test.describe("exporting a task from its pages", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test.afterEach(async () => {
    await closeStudents();
  });

  test("downloads a Scratch task under the Scratch file name with the stored file", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const taskId = await createStoredTask(request, apiURL, {
      title: unique("export task"),
      description: "A stored description.",
    });
    await openTaskPage(page, baseURL!, taskId);
    await openMenu(page, taskId);
    const download = page.waitForEvent("download");

    await exportItem(page, taskId).click();

    const file = await download;
    expect(file.suggestedFilename()).toMatch(scratchExportName);
    expect(
      (await readDownload(file)).equals(
        await storedFile(request, apiURL, taskId),
      ),
    ).toBe(true);
  });

  test("downloads a Jupyter task under the Jupyter file name with the stored file", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const taskId = await createStoredJupyterTask(
      request,
      apiURL,
      unique("export jupyter task"),
    );
    await openTaskPage(page, baseURL!, taskId);
    await openMenu(page, taskId);
    const download = page.waitForEvent("download");

    await exportItem(page, taskId).click();

    const file = await download;
    expect(file.suggestedFilename()).toMatch(jupyterExportName);
    expect(
      (await readDownload(file)).equals(
        await storedFile(request, apiURL, taskId),
      ),
    ).toBe(true);
  });

  for (const which of taskPages) {
    test(`downloads the same file from the ${which} page`, async ({
      page,
      baseURL,
      request,
      apiURL,
    }) => {
      const taskId = await createStoredTask(request, apiURL, {
        title: unique("export task"),
        description: "A stored description.",
      });
      await openTaskPage(page, baseURL!, taskId, which);
      await openMenu(page, taskId);
      const download = page.waitForEvent("download");

      await exportItem(page, taskId).click();

      const file = await download;
      expect(file.suggestedFilename()).toMatch(scratchExportName);
      expect(
        (await readDownload(file)).equals(
          await storedFile(request, apiURL, taskId),
        ),
      ).toBe(true);
    });
  }

  test("downloads the file of a task which is in use", async ({
    browser,
    page,
    baseURL,
    request,
    apiURL,
  }, testInfo) => {
    const lesson = await sharedLesson(
      "used",
      browser,
      baseURL!,
      request,
      apiURL,
      testInfo,
    );
    await openTaskPage(page, baseURL!, lesson.taskId);
    await openMenu(page, lesson.taskId);
    const download = page.waitForEvent("download");

    await exportItem(page, lesson.taskId).click();

    const file = await download;
    expect(file.suggestedFilename()).toMatch(scratchExportName);
    expect(
      (await readDownload(file)).equals(
        await storedFile(request, apiURL, lesson.taskId),
      ),
    ).toBe(true);
  });

  test("shows an error and downloads nothing when the file cannot be handed over", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const taskId = await createStoredTask(request, apiURL, {
      title: unique("export task"),
      description: "A stored description.",
    });
    await page.addInitScript(() => {
      window.URL.createObjectURL = () => {
        throw new Error("no object url today");
      };
    });
    const logged: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "error") {
        logged.push(message.text());
      }
    });
    let downloads = 0;
    page.on("download", () => downloads++);
    await openTaskPage(page, baseURL!, taskId);
    await openMenu(page, taskId);

    await exportItem(page, taskId).click();

    await expect(toast(page, exportFailedText)).toBeVisible();
    expect(downloads).toBe(0);
    await expect.poll(() => logged.join("\n")).toContain("no object url today");
  });

  test("closes the menu after the export was chosen", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const taskId = await createStoredTask(request, apiURL, {
      title: unique("export task"),
      description: "A stored description.",
    });
    await openTaskPage(page, baseURL!, taskId);
    await openMenu(page, taskId);
    const download = page.waitForEvent("download");

    await exportItem(page, taskId).click();

    await download;
    await expect(exportItem(page, taskId)).toBeHidden();
  });
});
