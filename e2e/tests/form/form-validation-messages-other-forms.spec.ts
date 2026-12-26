import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { CopyLessonModalPageModel } from "../sessions/copy-lesson-page-model";
import {
  createStoredClass,
  unique,
} from "../sessions/session-form-fields-helpers";
import { openList } from "../sessions/copy-lesson-helpers";
import { errorsIn } from "./form-validation-messages-helpers";

test.describe("validation messages of other forms", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("draws no message in the copy dialog, where the empty form only keeps Copy disabled", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const classId = await createStoredClass(
      request,
      apiURL,
      unique("copy messages"),
    );
    const copy: CopyLessonModalPageModel = await openList(
      page,
      baseURL!,
      classId,
    );

    await copy.open();

    await expect(copy.confirmButton).toBeDisabled();
    await expect(errorsIn(copy.modal)).toHaveCount(0);
    await expect(copy.modal.getByText(/required field/)).toHaveCount(0);
  });
});
