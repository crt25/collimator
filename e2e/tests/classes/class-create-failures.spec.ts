import { Page } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { ClassFormPageModel } from "./class-form-page-model";
import {
  adminId,
  chooseFrench,
  chooseTeacher,
  classesPath,
  countRequests,
  errorTexts,
  expectKnownDefect,
  expectNotShown,
  failRequests,
  failureText,
  leaveModal,
  openCreateForm,
  openCreateFormFromList,
  readClasses,
  successText,
  teacherValue,
  toasts,
  uniqueName,
  waitForCreate,
} from "./class-create-helpers";

test.describe("/class/create when the create fails", () => {
  let form: ClassFormPageModel;
  let posts: { count: number };
  let name: string;

  test.beforeEach(async ({ context, page, baseURL }) => {
    await useAdminUser(context);
    posts = countRequests(page, "POST", classesPath);
    form = await openCreateFormFromList(page, baseURL!);
    name = uniqueName();
    await form.inputs.className.fill(name);
    await chooseTeacher(form, adminId);
  });

  const expectWorkKept = async (page: Page, baseURL: string): Promise<void> => {
    await expect(page).toHaveURL(`${baseURL}/class/create`);
    await expect(form.inputs.className).toHaveValue(name);
    await expect(teacherValue(form)).toHaveValue(String(adminId));
    await expect(form.inputs.className).toBeEnabled();
    await expect(form.submitButton).toBeEnabled();
  };

  test("shows the failure toast and keeps the values after a server error", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await failRequests(page, "POST", classesPath, { status: 500 });

    await form.submitButton.click();

    await expect(toasts(page, failureText)).toBeVisible();
    await expectNotShown(page.getByText(successText));
    await expectWorkKept(page, baseURL!);
    expect(posts.count).toBe(1);
    expect(await readClasses(request, apiURL, name)).toHaveLength(0);
  });

  for (const status of [400, 403, 409]) {
    test(`shows the same failure toast for a ${status}`, async ({
      page,
      baseURL,
    }) => {
      await failRequests(page, "POST", classesPath, {
        status,
        body: { message: "refused by the test", errorCode: "TEST" },
      });

      await form.submitButton.click();

      await expect(toasts(page, failureText)).toBeVisible();
      await expectNotShown(page.getByText("refused by the test"));
      await expectNotShown(page.getByText(successText));
      await expectWorkKept(page, baseURL!);
    });
  }

  test("shows the failure toast and keeps the values when the network drops", async ({
    page,
    baseURL,
  }) => {
    await failRequests(page, "POST", classesPath, "abort");

    await form.submitButton.click();

    await expect(toasts(page, failureText)).toBeVisible();
    await expectNotShown(page.getByText(successText));
    await expectWorkKept(page, baseURL!);
  });

  test("sends a second create with the next submit and succeeds", async ({
    page,
    request,
    apiURL,
  }) => {
    await failRequests(page, "POST", classesPath, { status: 500 }, 1);
    await form.submitButton.click();
    await expect(toasts(page, failureText)).toBeVisible();
    await expect(form.submitButton).toBeEnabled();

    const created = waitForCreate(page);
    await form.submitButton.click();

    const response = await created;
    expect(response.request().postDataJSON()).toEqual({
      name,
      teacherId: adminId,
    });
    expect(response.status()).toBe(201);
    await expect(toasts(page, successText)).toBeVisible();
    await page.waitForURL(/\/class\/\d+\/detail$/);
    expect(posts.count).toBe(2);
    expect(await readClasses(request, apiURL, name)).toHaveLength(1);
  });

  test("signs the admin out when the login is no longer accepted", async ({
    page,
    baseURL,
  }) => {
    await failRequests(page, "POST", classesPath, { status: 401 });
    const signOut = page.waitForRequest(
      (r) => new URL(r.url()).pathname.replace(/\/$/, "") === "/logout",
    );

    await form.submitButton.click();

    await signOut;
    await expect(page).not.toHaveURL(`${baseURL}/class/create`);
    await expectNotShown(page.getByText(successText));
  });

  test("asks before leaving after a failed create, as the typed work was not saved (B)", async ({
    page,
    baseURL,
  }) => {
    await failRequests(page, "POST", classesPath, { status: 500 });
    await form.submitButton.click();
    await expect(toasts(page, failureText)).toBeVisible();
    await expectWorkKept(page, baseURL!);

    await page.getByRole("link", { name: "Classes" }).click();

    // known defect: the failed save resets the form, so it reads as clean and
    // the page is left without the question
    await expectKnownDefect(
      expect(leaveModal(page)).toBeVisible({ timeout: 1000 }),
    );
  });

  test("names a class in the French failure toast (B)", async ({ page }) => {
    await chooseFrench(page);
    await failRequests(page, "POST", classesPath, { status: 500 });

    await form.submitButton.click();

    // the toast is French
    await expect(toasts(page, "Une erreur est survenue")).toBeVisible();
    // known defect: it says "leçon" (lesson) where the English text says class
    await expectKnownDefect(
      expect(toasts(page, "nouvelle classe")).toBeVisible({ timeout: 1000 }),
    );
  });
});

test.describe("/class/create in French", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("shows the validation messages in the language of the header (B)", async ({
    page,
    baseURL,
  }) => {
    const form = await openCreateForm(page, baseURL!);
    await chooseFrench(page);

    await form.submitButton.click();

    await expect(errorTexts(page)).toHaveCount(2);
    // the label is French
    await expect(errorTexts(page).first()).toContainText("Nom");
    // known defect: the sentence is still in the language chosen before
    await expectKnownDefect(
      expect(errorTexts(page).first()).toHaveText("Nom est un champ requis", {
        timeout: 1000,
      }),
    );
  });
});
