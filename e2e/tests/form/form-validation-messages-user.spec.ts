import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { UserFormPageModel } from "../users/user-form-page-model";
import {
  emailRequired,
  errorsIn,
  groupOf,
  nameRequired,
  openUserForm,
  uniqueUserName,
} from "./form-validation-messages-helpers";

test.describe("validation messages of the user form", () => {
  let form: UserFormPageModel;

  test.beforeEach(async ({ context, page, baseURL }) => {
    await useAdminUser(context);
    form = await openUserForm(page, baseURL!);
  });

  test("clears the message of the field that was filled and keeps the other", async ({
    page,
  }) => {
    await form.submitButton.click();
    await expect(errorsIn(form.form)).toHaveCount(2);

    await form.inputs.name.fill(uniqueUserName());

    await expect(groupOf(page, form.form, "name")).not.toContainText(
      nameRequired,
    );
    await expect(errorsIn(form.form)).toHaveCount(1);
    await expect(errorsIn(form.form)).toHaveText(emailRequired);
  });
});
