import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { countRequests, expectKnownDefect } from "./task-form-fields-helpers";
import {
  changeTypeBody,
  changeTypeTitle,
  createText,
  documentIds,
  creationChangeTypeBody,
  EditorDialogs,
  editText,
  loadsOfDocument,
  openCreateFormWithFile,
  routeStub,
  captureSent,
} from "./task-editor-dialogs-helpers";
import {
  fileRequiredText,
  openStoredTask,
  readStored,
  saveSuccess,
  taskPath,
  tasksPath,
} from "./task-form-submit-helpers";

test.describe("the change-type question on a stored task", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("asks with the text about the existing task and its reference solutions", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { form } = await openStoredTask(page, baseURL!, request, apiURL);
    const dialogs = new EditorDialogs(page, form);

    await form.setTaskType("JUPYTER");

    await dialogs.expectQuestion(
      changeTypeTitle,
      changeTypeBody,
      "Yes, change type",
    );
    await expect(form.inputs.type).toHaveText("Scratch");
  });

  test("closes with Escape like Cancel and keeps the type and the file", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { form } = await openStoredTask(page, baseURL!, request, apiURL);
    const dialogs = new EditorDialogs(page, form);
    await form.setTaskType("JUPYTER");
    await expect(dialogs.question).toBeVisible();

    await dialogs.escape();

    await expect(dialogs.question).toBeHidden();
    await expect(form.inputs.type).toHaveText("Scratch");
    await expect(form.editButton).toHaveText(editText);
    await expect(form.submitButton).toBeDisabled();
    await expect(form.allBadges).toHaveCount(0);
  });

  test("asks nothing when the type that is already shown is chosen", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { form } = await openStoredTask(page, baseURL!, request, apiURL);
    const dialogs = new EditorDialogs(page, form);

    await form.setTaskType("SCRATCH");

    await expect(form.inputs.type).toHaveText("Scratch");
    await expect(dialogs.question).toHaveCount(0);
    await expect(form.submitButton).toBeDisabled();
  });

  test("asks again when the type is chosen again after Cancel", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { form } = await openStoredTask(page, baseURL!, request, apiURL);
    const dialogs = new EditorDialogs(page, form);
    await form.setTaskType("JUPYTER");
    await form.cancel();

    await form.setTaskType("JUPYTER");

    await expect(dialogs.question).toBeVisible();
    await expect(dialogs.questionTitle).toHaveText(changeTypeTitle);
    await expect(form.inputs.type).toHaveText("Scratch");
  });

  test("shows the new type without a file and sends nothing until it is saved", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { form, taskId } = await openStoredTask(
      page,
      baseURL!,
      request,
      apiURL,
    );
    const patches = countRequests(page, "PATCH", taskPath(taskId));
    await form.setTaskType("JUPYTER");

    await form.confirm();

    await expect(form.inputs.type).toHaveText("Jupyter");
    await expect(form.badge("type")).toBeVisible();
    await expect(form.editButton).toHaveText(createText);
    await expect(form.submitButton).toBeEnabled();
    await page.reload();
    await expect(form.inputs.title).not.toHaveValue("");
    await expect(form.inputs.type).toHaveText("Scratch");
    await expect(form.editButton).toHaveText(editText);
    expect(patches.count).toBe(0);
    expect((await readStored(request, apiURL, taskId)).task.type).toBe(
      "SCRATCH",
    );
  });

  test("applies further type changes at once, also back to the stored type", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { form } = await openStoredTask(page, baseURL!, request, apiURL);
    const dialogs = new EditorDialogs(page, form);
    await form.setTaskType("JUPYTER");
    await form.confirm();

    await form.setTaskType("SCRATCH");

    await expect(form.inputs.type).toHaveText("Scratch");
    await expect(dialogs.question).toHaveCount(0);
    await expect(form.badge("type")).toHaveCount(0);
    await expect(form.editButton).toHaveText(createText);
    await expect(form.submitButton).toBeEnabled();
  });

  test("refuses to save a confirmed type change without a new file", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { form, taskId } = await openStoredTask(
      page,
      baseURL!,
      request,
      apiURL,
    );
    const patches = countRequests(page, "PATCH", taskPath(taskId));
    await form.setTaskType("JUPYTER");
    await form.confirm();

    await form.submitButton.click();

    await expect(form.form.getByText(fileRequiredText)).toBeVisible();
    await expect(page.getByText(fileRequiredText)).toHaveCount(2);
    await expect(form.inputs.type).toHaveText("Jupyter");
    expect(patches.count).toBe(0);
  });

  test("stores a confirmed type change with a new file and drops the other reference solutions", async ({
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
      {
        extraSolution: true,
      },
    );
    const dialogs = new EditorDialogs(page, form);
    expect((await readStored(request, apiURL, taskId)).solutions).toHaveLength(
      2,
    );
    await form.setTaskType("JUPYTER");
    await form.confirm();
    await dialogs.openLoadedEditor();
    await expect(dialogs.question).toHaveCount(0);
    await dialogs.saveInEditor();
    const sent = await captureSent(page, "PATCH", taskPath(taskId));

    await form.submitButton.click();

    await expect(page.getByText(saveSuccess)).toBeVisible();
    expect(sent).toHaveLength(1);
    expect(sent[0].parts.type).toBe("JUPYTER");
    expect(sent[0].solutions()).toHaveLength(1);
    expect(sent[0].solutions()[0].isInitial).toBe(true);
    const stored = await readStored(request, apiURL, taskId);
    expect(stored.task.type).toBe("JUPYTER");
    expect(stored.fileText).toBe(editor.settings.taskContent);
    expect(stored.solutions).toHaveLength(1);
    expect(stored.solutions[0].isInitial).toBe(true);
  });

  test("keeps the stored task and its reference solutions when a confirmed type change is not saved", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { form, taskId } = await openStoredTask(
      page,
      baseURL!,
      request,
      apiURL,
      {
        extraSolution: true,
      },
    );
    await form.setTaskType("JUPYTER");
    await form.confirm();
    await expect(form.inputs.type).toHaveText("Jupyter");

    await page.reload();

    await expect(form.inputs.title).not.toHaveValue("");
    await expect(form.inputs.type).toHaveText("Scratch");
    await expect(form.editButton).toHaveText(editText);
    const stored = await readStored(request, apiURL, taskId);
    expect(stored.task.type).toBe("SCRATCH");
    expect(stored.solutions).toHaveLength(2);
  });

  test("opens the editor of the new type on the default task without a second question", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const editor = await routeStub(page);
    const { form } = await openStoredTask(page, baseURL!, request, apiURL, {
      extraSolution: true,
    });
    const dialogs = new EditorDialogs(page, form);
    await form.setTaskType("JUPYTER");
    await form.confirm();

    await dialogs.openLoadedEditor();

    await expect(dialogs.question).toHaveCount(0);
    await expect(dialogs.editorFrame).toHaveAttribute(
      "src",
      /\/jupyter\/.*crtMode=edit/,
    );
    expect(editor.entries("loadTask")).toHaveLength(1);
    expect(editor.entries("loadTask")[0]).toMatchObject({
      useDefaultTask: true,
      language: "en",
    });
  });

  // The editor opens with the file only while `hasTypeChanged` is false, and
  // that is reset by a submit, so the file saved in between is not loaded.
  test("opens the editor on the file which was saved after a type change (known defect)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const editor = await routeStub(page);
    const { form } = await openStoredTask(page, baseURL!, request, apiURL);
    const dialogs = new EditorDialogs(page, form);
    await form.setTaskType("JUPYTER");
    await form.confirm();
    await dialogs.openLoadedEditor();
    await dialogs.saveInEditor();
    await expect(form.editButton).toHaveText(editText);

    await dialogs.openLoadedEditor();

    // control: the second document of the editor was loaded with a task
    await expect.poll(() => documentIds(editor)).toHaveLength(2);
    await expect.poll(() => loadsOfDocument(editor, 1)).toHaveLength(1);
    await expectKnownDefect(
      expect
        .poll(() => loadsOfDocument(editor, 1)[0].task, { timeout: 1000 })
        .toBe(editor.settings.taskContent),
    );
  });
});

