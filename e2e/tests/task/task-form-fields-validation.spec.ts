import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { chooseFrench } from "./solve-load-helpers";
import { TaskFormFieldsPageModel } from "./task-form-fields-page-model";
import {
  countRequests,
  expectKnownDefect,
  fileRequired,
  openCreateForm,
} from "./task-form-fields-helpers";

const descriptionRequired = "Description is a required field";
const titleRequired = "Title is a required field";
const titleTooLong = "Title must be at most 60 characters";
const descriptionTooLong = "Description must be at most 2000 characters";

test.describe("/task/create validation", () => {
  let form: TaskFormFieldsPageModel;
  let posts: { count: number };

  test.beforeEach(async ({ context, page, baseURL }) => {
    await useAdminUser(context);
    posts = countRequests(page, "POST", "/api/v0/tasks");
    form = await openCreateForm(page, baseURL!);
  });

  test("rejects an empty description and sends nothing", async () => {
    await form.inputs.title.fill("a title");

    await form.submitButton.click();

    await expect(form.error(descriptionRequired)).toBeVisible();
    await expect(form.error(titleRequired)).toHaveCount(0);
    await expect(form.error(fileRequired)).toHaveCount(0);
    expect(posts.count).toBe(0);
  });

  test("rejects an empty title and sends nothing", async () => {
    await form.inputs.description.fill("a description");

    await form.submitButton.click();

    await expect(form.error(titleRequired)).toBeVisible();
    await expect(form.error(descriptionRequired)).toHaveCount(0);
    await expect(form.error(fileRequired)).toHaveCount(0);
    expect(posts.count).toBe(0);
  });

  test("accepts a title of 60 characters", async () => {
    await form.inputs.description.fill("a description");
    await form.inputs.title.fill("a".repeat(60));

    await form.submitButton.click();

    // the text passed the check: the missing file is what stops the submit
    await expect(form.error(fileRequired).first()).toBeVisible();
    await expect(form.error(titleTooLong)).toHaveCount(0);
  });

  test("rejects a title of 61 characters", async () => {
    await form.inputs.description.fill("a description");
    await form.inputs.title.fill("a".repeat(61));

    await form.submitButton.click();

    await expect(form.error(titleTooLong)).toBeVisible();
    await expect(form.error(fileRequired)).toHaveCount(0);
    expect(posts.count).toBe(0);
  });

  test("accepts a description of 2000 characters", async () => {
    await form.inputs.title.fill("a title");
    await form.inputs.description.fill("a".repeat(2000));

    await form.submitButton.click();

    await expect(form.error(fileRequired).first()).toBeVisible();
    await expect(form.error(descriptionTooLong)).toHaveCount(0);
  });

  test("rejects a description of 2001 characters", async () => {
    await form.inputs.title.fill("a title");
    await form.inputs.description.fill("a".repeat(2001));

    await form.submitButton.click();

    await expect(form.error(descriptionTooLong)).toBeVisible();
    await expect(form.error(fileRequired)).toHaveCount(0);
    expect(posts.count).toBe(0);
  });

  test("shows errors only after the first submit and follows the typing afterwards", async () => {
    await form.inputs.description.fill("a description");
    await form.inputs.title.fill("a".repeat(61));
    await expect(form.submitButton).toBeEnabled();
    await expect(form.error(titleTooLong)).toHaveCount(0);

    await form.submitButton.click();
    await expect(form.error(titleTooLong)).toBeVisible();

    await form.inputs.title.fill("a".repeat(60));

    await expect(form.error(titleTooLong)).toBeHidden();
    // no second submit happened
    await expect(form.error(fileRequired)).toHaveCount(0);
  });

  // The form check only rejects the empty string: blank text is accepted. The
  // backend accepts it too. Whether blank titles are wanted is undecided.
  test("accepts a title and a description of only spaces", async () => {
    await form.inputs.title.fill("   ");
    await form.inputs.description.fill("   ");

    await form.submitButton.click();

    await expect(form.error(fileRequired).first()).toBeVisible();
    await expect(form.error(titleRequired)).toHaveCount(0);
    await expect(form.error(descriptionRequired)).toHaveCount(0);
    expect(posts.count).toBe(0);
  });

  test("shows the messages in the language of the header", async ({ page }) => {
    await form.inputs.title.fill("a title");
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
