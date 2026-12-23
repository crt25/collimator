import { Page } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { chooseFrench } from "../task/solve-load-helpers";
import { expectKnownDefect } from "../task/task-form-fields-helpers";
import { UserFormPageModel } from "./user-form-page-model";
import {
  countRequests,
  errorTexts,
  expectNotShown,
  failRequests,
  failureText,
  fillForm,
  openCreateForm,
  openCreateFormFromList,
  successText,
  uniqueEmail,
  uniqueName,
  usersPath,
  waitForCreate,
} from "./user-create-helpers";

test.describe("/user/create when the create fails", () => {
  let form: UserFormPageModel;
  let posts: { count: number };
  let name: string;
  let email: string;

  test.beforeEach(async ({ context, page, baseURL }) => {
    await useAdminUser(context);
    posts = countRequests(page, "POST", usersPath);
    form = await openCreateFormFromList(page, baseURL!);
    name = uniqueName();
    email = uniqueEmail();
    await fillForm(form, { name, email });
    await form.setUserType("ADMIN");
  });

  const expectWorkKept = async (page: Page, baseURL: string): Promise<void> => {
    await expect(page).toHaveURL(`${baseURL}/user/create`);
    await expect(form.inputs.name).toHaveValue(name);
    await expect(form.inputs.email).toHaveValue(email);
    await expect(form.inputs.type).toHaveValue("ADMIN");
    await expect(form.inputs.name).toBeEnabled();
    await expect(form.inputs.email).toBeEnabled();
    await expect(form.typeTrigger).toBeEnabled();
    await expect(form.submitButton).toBeEnabled();
  };

  test("shows the failure toast and keeps the values after a server error", async ({
    page,
    baseURL,
  }) => {
    await failRequests(page, "POST", usersPath, { status: 500 });

    await form.submitButton.click();

    await expect(page.getByText(failureText)).toBeVisible();
    await expectNotShown(page.getByText(successText));
    await expectWorkKept(page, baseURL!);
    expect(posts.count).toBe(1);
  });

  test("sends a second create with the next submit", async ({ page }) => {
    await failRequests(page, "POST", usersPath, { status: 500 }, 1);
    await form.submitButton.click();
    await expect(page.getByText(failureText)).toBeVisible();
    await expect(form.submitButton).toBeEnabled();

    const created = waitForCreate(page);
    await form.submitButton.click();

    expect((await created).status()).toBe(201);
    expect(posts.count).toBe(2);
  });

  test("shows the failure toast and keeps the values when the network drops", async ({
    page,
    baseURL,
  }) => {
    await failRequests(page, "POST", usersPath, "abort");

    await form.submitButton.click();

    await expect(page.getByText(failureText)).toBeVisible();
    await expectNotShown(page.getByText(successText));
    await expectWorkKept(page, baseURL!);
  });

  for (const status of [403, 409]) {
    test(`shows only the general failure toast for a ${status}`, async ({
      page,
      baseURL,
    }) => {
      await failRequests(page, "POST", usersPath, {
        status,
        body: { message: "refused by the test", errorCode: "TEST" },
      });

      await form.submitButton.click();

      await expect(page.getByText(failureText)).toBeVisible();
      await expectNotShown(page.getByText("refused by the test"));
      await expectNotShown(page.getByText(successText));
      await expectWorkKept(page, baseURL!);
    });
  }

  test("signs the admin out when the login is no longer accepted", async ({
    page,
    baseURL,
  }) => {
    await failRequests(page, "POST", usersPath, { status: 401 });
    const signOut = page.waitForRequest(
      (r) => new URL(r.url()).pathname.replace(/\/$/, "") === "/logout",
    );

    await form.submitButton.click();

    await signOut;
    await expect(page).not.toHaveURL(`${baseURL}/user/create`);
    await expectNotShown(page.getByText(successText));
  });

  test("shows the failure toast for an address the form accepts and the server refuses (known quirk?)", async ({
    page,
    baseURL,
  }) => {
    email = "user@localhost";
    await form.inputs.email.fill(email);

    const created = waitForCreate(page);
    await form.submitButton.click();

    expect((await created).status()).toBe(400);
    await expect(errorTexts(page)).toHaveCount(0);
    await expect(page.getByText(failureText)).toBeVisible();
    await expectWorkKept(page, baseURL!);
  });

  test("shows the failure toast for a local part of 70 characters (known quirk?)", async ({
    page,
    baseURL,
  }) => {
    email = `${"a".repeat(70)}@example.com`;
    await form.inputs.email.fill(email);

    const created = waitForCreate(page);
    await form.submitButton.click();

    expect((await created).status()).toBe(400);
    await expect(errorTexts(page)).toHaveCount(0);
    await expect(page.getByText(failureText)).toBeVisible();
    await expectWorkKept(page, baseURL!);
  });
});

test.describe("/user/create in French", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("shows the validation messages in the language of the header", async ({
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

  test("shows the failure toast in English (known quirk?)", async ({
    page,
    baseURL,
  }) => {
    const form = await openCreateFormFromList(page, baseURL!);
    await chooseFrench(page);
    await fillForm(form, { name: uniqueName(), email: uniqueEmail() });
    await failRequests(page, "POST", usersPath, { status: 500 });

    await form.submitButton.click();

    await expect(page.getByText(failureText)).toBeVisible();
  });

  test("shows the success toast in English (known quirk?)", async ({
    page,
    baseURL,
  }) => {
    const form = await openCreateFormFromList(page, baseURL!);
    await chooseFrench(page);
    await fillForm(form, { name: uniqueName(), email: uniqueEmail() });

    await form.submitButton.click();

    await expect(page.getByText(successText)).toBeVisible();
  });
});