test.describe("the change-type question on the create form", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("asks with the text of the creation, without the reference solutions", async ({
    page,
    baseURL,
  }) => {
    const { form, dialogs } = await openCreateFormWithFile(page, baseURL!);

    await form.setTaskType("JUPYTER");

    await dialogs.expectQuestion(
      changeTypeTitle,
      creationChangeTypeBody,
      "Yes, change type",
    );
    await expect(form.inputs.type).toHaveText("Scratch");
  });

  test("keeps the type and the file after Cancel and after Escape", async ({
    page,
    baseURL,
  }) => {
    const { form, dialogs } = await openCreateFormWithFile(page, baseURL!);
    await form.setTaskType("JUPYTER");
    await form.cancel();

    await expect(form.inputs.type).toHaveText("Scratch");
    await expect(form.editButton).toHaveText(editText);

    await form.setTaskType("JUPYTER");
    await expect(dialogs.question).toBeVisible();
    await dialogs.escape();

    await expect(dialogs.question).toBeHidden();
    await expect(form.inputs.type).toHaveText("Scratch");
    await expect(form.editButton).toHaveText(editText);
  });

  test("empties the file when the question is confirmed", async ({
    page,
    baseURL,
  }) => {
    const { form } = await openCreateFormWithFile(page, baseURL!);
    await form.setTaskType("JUPYTER");

    await form.confirm();

    await expect(form.inputs.type).toHaveText("Jupyter");
    await expect(form.editButton).toHaveText(createText);
    await expect(form.submitButton).toBeEnabled();
  });

  test("creates the task with the new type and the file saved after the question", async ({
    page,
    baseURL,
  }) => {
    const { form, dialogs, editor } = await openCreateFormWithFile(
      page,
      baseURL!,
    );
    await form.setTaskType("JUPYTER");
    await form.confirm();
    editor.settings.taskContent = `second task bytes ${Date.now()}`;
    await dialogs.openLoadedEditor();
    await dialogs.saveInEditor();
    const sent = await captureSent(page, "POST", tasksPath);

    await form.submitButton.click();

    await page.waitForURL(/\/task\/\d+\/detail/);
    expect(sent).toHaveLength(1);
    expect(sent[0].parts.type).toBe("JUPYTER");
    expect(sent[0].body).toContain(editor.settings.taskContent);
  });
});
