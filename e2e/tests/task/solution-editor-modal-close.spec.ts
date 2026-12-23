import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  chooseFile,
  openLoadedModal,
  prepareModal,
  quitBody,
  quitButton,
  quitTitle,
} from "./solution-editor-modal-helpers";

const createText = "Create reference solution in external application";

test.describe("closing the dialog of a reference solution", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("closes without a question while the app has not loaded", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const opened = await prepareModal(page, baseURL!, request, apiURL, {
      stored: false,
      before: (app) => app.behave("loadTask", "ignore"),
    });
    await opened.open();
    await opened.app.waitForRequests("loadTask", 1);
    await expect(opened.save).toBeDisabled();

    await opened.cancel.click();

    await expect(opened.modal).toHaveCount(0);
    await expect(opened.question).toHaveCount(0);
  });

  test("asks before it closes a loaded dialog and closes it when the question is confirmed", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const opened = await openLoadedModal(page, baseURL!, request, apiURL);

    await opened.cancel.click();

    await expect(opened.question).toBeVisible();
    await expect(opened.questionTitle).toHaveText(quitTitle);
    await expect(opened.questionBody).toHaveText(quitBody);
    await expect(opened.questionCancel).toHaveText("Cancel");
    await expect(opened.questionConfirm).toHaveText(quitButton);
    await expect(opened.modal).toBeVisible();

    await opened.questionConfirm.click();

    await expect(opened.modal).toHaveCount(0);
    await expect(opened.question).toHaveCount(0);
    await expect(opened.model.getEditSolutionButton(opened.id)).toHaveText(
      createText,
    );
    expect(opened.app.requests("getSubmission")).toHaveLength(0);
  });

  test("keeps the dialog and its app as they were when the question is declined", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const opened = await openLoadedModal(page, baseURL!, request, apiURL);
    const before = opened.app.summary();

    await opened.cancel.click();
    await expect(opened.question).toBeVisible();
    await opened.questionCancel.click();

    await expect(opened.question).toHaveCount(0);
    await expect(opened.modal).toBeVisible();
    await expect(opened.save).toBeEnabled();
    expect(opened.app.summary()).toEqual(before);
  });

  test("asks the same question when Escape is pressed", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const opened = await openLoadedModal(page, baseURL!, request, apiURL);

    await page.keyboard.press("Escape");

    await expect(opened.question).toBeVisible();
    await expect(opened.questionTitle).toHaveText(quitTitle);
    await expect(opened.modal).toBeVisible();
  });

  test("asks the same question when the page behind the dialog is clicked", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const opened = await openLoadedModal(page, baseURL!, request, apiURL);

    await page.mouse.click(2, 2);

    await expect(opened.question).toBeVisible();
    await expect(opened.questionTitle).toHaveText(quitTitle);
    await expect(opened.modal).toBeVisible();
  });

  test("closes without a question while the app imports (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const opened = await openLoadedModal(page, baseURL!, request, apiURL);
    opened.app.behave("importTask", "hold");
    await chooseFile(page, opened, {
      name: "held.sb3",
      mimeType: "application/octet-stream",
      buffer: Buffer.from("held import"),
    });
    await opened.app.waitForRequests("importTask", 1);
    await expect(opened.save).toBeDisabled();

    await opened.cancel.click();

    await expect(opened.modal).toHaveCount(0);
    await expect(opened.question).toHaveCount(0);

    opened.app.release("importTask");
  });
});
