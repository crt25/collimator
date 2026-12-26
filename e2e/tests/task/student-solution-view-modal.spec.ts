import { Page } from "@playwright/test";
import { expect, test } from "../../helpers";
import { closeStudents, getLesson } from "./solve-submit-helpers";
import { chooseFrench } from "./solve-load-helpers";
import { BridgeApp } from "./embedded-app-bridge-helpers";
import {
  expandButton,
  getSharedStudent,
  modal,
  openViewer,
  StoredStudent,
  toastsOf,
  waitForLoads,
} from "./student-solution-view-helpers";
import { Lesson } from "./solve-submit-helpers";

const open = async (
  page: Page,
  baseURL: string,
  lesson: Lesson,
  student: StoredStudent,
  before?: (app: BridgeApp) => void,
): Promise<BridgeApp> => {
  const app = await openViewer(page, baseURL, lesson, student.studentId, {
    before,
  });
  await waitForLoads(app, 0, 1);

  return app;
};

const expand = async (page: Page): Promise<void> => {
  await expandButton(page).click();
  await expect(modal(page).dialog).toBeVisible();
};

test.describe("the solution of a student enlarged in a dialog", () => {
  test.afterEach(async () => {
    await closeStudents();
  });

  test("opens the solution in a dialog with a second app, and leaves the inline app alone", async ({
    browser,
    baseURL,
    apiURL,
    request,
    page,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const student = await getSharedStudent(
      browser,
      request,
      apiURL,
      lesson,
      testInfo,
    );
    const app = await open(page, baseURL!, lesson, student);
    await expect(modal(page).dialog).toHaveCount(0);

    await expand(page);

    await expect(modal(page).title).toHaveText("View solution");
    await expect(modal(page).frame).toHaveCount(1);
    await expect(page.locator("iframe")).toHaveCount(2);
    await waitForLoads(app, 1, 1);
    expect(app.documents()).toHaveLength(2);
    expect(app.served.map((url) => new URL(url).pathname)).toEqual([
      "/scratch/show",
      "/scratch/solve",
    ]);
    const [inline] = app.requests("loadSubmission", 0);
    const [enlarged] = app.requests("loadSubmission", 1);
    expect(enlarged.submission).toBe(student.text);
    expect(enlarged.task).toBe(inline.task);
    expect(enlarged.language).toBe("en");
    expect(app.requests("loadSubmission", 0)).toHaveLength(1);
  });

  test("offers Reset and Cancel in the dialog, and nothing to save, import or export", async ({
    browser,
    baseURL,
    apiURL,
    request,
    page,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const student = await getSharedStudent(
      browser,
      request,
      apiURL,
      lesson,
      testInfo,
    );
    const app = await open(page, baseURL!, lesson, student);

    await expand(page);

    const dialog = modal(page);
    await expect(dialog.reset).toBeVisible();
    await expect(dialog.cancel).toBeVisible();
    await waitForLoads(app, 1, 1);
    await expect(dialog.reset).toBeEnabled();
    await expect(dialog.save).toHaveCount(0);
    await expect(dialog.import).toHaveCount(0);
    await expect(dialog.export).toHaveCount(0);
    await expect(dialog.dialog.getByRole("button")).toHaveCount(2);
  });

  test("keeps Reset disabled while the solution loads and loads it into the same app again on Reset", async ({
    browser,
    baseURL,
    apiURL,
    request,
    page,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const student = await getSharedStudent(
      browser,
      request,
      apiURL,
      lesson,
      testInfo,
    );
    const app = await open(page, baseURL!, lesson, student, (stub) =>
      stub.behave("loadSubmission", "hold", 1),
    );

    await expand(page);

    const dialog = modal(page);
    await waitForLoads(app, 1, 1);
    await expect(dialog.reset).toBeDisabled();
    app.release("loadSubmission");
    await expect(dialog.reset).toBeEnabled();

    app.behave("loadSubmission", "hold", 1);
    await dialog.reset.click();

    await waitForLoads(app, 1, 2);
    await expect(dialog.reset).toBeDisabled();
    app.release("loadSubmission");
    await expect(dialog.reset).toBeEnabled();
    expect(app.documents()).toHaveLength(2);
    expect(
      app.requests("loadSubmission", 1).map((load) => load.submission),
    ).toEqual([student.text, student.text]);
    expect(app.requests("loadSubmission", 0)).toHaveLength(1);
  });

  test("closes the dialog on Cancel at once, without a question, and removes its app", async ({
    browser,
    baseURL,
    apiURL,
    request,
    page,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const student = await getSharedStudent(
      browser,
      request,
      apiURL,
      lesson,
      testInfo,
    );
    const app = await open(page, baseURL!, lesson, student);
    await expand(page);
    await waitForLoads(app, 1, 1);
    await expect(modal(page).reset).toBeEnabled();

    await modal(page).cancel.click();

    await expect(modal(page).dialog).toHaveCount(0);
    await expect(page.getByTestId("confirmation-modal")).toHaveCount(0);
    await expect(page.locator("iframe")).toHaveCount(1);
    await expect(expandButton(page)).toBeVisible();
    expect(app.requests("loadSubmission", 0)).toHaveLength(1);
  });

  test("closes the dialog on Escape in the same way", async ({
    browser,
    baseURL,
    apiURL,
    request,
    page,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const student = await getSharedStudent(
      browser,
      request,
      apiURL,
      lesson,
      testInfo,
    );
    const app = await open(page, baseURL!, lesson, student);
    await expand(page);
    await waitForLoads(app, 1, 1);
    await expect(modal(page).reset).toBeEnabled();

    await page.keyboard.press("Escape");

    await expect(modal(page).dialog).toHaveCount(0);
    await expect(page.getByTestId("confirmation-modal")).toHaveCount(0);
    await expect(page.locator("iframe")).toHaveCount(1);
    expect(app.requests("loadSubmission", 0)).toHaveLength(1);
  });

  test("starts a fresh app each time the dialog is opened", async ({
    browser,
    baseURL,
    apiURL,
    request,
    page,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const student = await getSharedStudent(
      browser,
      request,
      apiURL,
      lesson,
      testInfo,
    );
    const app = await open(page, baseURL!, lesson, student);
    await expand(page);
    await waitForLoads(app, 1, 1);
    await expect(modal(page).reset).toBeEnabled();
    await modal(page).cancel.click();
    await expect(modal(page).dialog).toHaveCount(0);

    await expand(page);

    await waitForLoads(app, 2, 1);
    expect(app.documents()).toHaveLength(3);
    expect(app.served.map((url) => new URL(url).pathname)).toEqual([
      "/scratch/show",
      "/scratch/solve",
      "/scratch/solve",
    ]);
    expect(app.requests("loadSubmission", 2)[0].submission).toBe(student.text);
    await expect(page.locator("iframe")).toHaveCount(2);
  });

  test("shows the dialog in the language of the page", async ({
    browser,
    baseURL,
    apiURL,
    request,
    page,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const student = await getSharedStudent(
      browser,
      request,
      apiURL,
      lesson,
      testInfo,
    );
    const app = await open(page, baseURL!, lesson, student);
    await chooseFrench(page);
    await waitForLoads(app, 0, 2);

    await expand(page);

    const dialog = modal(page);
    await expect(dialog.title).toHaveText("Voir la solution");
    await expect(dialog.reset).toHaveText("Réinitialiser");
    await expect(dialog.cancel).toHaveText("Annuler");
    await waitForLoads(app, 1, 1);
    expect(app.requests("loadSubmission", 1)[0].language).toBe("fr");
  });

  test("tells the teacher when the app of the dialog refuses the solution, and lets Reset try again", async ({
    browser,
    baseURL,
    apiURL,
    request,
    page,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const student = await getSharedStudent(
      browser,
      request,
      apiURL,
      lesson,
      testInfo,
    );
    const app = await open(page, baseURL!, lesson, student, (stub) =>
      stub.behave("loadSubmission", "error", 1),
    );

    await expand(page);

    await waitForLoads(app, 1, 1);
    await expect(
      toastsOf(page).filter({
        hasText: "Cannot load submission: the app refused loadSubmission",
      }),
    ).toHaveCount(1);
    await expect(modal(page).reset).toBeEnabled();

    app.behave("loadSubmission", "ok", 1);
    await modal(page).reset.click();

    await waitForLoads(app, 1, 2);
    await expect(modal(page).reset).toBeEnabled();
    expect(app.requests("loadSubmission", 0)).toHaveLength(1);
  });
});
