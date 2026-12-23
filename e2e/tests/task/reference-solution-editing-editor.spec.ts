/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { Page } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { hash, readStored } from "./task-form-submit-helpers";
import { checkXPositionTemplateHash } from "./task-editor-dialogs-helpers";
import {
  addEntry,
  captureSent,
  createButtonText,
  createStoredTaskWithSolutions,
  editButtonText,
  entryOf,
  filesRequired,
  makeSolveTests,
  modalOf,
  openEditor,
  openReferenceSolutions,
  routeSolveApp,
  saveInEditor,
  taskPath,
  titleRequired,
} from "./reference-solution-editing-helpers";

const quitEditor = async (page: Page) => {
  const modal = modalOf(page);
  await modal.cancel.click();
  await modal.confirm.click();
  await expect(modal.modal).toHaveCount(0);
};

test.describe("the editor of a reference solution", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("gives the editor the task alone for a new entry", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const app = await routeSolveApp(page);
    const { taskId } = await createStoredTaskWithSolutions(request, apiURL, 0);
    const model = await openReferenceSolutions(page, baseURL!, taskId);
    const id = await addEntry(model);

    await openEditor(page, model, id);

    expect(app.entries("loadSubmission")).toHaveLength(0);
    expect(app.entries("loadTask")).toHaveLength(1);
    expect(app.entries("loadTask")[0]).toMatchObject({
      taskHash: await checkXPositionTemplateHash(),
      language: "en",
    });
  });

  test("gives the editor the task and the stored file of the entry it was opened for", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const app = await routeSolveApp(page);
    const { taskId, entries } = await createStoredTaskWithSolutions(
      request,
      apiURL,
      2,
    );
    const model = await openReferenceSolutions(page, baseURL!, taskId, entries);

    await openEditor(page, model, entries[1].id);

    expect(app.entries("loadTask")).toHaveLength(0);
    expect(app.entries("loadSubmission")).toHaveLength(1);
    expect(app.entries("loadSubmission")[0]).toMatchObject({
      submission: entries[1].content,
      submissionHash: hash(entries[1].content),
      taskHash: await checkXPositionTemplateHash(),
      language: "en",
    });
  });

  test("gives the editor the stored bytes and the stored mime type of the file", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const app = await routeSolveApp(page);
    const { taskId, entries } = await createStoredTaskWithSolutions(
      request,
      apiURL,
      1,
    );
    const model = await openReferenceSolutions(page, baseURL!, taskId, entries);

    await openEditor(page, model, entries[0].id);

    expect(app.entries("loadSubmission")).toHaveLength(1);
    expect(app.entries("loadSubmission")[0].submissionHash).toBe(
      hash(entries[0].content),
    );
    expect(app.entries("loadSubmission")[0].submissionType).toBe(
      "application/json",
    );
  });

  test("leaves the entry and the form unchanged when the editor is cancelled", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await routeSolveApp(page);
    const { taskId, entries } = await createStoredTaskWithSolutions(
      request,
      apiURL,
      1,
    );
    const model = await openReferenceSolutions(page, baseURL!, taskId, entries);
    await openEditor(page, model, entries[0].id);

    await quitEditor(page);

    await expect(model.submitButton).toBeDisabled();
    await expect(model.getTitleInput(entries[0].id)).toHaveValue(
      entries[0].title,
    );
    await expect(model.getDescriptionTextarea(entries[0].id)).toHaveValue(
      entries[0].description,
    );
    await expect(model.getEditSolutionButton(entries[0].id)).toHaveText(
      editButtonText,
    );
  });

  test("sets the file of a new entry with a save in the editor and enables Save", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await routeSolveApp(page);
    const { taskId } = await createStoredTaskWithSolutions(request, apiURL, 0);
    const model = await openReferenceSolutions(page, baseURL!, taskId);
    const id = await addEntry(model);
    await model.fillReferenceSolution(id, {
      title: "a title",
      description: "a description",
    });
    await expect(model.getEditSolutionButton(id)).toHaveText(createButtonText);

    await openEditor(page, model, id);
    await saveInEditor(page);

    await expect(model.getEditSolutionButton(id)).toHaveText(editButtonText);
    await expect(model.submitButton).toBeEnabled();
    await expect(model.getTitleInput(id)).toHaveValue("a title");
  });

  test("clears the missing-file message at once when the editor saves the missing file", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await routeSolveApp(page);
    const { taskId } = await createStoredTaskWithSolutions(request, apiURL, 0);
    const model = await openReferenceSolutions(page, baseURL!, taskId);
    const sent = await captureSent(page, "PATCH", taskPath(taskId));
    const id = await addEntry(model);
    await model.fillReferenceSolution(id, {
      title: "a title",
      description: "a description",
    });
    await model.submitButton.click();
    await expect(page.getByText(filesRequired)).toBeVisible();
    expect(sent).toHaveLength(0);

    await openEditor(page, model, id);
    await saveInEditor(page);

    await expect(page.getByText(filesRequired)).toHaveCount(0);
    await expect(model.getEditSolutionButton(id)).toHaveText(editButtonText);
    expect(sent).toHaveLength(0);
  });

  test("makes the form dirty when the editor saves a stored entry without a change", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await routeSolveApp(page);
    const { taskId, entries } = await createStoredTaskWithSolutions(
      request,
      apiURL,
      1,
    );
    const model = await openReferenceSolutions(page, baseURL!, taskId, entries);
    await expect(model.submitButton).toBeDisabled();
    await openEditor(page, model, entries[0].id);

    await saveInEditor(page);

    await expect(model.submitButton).toBeEnabled();
  });

  test("changes only the file of the entry the editor was opened for", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const app = await routeSolveApp(page, { content: `changed ${Date.now()}` });
    const { taskId, entries } = await createStoredTaskWithSolutions(
      request,
      apiURL,
      2,
    );
    const model = await openReferenceSolutions(page, baseURL!, taskId, entries);
    await openEditor(page, model, entries[1].id);
    await saveInEditor(page);

    await openEditor(page, model, entries[0].id);
    await quitEditor(page);
    await openEditor(page, model, entries[1].id);
    await quitEditor(page);

    const loads = app.entries("loadSubmission");
    expect(loads).toHaveLength(3);
    expect(loads[1].submission).toBe(entries[0].content);
    expect(loads[2].submission).toBe(app.settings.content);
    expect(loads[2].submission).not.toBe(entries[1].content);
  });

  test("sends the tests of a saved editor, failed first and then passed, with the new entry as a new solution", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const tests = makeSolveTests("created", 2, 1);
    const app = await routeSolveApp(page, {
      failedTests: tests.failed,
      passedTests: tests.passed,
    });
    const { taskId } = await createStoredTaskWithSolutions(request, apiURL, 0);
    const model = await openReferenceSolutions(page, baseURL!, taskId);
    const sent = await captureSent(page, "PATCH", taskPath(taskId));
    const id = await addEntry(model);
    await model.fillReferenceSolution(id, {
      title: "a created title",
      description: "a created description",
    });
    await openEditor(page, model, id);
    await saveInEditor(page);

    await model.submitButton.click();

    await expect.poll(() => sent.length).toBe(1);
    const created = sent[0]
      .solutions()
      .filter((solution) => !solution.isInitial) as unknown as {
      id: number | null;
      title: string;
      tests: {
        identifier: string;
        name: string;
        contextName: string;
        passed: boolean;
      }[];
    }[];
    expect(created).toHaveLength(1);
    expect(created[0].id).toBeNull();
    expect(created[0].title).toBe("a created title");
    expect(created[0].tests).toMatchObject([
      { ...tests.failed[0], passed: false },
      { ...tests.failed[1], passed: false },
      { ...tests.passed[0], passed: true },
    ]);

    await expect
      .poll(async () => (await readStored(request, apiURL, taskId)).solutions)
      .toHaveLength(2);
    const stored = (await readStored(request, apiURL, taskId)).solutions.find(
      (solution) => !solution.isInitial,
    );
    expect(stored?.fileText).toBe(app.settings.content);
    expect(stored?.tests.map(({ name, passed }) => ({ name, passed }))).toEqual(
      [
        { name: tests.failed[0].name, passed: false },
        { name: tests.failed[1].name, passed: false },
        { name: tests.passed[0].name, passed: true },
      ],
    );
  });

  test("sends the tests of a saved editor for a stored entry with its id", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const tests = makeSolveTests("stored", 1, 2);
    await routeSolveApp(page, {
      failedTests: tests.failed,
      passedTests: tests.passed,
    });
    const { taskId, entries } = await createStoredTaskWithSolutions(
      request,
      apiURL,
      1,
    );
    const model = await openReferenceSolutions(page, baseURL!, taskId, entries);
    const sent = await captureSent(page, "PATCH", taskPath(taskId));
    await openEditor(page, model, entries[0].id);
    await saveInEditor(page);

    await model.submitButton.click();

    await expect.poll(() => sent.length).toBe(1);
    const updated = sent[0]
      .solutions()
      .filter((solution) => !solution.isInitial) as unknown as {
      id: number | null;
      tests: { name: string; passed: boolean }[];
    }[];
    expect(updated).toHaveLength(1);
    expect(updated[0].id).toBe(entries[0].id);
    expect(updated[0].tests).toMatchObject([
      { name: tests.failed[0].name, passed: false },
      { name: tests.passed[0].name, passed: true },
      { name: tests.passed[1].name, passed: true },
    ]);
  });

  test("keeps the editor open and the entry unchanged when the app cannot build the submission", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const app = await routeSolveApp(page, { behaviour: "error" });
    const { taskId, entries } = await createStoredTaskWithSolutions(
      request,
      apiURL,
      1,
    );
    const model = await openReferenceSolutions(page, baseURL!, taskId, entries);
    const modal = await openEditor(page, model, entries[0].id);

    await modal.save.click();

    await expect.poll(() => app.entries("getSubmission").length).toBe(1);
    await expect(modal.save).toBeEnabled();
    await expect(modal.modal).toBeVisible();
    await quitEditor(page);
    await expect(model.getEditSolutionButton(entries[0].id)).toHaveText(
      editButtonText,
    );
    await expect(model.submitButton).toBeDisabled();
  });

  test("keeps the entry and the form when the editor of a new entry cannot build the submission", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const app = await routeSolveApp(page, { behaviour: "error" });
    const { taskId } = await createStoredTaskWithSolutions(request, apiURL, 0);
    const model = await openReferenceSolutions(page, baseURL!, taskId);
    const id = await addEntry(model);
    const modal = await openEditor(page, model, id);

    await modal.save.click();

    await expect.poll(() => app.entries("getSubmission").length).toBe(1);
    await expect(modal.save).toBeEnabled();
    await expect(modal.modal).toBeVisible();
    await quitEditor(page);
    await expect(model.getEditSolutionButton(id)).toHaveText(createButtonText);
  });

  // The schema also checks the tests of an entry, but the page shows no message
  // for them: Save does nothing. The real app sends a name for every test, so
  // only the stand-in reaches it (known quirk?).
  test("blocks Save without any message for a test without a name (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await routeSolveApp(page, {
      failedTests: [{ identifier: "id", name: "", contextName: "context" }],
    });
    const { taskId } = await createStoredTaskWithSolutions(request, apiURL, 0);
    const model = await openReferenceSolutions(page, baseURL!, taskId);
    const sent = await captureSent(page, "PATCH", taskPath(taskId));
    const id = await addEntry(model);
    await model.fillReferenceSolution(id, {
      title: "a title",
      description: "a description",
    });
    await openEditor(page, model, id);
    await saveInEditor(page);
    await expect(model.getEditSolutionButton(id)).toHaveText(editButtonText);

    await model.submitButton.click();

    // the Save click was handled once a cleared title is checked at once
    await model.getTitleInput(id).fill("");
    await expect(page.getByText(titleRequired)).toBeVisible();
    expect(sent).toHaveLength(0);
    await expect(
      entryOf(page, id).locator('[data-part="error-text"]').filter({
        hasText: /\S/,
      }),
    ).toHaveCount(1);
  });

  test("blocks Save without any message for a test without identifier and context (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await routeSolveApp(page, {
      passedTests: [{ name: "a test without identifier" }],
    });
    const { taskId } = await createStoredTaskWithSolutions(request, apiURL, 0);
    const model = await openReferenceSolutions(page, baseURL!, taskId);
    const sent = await captureSent(page, "PATCH", taskPath(taskId));
    const id = await addEntry(model);
    await model.fillReferenceSolution(id, {
      title: "a title",
      description: "a description",
    });
    await openEditor(page, model, id);
    await saveInEditor(page);
    await expect(model.getEditSolutionButton(id)).toHaveText(editButtonText);

    await model.submitButton.click();

    await model.getTitleInput(id).fill("");
    await expect(page.getByText(titleRequired)).toBeVisible();
    expect(sent).toHaveLength(0);
    await expect(
      entryOf(page, id).locator('[data-part="error-text"]').filter({
        hasText: /\S/,
      }),
    ).toHaveCount(1);
  });

  test("saves a test with null identifier and context", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await routeSolveApp(page, {
      passedTests: [
        { identifier: null, name: "a plain test", contextName: null },
      ],
    });
    const { taskId } = await createStoredTaskWithSolutions(request, apiURL, 0);
    const model = await openReferenceSolutions(page, baseURL!, taskId);
    const sent = await captureSent(page, "PATCH", taskPath(taskId));
    const id = await addEntry(model);
    await model.fillReferenceSolution(id, {
      title: "a title",
      description: "a description",
    });
    await openEditor(page, model, id);
    await saveInEditor(page);

    await model.submitButton.click();

    await expect.poll(() => sent.length).toBe(1);
  });
});
