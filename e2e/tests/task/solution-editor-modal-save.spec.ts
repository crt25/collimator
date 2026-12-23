import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  addEntry,
  createStoredTaskWithSolutions,
  makeSolveTests,
  openEditor,
  openReferenceSolutions,
  readExtraSolutions,
  routeSolveApp,
  save,
  saveSuccess,
  unique,
} from "./reference-solution-saving-helpers";
import { openLoadedModal, toasts } from "./solution-editor-modal-helpers";

const createText = "Create reference solution in external application";
const editText = "Edit reference solution in external application";

test.describe("saving in the dialog of a reference solution", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("hands the file of the app to the form, closes the dialog and stores the file with the form", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const app = await routeSolveApp(page);
    const { taskId } = await createStoredTaskWithSolutions(request, apiURL, 0);
    const model = await openReferenceSolutions(page, baseURL!, taskId);
    const id = await addEntry(model);
    const content = unique("modal file");
    await model.fillReferenceSolution(id, {
      title: unique("modal title"),
      description: "a description",
    });
    app.settings.content = content;
    await expect(model.getEditSolutionButton(id)).toHaveText(createText);
    const modal = await openEditor(page, model, id);

    await modal.save.click();

    await expect(modal.modal).toHaveCount(0);
    await expect(model.getEditSolutionButton(id)).toHaveText(editText);
    expect(app.entries("getSubmission")).toHaveLength(1);
    await save(page, model, taskId);
    await expect(page.getByText(saveSuccess)).toBeVisible();
    const stored = await readExtraSolutions(request, apiURL, taskId);
    expect(stored.map((solution) => solution.fileText)).toEqual([content]);
  });

  test("keeps the failed and the passed tests of the app with their flags", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const app = await routeSolveApp(page);
    const { taskId } = await createStoredTaskWithSolutions(request, apiURL, 0);
    const model = await openReferenceSolutions(page, baseURL!, taskId);
    const id = await addEntry(model);
    const tests = makeSolveTests("modal", 2, 1);
    await model.fillReferenceSolution(id, {
      title: unique("failing title"),
      description: "a description",
    });
    app.settings.content = unique("failing file");
    app.settings.failedTests = tests.failed;
    app.settings.passedTests = tests.passed;
    const modal = await openEditor(page, model, id);

    await modal.save.click();
    await expect(modal.modal).toHaveCount(0);
    await save(page, model, taskId);
    await expect(page.getByText(saveSuccess)).toBeVisible();

    const stored = await readExtraSolutions(request, apiURL, taskId);
    expect(stored[0].tests).toEqual([
      { ...tests.failed[0], passed: false },
      { ...tests.failed[1], passed: false },
      { ...tests.passed[0], passed: true },
    ]);
  });

  test("shows a spinner, disables Save and Cancel and asks the app once while the app builds the file", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const opened = await openLoadedModal(page, baseURL!, request, apiURL);
    opened.app.behave("getSubmission", "hold");

    await opened.save.click();

    await expect(opened.save.getByTestId("loading-spinner")).toBeAttached();
    await expect(opened.save).toBeDisabled();
    await opened.save.dispatchEvent("click");
    await expect(opened.cancel).toBeDisabled();
    await opened.app.waitForRequests("getSubmission", 1);
    await expect(opened.modal).toBeVisible();

    opened.app.release("getSubmission");

    await expect(opened.modal).toHaveCount(0);
    expect(opened.app.requests("getSubmission")).toHaveLength(1);
  });

  test("stays open with the failure icon and without a message when the app cannot build the file (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const opened = await openLoadedModal(page, baseURL!, request, apiURL);
    opened.app.behave("getSubmission", "error");

    await opened.save.click();

    await expect(opened.save.getByTestId("failure-icon")).toBeVisible();
    await expect(opened.modal).toBeVisible();
    await expect(opened.save).toBeEnabled();
    await expect(opened.cancel).toBeEnabled();
    await expect(toasts(page)).toHaveCount(0);
    await expect(opened.model.getEditSolutionButton(opened.id)).toHaveText(
      createText,
    );
  });

  test("closes on a second try after a first one failed", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const opened = await openLoadedModal(page, baseURL!, request, apiURL);
    opened.app.behave("getSubmission", "error");

    await opened.save.click();
    await expect(opened.save.getByTestId("failure-icon")).toBeVisible();
    // the button ignores clicks until its result icon is gone
    await expect(opened.save.getByTestId("failure-icon")).toHaveCount(0);
    opened.app.behave("getSubmission", "ok");

    await opened.save.click();

    await expect(opened.modal).toHaveCount(0);
    await expect(opened.model.getEditSolutionButton(opened.id)).toHaveText(
      editText,
    );
    expect(opened.app.requests("getSubmission")).toHaveLength(2);
  });
});
