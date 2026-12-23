import { Response } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { chooseFrench } from "../task/solve-load-helpers";
import { SessionFormFieldsPageModel } from "./session-form-fields-page-model";
import {
  countRequests,
  createStoredClass,
  descriptionRequired,
  descriptionTooLong,
  expectKnownDefect,
  openCreateForm,
  sharingTypeRequired,
  titleRequired,
  titleTooLong,
  unique,
} from "./session-form-fields-helpers";

const isCreate =
  (classId: number) =>
  (response: Response): boolean =>
    response.request().method() === "POST" &&
    new URL(response.url()).pathname === `/api/v0/classes/${classId}/sessions`;

test.describe("/class/{id}/session/create validation", () => {
  let form: SessionFormFieldsPageModel;
  let classId: number;
  let posts: { count: number };

  const fillValid = async (
    values: {
      title?: string;
      description?: string;
      sharingType?: boolean;
    } = {},
  ): Promise<void> => {
    await form.inputs.title.fill(values.title ?? "a title");
    await form.inputs.description.fill(values.description ?? "a description");
    if (values.sharingType !== undefined) {
      await form.setSessionSharingType(values.sharingType);
    }
    await expect(form.submitButton).toBeEnabled();
  };

  test.beforeEach(async ({ context, page, baseURL, request, apiURL }) => {
    await useAdminUser(context);
    classId = await createStoredClass(request, apiURL, unique("validation"));
    posts = countRequests(page, "POST", `/api/v0/classes/${classId}/sessions`);
    form = await openCreateForm(page, baseURL!, classId);
  });

  test("rejects an empty description and sends nothing", async ({ page }) => {
    await form.inputs.title.fill("a title");
    await form.setSessionSharingType(true);

    await form.submitButton.click();

    await expect(form.error(descriptionRequired)).toBeVisible();
    await expect(form.error(titleRequired)).toHaveCount(0);
    await expect(form.error(sharingTypeRequired)).toHaveCount(0);
    expect(posts.count).toBe(0);
    await expect(page).toHaveURL(/\/session\/create$/);
  });

  test("rejects an empty title and sends nothing", async () => {
    await form.inputs.description.fill("a description");
    await form.setSessionSharingType(true);

    await form.submitButton.click();

    await expect(form.error(titleRequired)).toBeVisible();
    await expect(form.error(descriptionRequired)).toHaveCount(0);
    expect(posts.count).toBe(0);
  });

  // The sharing type has no default, the user has to choose one. Whether a
  // default is wanted is undecided.
  test("rejects a missing sharing type and sends nothing", async () => {
    await fillValid();

    await form.submitButton.click();

    await expect(form.error(sharingTypeRequired)).toBeVisible();
    await expect(form.error(titleRequired)).toHaveCount(0);
    await expect(form.error(descriptionRequired)).toHaveCount(0);
    expect(posts.count).toBe(0);
  });

  test("accepts a title of 60 characters", async ({ page }) => {
    const title = "a".repeat(60);
    await fillValid({ title, sharingType: true });

    const response = page.waitForResponse(isCreate(classId));
    await form.submitButton.click();

    expect((await response).status()).toBe(201);
    expect((await response).request().postDataJSON().title).toBe(title);
    await expect(form.error(titleTooLong)).toHaveCount(0);
  });

  test("rejects a title of 61 characters", async () => {
    await fillValid({ title: "a".repeat(61), sharingType: true });

    await form.submitButton.click();

    await expect(form.error(titleTooLong)).toBeVisible();
    expect(posts.count).toBe(0);
  });

  test("accepts a description of 2000 characters", async ({ page }) => {
    const description = "d".repeat(2000);
    await fillValid({ description, sharingType: false });

    const response = page.waitForResponse(isCreate(classId));
    await form.submitButton.click();

    expect((await response).status()).toBe(201);
    expect((await response).request().postDataJSON().description).toBe(
      description,
    );
    await expect(form.error(descriptionTooLong)).toHaveCount(0);
  });

  test("rejects a description of 2001 characters", async () => {
    await fillValid({
      description: "d".repeat(2001),
      sharingType: false,
    });

    await form.submitButton.click();

    await expect(form.error(descriptionTooLong)).toBeVisible();
    expect(posts.count).toBe(0);
  });

  test("shows errors only after the first submit and follows the typing afterwards", async () => {
    await fillValid({ title: "a".repeat(61), sharingType: true });
    await expect(form.error(titleTooLong)).toHaveCount(0);

    await form.submitButton.click();
    await expect(form.error(titleTooLong)).toBeVisible();

    await form.inputs.title.fill("a".repeat(60));

    await expect(form.error(titleTooLong)).toBeHidden();
    // no second submit happened
    expect(posts.count).toBe(0);
  });

  // The form check only rejects the empty string: blank text is accepted, and
  // the backend accepts it too. Whether blank titles are wanted is undecided.
  test("accepts a title and a description of only spaces (known quirk?)", async ({
    page,
  }) => {
    await form.inputs.title.fill("   ");
    await form.inputs.description.fill("   ");
    await form.setSessionSharingType(true);

    const response = page.waitForResponse(isCreate(classId));
    await form.submitButton.click();

    expect((await response).status()).toBe(201);
    expect((await response).request().postDataJSON().title).toBe("   ");
    await expect(form.error(titleRequired)).toHaveCount(0);
    await expect(form.error(descriptionRequired)).toHaveCount(0);
  });

  test("shows the messages in the language of the header", async ({ page }) => {
    await form.inputs.title.fill("a title");
    await form.setSessionSharingType(true);
    await chooseFrench(page);

    await form.submitButton.click();

    const error = form.form.locator('[data-part="error-text"]');
    await expect(error).toContainText("Description");
    // known defect: the message is still in the language chosen before
    await expectKnownDefect(
      expect(error).toHaveText("Description est un champ requis", {
        timeout: 1000,
      }),
    );
  });
});
