import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { SessionFormFieldsPageModel } from "../sessions/session-form-fields-page-model";
import {
  countRequests,
  createStoredClass,
  descriptionRequired,
  descriptionTooLong,
  errorsIn,
  groupOf,
  openLessonForm,
  sharingTypeRequired,
  titleRequired,
  titleTooLong,
  unique,
} from "./form-validation-messages-helpers";

test.describe("validation messages of the lesson form", () => {
  let form: SessionFormFieldsPageModel;
  let posts: { count: number };

  test.beforeEach(async ({ context, page, baseURL, request, apiURL }) => {
    await useAdminUser(context);
    const classId = await createStoredClass(
      request,
      apiURL,
      unique("validation messages"),
    );
    posts = countRequests(page, "POST", `/api/v0/classes/${classId}/sessions`);
    form = await openLessonForm(page, baseURL!, classId);
  });

  test("shows the required messages of the title and the description at once, with the one of the sharing type", async ({
    page,
  }) => {
    // the button of a lesson form is disabled until something is typed, and
    // stays enabled when the typing is undone
    await form.inputs.title.fill("x");
    await form.inputs.title.fill("");
    await form.inputs.description.fill("x");
    await form.inputs.description.fill("");
    await expect(form.submitButton).toBeEnabled();

    await form.submitButton.click();

    await expect(groupOf(page, form.form, "title")).toContainText(
      titleRequired,
    );
    await expect(groupOf(page, form.form, "description")).toContainText(
      descriptionRequired,
    );
    await expect(errorsIn(form.form)).toHaveCount(3);
    await expect(groupOf(page, form.form, "sharing-type")).toContainText(
      sharingTypeRequired,
    );
    expect(posts.count).toBe(0);
  });

  test("states the limits in the messages of a title of 61 and a description of 2001 characters", async ({
    page,
  }) => {
    await form.setSessionSharingType(true);
    await form.inputs.title.fill("a".repeat(61));
    await form.inputs.description.fill("a".repeat(2001));

    await form.submitButton.click();

    await expect(groupOf(page, form.form, "title")).toContainText(titleTooLong);
    await expect(groupOf(page, form.form, "description")).toContainText(
      descriptionTooLong,
    );

    await form.inputs.title.fill("a".repeat(60));
    await form.inputs.description.fill("a".repeat(2000));

    await expect(errorsIn(form.form)).toHaveCount(0);
    expect(posts.count).toBe(0);
  });
});
