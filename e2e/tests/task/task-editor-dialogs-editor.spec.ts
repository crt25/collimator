import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { chooseFrench } from "./solve-load-helpers";
import {
  captureSent,
  checkXPositionTemplateHash,
  chooseEnglish,
  createText,
  documentIds,
  editorDocument,
  EditorDialogs,
  editText,
  openCreateFormWithFile,
  openCreateFormWithStub,
  loadsOfDocument,
  quitBody,
  quitButton,
  quitTitle,
  routeStub,
} from "./task-editor-dialogs-helpers";
import {
  openStoredTask,
  readStored,
  saveSuccess,
  taskPath,
  tasksPath,
} from "./task-form-submit-helpers";

test.describe("the task editor of the create form", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("opens the Scratch app on the default task in the language of the header", async ({
    page,
    baseURL,
  }) => {
    const { dialogs, editor } = await openCreateFormWithStub(page, baseURL!);

    await dialogs.openLoadedEditor();

    await expect(dialogs.editorFrame).toHaveCount(1);
    await expect(dialogs.editorFrame).toHaveAttribute(
      "src",
      /\/scratch\/edit$/,
    );
    expect(editor.entries("loadTask")).toHaveLength(1);
    expect(editor.entries("loadTask")[0]).toMatchObject({
      useDefaultTask: true,
      language: "en",
    });
  });

  test("opens the Jupyter app when the type is Jupyter", async ({
    page,
    baseURL,
  }) => {
    const { form, dialogs } = await openCreateFormWithStub(page, baseURL!);
    await form.setTaskType("JUPYTER");
    await expect(form.inputs.type).toHaveText("Jupyter");
    await expect(dialogs.question).toHaveCount(0);

    await dialogs.openLoadedEditor();

    await expect(dialogs.editorFrame).toHaveAttribute(
      "src",
      /\/jupyter\/.*crtMode=edit/,
    );
  });

  test("offers Import, Export, Cancel and Save, and no Reset", async ({
    page,
    baseURL,
  }) => {
    const { dialogs } = await openCreateFormWithStub(page, baseURL!);

    await dialogs.openLoadedEditor();

    for (const button of [
      dialogs.importButton,
      dialogs.exportButton,
      dialogs.cancelButton,
      dialogs.saveButton,
    ]) {
      await expect(button).toBeVisible();
      await expect(button).toBeEnabled();
    }
    await expect(dialogs.resetButton).toHaveCount(0);
  });

  test("keeps Import, Export and Save disabled until the app has loaded the task", async ({
    page,
    baseURL,
  }) => {
    const { dialogs, editor } = await openCreateFormWithStub(page, baseURL!);
    editor.behave("loadTask", "hold");

    await dialogs.openEditor();
    await expect.poll(() => editor.entries("loadTask").length).toBe(1);

    await expect(dialogs.importButton).toBeDisabled();
    await expect(dialogs.exportButton).toBeDisabled();
    await expect(dialogs.saveButton).toBeDisabled();
    editor.release();
    await expect(dialogs.importButton).toBeEnabled();
    await expect(dialogs.exportButton).toBeEnabled();
    await expect(dialogs.saveButton).toBeEnabled();
  });

  test("closes without a question when Cancel is clicked before the task has loaded", async ({
    page,
    baseURL,
  }) => {
    const { dialogs, editor } = await openCreateFormWithStub(page, baseURL!);
    editor.behave("loadTask", "hold");
    await dialogs.openEditor();
    await expect.poll(() => editor.entries("loadTask").length).toBe(1);

    await dialogs.cancelButton.click();

    await expect(dialogs.editor).toHaveCount(0);
    await expect(dialogs.question).toHaveCount(0);
  });

  test("asks whether to quit without saving when Cancel is clicked after the load", async ({
    page,
    baseURL,
  }) => {
    const { dialogs } = await openCreateFormWithStub(page, baseURL!);
    await dialogs.openLoadedEditor();

    await dialogs.cancelButton.click();

    await dialogs.expectQuestion(quitTitle, quitBody, quitButton);
    await expect(dialogs.editor).toBeVisible();
  });

  test("keeps the editor open and usable when the quit question is cancelled", async ({
    page,
    baseURL,
  }) => {
    const { dialogs } = await openCreateFormWithStub(page, baseURL!);
    await dialogs.openLoadedEditor();
    await dialogs.cancelButton.click();
    await expect(dialogs.question).toBeVisible();

    await dialogs.questionCancel.click();

    await expect(dialogs.question).toBeHidden();
    await expect(dialogs.editor).toBeVisible();
    await expect(dialogs.saveButton).toBeEnabled();
  });

  test("asks the same question when Escape is pressed in the editor", async ({
    page,
    baseURL,
  }) => {
    const { dialogs } = await openCreateFormWithStub(page, baseURL!);
    await dialogs.openLoadedEditor();

    await dialogs.escape();

    await dialogs.expectQuestion(quitTitle, quitBody, quitButton);
    await expect(dialogs.editor).toBeVisible();
  });

  test("closes the editor and leaves the form untouched when quitting is confirmed", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await routeStub(page);
    const { form } = await openStoredTask(page, baseURL!, request, apiURL);
    const dialogs = new EditorDialogs(page, form);
    await dialogs.openLoadedEditor();

    await dialogs.quitEditor();

    await expect(form.submitButton).toBeDisabled();
    await expect(form.allBadges).toHaveCount(0);
    await expect(form.editButton).toHaveText(editText);
  });

  test("closes the editor and gives the form the file when Save is clicked", async ({
    page,
    baseURL,
  }) => {
    const { form, dialogs } = await openCreateFormWithStub(page, baseURL!);
    await dialogs.openLoadedEditor();
    await expect(form.editButton).toHaveText(createText);
    await expect(form.submitButton).toBeDisabled();

    await dialogs.saveInEditor();

    await expect(form.editButton).toHaveText(editText);
    await expect(form.submitButton).toBeEnabled();
  });

  test("sends the initial solution without an id and with the tests of the app", async ({
    page,
    baseURL,
  }) => {
    const { form } = await openCreateFormWithFile(page, baseURL!, {
      passedTests: [{ identifier: "p", name: "p test", contextName: "ctx" }],
      failedTests: [{ identifier: "f", name: "f test", contextName: "ctx" }],
    });
    const sent = await captureSent(page, "POST", tasksPath);

    await form.submitButton.click();

    await page.waitForURL(/\/task\/\d+\/detail/);
    expect(sent).toHaveLength(1);
    const solutions = sent[0].solutions();
    expect(solutions).toHaveLength(1);
    expect(solutions[0]).toMatchObject({ id: null, isInitial: true });
    expect(
      solutions[0].tests.map(({ name, passed }) => ({ name, passed })),
    ).toEqual([
      { name: "f test", passed: false },
      { name: "p test", passed: true },
    ]);
  });

  test("shows the error, keeps the editor open and leaves the form unchanged when the app cannot produce the task", async ({
    page,
    baseURL,
  }) => {
    const { form, dialogs, editor } = await openCreateFormWithStub(
      page,
      baseURL!,
    );
    editor.behave("getTask", "error");
    await dialogs.openLoadedEditor();

    await dialogs.saveButton.click();

    await expect(
      page.getByText("Cannot save task: the editor refused getTask"),
    ).toBeVisible();
    await expect(dialogs.editor).toBeVisible();
    await expect(dialogs.saveButton).toBeEnabled();
    await dialogs.quitEditor();
    await expect(form.editButton).toHaveText(createText);
    await expect(form.submitButton).toBeDisabled();
  });

  test("loads the task in the language of the header", async ({
    page,
    baseURL,
  }) => {
    const { dialogs, editor } = await openCreateFormWithStub(page, baseURL!);
    await chooseFrench(page);

    await dialogs.openLoadedEditor();

    expect(editor.entries("loadTask")).toHaveLength(1);
    expect(editor.entries("loadTask")[0].language).toBe("fr");
    await dialogs.quitEditor();
    await chooseEnglish(page);
    await dialogs.openLoadedEditor();
    await expect.poll(() => editor.entries("loadTask").length).toBe(2);
    expect(editor.entries("loadTask")[1].language).toBe("en");
  });

  // Pinned as it is today: only `setLocale` goes to the new document, so the
  // editor comes up without a task.
  test("sends only the language, not the task, to an app which reloads while the editor is open (known quirk?)", async ({
    page,
    baseURL,
  }) => {
    const { dialogs, editor } = await openCreateFormWithStub(page, baseURL!);
    await dialogs.openLoadedEditor();
    const first = editor.entries("loadTask")[0].documentId;

    await editorDocument(page).evaluate(() => window.location.reload());

    await expect
      .poll(() => editor.log.filter((entry) => entry.documentId !== first))
      .toHaveLength(1);
    const next = editor.log.filter((entry) => entry.documentId !== first);
    expect(next[0]).toMatchObject({ method: "setLocale", language: "en" });
    expect(editor.entries("loadTask")).toHaveLength(1);
  });
});

