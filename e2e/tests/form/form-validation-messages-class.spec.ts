import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { ClassFormPageModel } from "../classes/class-form-page-model";
import {
  classNameTooLong,
  countRequests,
  groupOf,
  nameRequired,
  openClassForm,
} from "./form-validation-messages-helpers";

test.describe("validation messages of the class form", () => {
  let form: ClassFormPageModel;
  let posts: { count: number };

  test.beforeEach(async ({ context, page, baseURL }) => {
    await useAdminUser(context);
    posts = countRequests(page, "POST", "/api/v0/classes");
    form = await openClassForm(page, baseURL!);
  });

  test("shows the required message of an empty name under the name", async ({
    page,
  }) => {
    await form.submitButton.click();

    await expect(groupOf(page, form.form, "name")).toContainText(nameRequired);
    expect(posts.count).toBe(0);
  });

  test("states the limit of 60 in the message of a name of 61 characters", async ({
    page,
  }) => {
    await form.inputs.className.fill("a".repeat(61));

    await form.submitButton.click();

    await expect(groupOf(page, form.form, "name")).toContainText(
      classNameTooLong,
    );

    await form.inputs.className.fill("a".repeat(60));

    await expect(groupOf(page, form.form, "name")).not.toContainText(
      classNameTooLong,
    );
    expect(posts.count).toBe(0);
  });
});
