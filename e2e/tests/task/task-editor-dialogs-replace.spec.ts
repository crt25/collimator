/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  captureSent,
  checkXPositionTemplateHash,
  EditorDialogs,
  editText,
  replaceFileBody,
  replaceFileTitle,
  routeStub,
} from "./task-editor-dialogs-helpers";
import {
  openStoredTask,
  readStored,
  saveSuccess,
  taskPath,
} from "./task-form-submit-helpers";

test.describe("the question before the task file of a task with reference solutions is replaced", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  const openWithSolutions = async (
    page: Parameters<typeof openStoredTask>[0],
    baseURL: string,
    request: Parameters<typeof openStoredTask>[2],
    apiURL: string,
  ) => {
    const editor = await routeStub(page);
    const opened = await openStoredTask(page, baseURL, request, apiURL, {
      extraSolution: true,
    });

    return {
      ...opened,
      editor,
      dialogs: new EditorDialogs(page, opened.form),
    };
  };

  test("asks before the editor opens, with its title, text and buttons", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { form, dialogs, editor } = await openWithSolutions(
      page,
      baseURL!,
      request,
      apiURL,
    );

    await form.editButton.click();

    await dialogs.expectQuestion(
      replaceFileTitle,
      replaceFileBody,
      "Yes, continue",
    );
    await expect(dialogs.editor).toHaveCount(0);
    expect(editor.log).toHaveLength(0);
  });

  test("changes nothing after Cancel or after Escape", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { form, dialogs, editor } = await openWithSolutions(
      page,
      baseURL!,
      request,
      apiURL,
    );
    await form.editButton.click();
    await expect(dialogs.question).toBeVisible();
    await dialogs.questionCancel.click();

    await expect(dialogs.question).toBeHidden();
    await expect(dialogs.editor).toHaveCount(0);
    await expect(form.submitButton).toBeDisabled();

    await form.editButton.click();
    await expect(dialogs.question).toBeVisible();
    await dialogs.escape();

    await expect(dialogs.question).toBeHidden();
    await expect(dialogs.editor).toHaveCount(0);
    await expect(form.submitButton).toBeDisabled();
    await expect(form.allBadges).toHaveCount(0);
    await expect(form.editButton).toHaveText(editText);
    expect(editor.log).toHaveLength(0);
  });

  test("opens the editor on the stored file when it is confirmed", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { form, dialogs, editor } = await openWithSolutions(
      page,
      baseURL!,
      request,
      apiURL,
    );
    await form.editButton.click();

    await dialogs.questionConfirm.click();

    await expect(dialogs.editor).toBeVisible();
    await expect(dialogs.saveButton).toBeEnabled();
    expect(editor.entries("loadTask")).toHaveLength(1);
    expect(editor.entries("loadTask")[0]).toMatchObject({
      useDefaultTask: false,
      language: "en",
      taskHash: await checkXPositionTemplateHash(),
    });
  });

  test("is not asked for a task which has no reference solutions besides the initial one", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await routeStub(page);
    const { form } = await openStoredTask(page, baseURL!, request, apiURL);
    const dialogs = new EditorDialogs(page, form);

    await form.editButton.click();

    await expect(dialogs.editor).toBeVisible();
    await expect(dialogs.question).toHaveCount(0);
  });

  test("removes the other reference solutions when a replaced file is saved", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { form, dialogs, editor, taskId } = await openWithSolutions(
      page,
      baseURL!,
      request,
      apiURL,
    );
    const sent = await captureSent(page, "PATCH", taskPath(taskId));
    await form.editButton.click();
    await dialogs.questionConfirm.click();
    await expect(dialogs.saveButton).toBeEnabled();
    await dialogs.saveInEditor();

    await form.submitButton.click();

    await expect(page.getByText(saveSuccess)).toBeVisible();
    expect(sent).toHaveLength(1);
    expect(sent[0].solutions()).toHaveLength(1);
    expect(sent[0].solutions()[0].isInitial).toBe(true);
    const stored = await readStored(request, apiURL, taskId);
    expect(stored.fileText).toBe(editor.settings.taskContent);
    expect(stored.solutions).toHaveLength(1);
    expect(stored.solutions[0].isInitial).toBe(true);
  });

  test("keeps the reference solutions when only the title is saved", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { form, taskId, title } = await openWithSolutions(
      page,
      baseURL!,
      request,
      apiURL,
    );
    const sent = await captureSent(page, "PATCH", taskPath(taskId));
    await form.inputs.title.fill(`${title} changed`);

    await form.submitButton.click();

    await expect(page.getByText(saveSuccess)).toBeVisible();
    expect(sent).toHaveLength(1);
    expect(sent[0].solutions()).toHaveLength(2);
    expect((await readStored(request, apiURL, taskId)).solutions).toHaveLength(
      2,
    );
  });

  // The question is confirmed when the editor is about to open, not when a
  // file has been replaced. Nothing takes the answer back when the editor is
  // cancelled, so the next save of the form removes the solutions. The text of
  // the question says they are deleted "when you save the task".
  test("removes the other reference solutions on a later save although the editor was cancelled (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { form, dialogs, taskId, title } = await openWithSolutions(
      page,
      baseURL!,
      request,
      apiURL,
    );
    const sent = await captureSent(page, "PATCH", taskPath(taskId));
    await form.editButton.click();
    await dialogs.questionConfirm.click();
    await expect(dialogs.saveButton).toBeEnabled();
    await dialogs.quitEditor();
    // control: nothing was replaced, the form is untouched
    await expect(form.submitButton).toBeDisabled();
    expect((await readStored(request, apiURL, taskId)).solutions).toHaveLength(
      2,
    );
    await form.inputs.title.fill(`${title} changed`);

    await form.submitButton.click();

    await expect(page.getByText(saveSuccess)).toBeVisible();
    expect(sent).toHaveLength(1);
    expect(sent[0].solutions()).toHaveLength(1);
    expect((await readStored(request, apiURL, taskId)).solutions).toHaveLength(
      1,
    );
  });

  test("shows the question as the general one, not under the id of the source (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { form, dialogs } = await openWithSolutions(
      page,
      baseURL!,
      request,
      apiURL,
    );

    await form.editButton.click();

    await expect(dialogs.question).toHaveCount(1);
    await expect(
      page.getByTestId("change-task-file-confirmation-modal"),
    ).toHaveCount(0);
  });

  test("opens the editor without the question after the replaced file was saved", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { form, dialogs, taskId } = await openWithSolutions(
      page,
      baseURL!,
      request,
      apiURL,
    );
    await form.editButton.click();
    await dialogs.questionConfirm.click();
    await expect(dialogs.saveButton).toBeEnabled();
    await dialogs.saveInEditor();
    await form.submitButton.click();
    await expect(page.getByText(saveSuccess)).toBeVisible();
    expect((await readStored(request, apiURL, taskId)).solutions).toHaveLength(
      1,
    );

    await form.editButton.click();

    await expect(dialogs.editor).toBeVisible();
    await expect(dialogs.question).toHaveCount(0);
  });
});