test.describe("the task editor of the detail form", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("keeps the id of the stored initial solution when it is saved", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const editor = await routeStub(page);
    const { form, taskId } = await openStoredTask(
      page,
      baseURL!,
      request,
      apiURL,
    );
    const dialogs = new EditorDialogs(page, form);
    const before = await readStored(request, apiURL, taskId);
    expect(before.solutions).toHaveLength(1);
    const sent = await captureSent(page, "PATCH", taskPath(taskId));
    await dialogs.openLoadedEditor();
    await dialogs.saveInEditor();

    await form.submitButton.click();

    await expect(page.getByText(saveSuccess)).toBeVisible();
    expect(sent).toHaveLength(1);
    expect(sent[0].solutions()).toHaveLength(1);
    expect(sent[0].solutions()[0]).toMatchObject({
      id: before.solutions[0].id,
      isInitial: true,
    });
    const after = await readStored(request, apiURL, taskId);
    expect(after.fileText).toBe(editor.settings.taskContent);
    expect(after.solutions.map((solution) => solution.id)).toEqual([
      before.solutions[0].id,
    ]);
  });

  test("loads the file saved in between when the editor is opened again", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const editor = await routeStub(page);
    const { form } = await openStoredTask(page, baseURL!, request, apiURL);
    const dialogs = new EditorDialogs(page, form);
    await dialogs.openLoadedEditor();
    await dialogs.saveInEditor();

    await dialogs.openLoadedEditor();

    await expect.poll(() => documentIds(editor)).toHaveLength(2);
    await expect.poll(() => loadsOfDocument(editor, 1)).toHaveLength(1);
    expect(loadsOfDocument(editor, 0)[0]).toMatchObject({
      useDefaultTask: false,
      taskHash: await checkXPositionTemplateHash(),
    });
    expect(loadsOfDocument(editor, 1)[0]).toMatchObject({
      useDefaultTask: false,
      task: editor.settings.taskContent,
    });
  });
});
