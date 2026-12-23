/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { Page } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import checkXPositionWithAssertion from "../sessions/tasks/scratch/check-x-position-with-assertion";
import { TaskFormFieldsPageModel } from "./task-form-fields-page-model";
import { TaskEditModalPageModel } from "./task-edit-modal-page-model";
import { countRequests, expectKnownDefect } from "./task-form-fields-helpers";
import {
  addReferenceSolution,
  fileRequiredText,
  hash,
  isRequest,
  isResponse,
  makeTests,
  openStoredTask,
  readStored,
  referenceSolutionsSent,
  routeEditor,
  saveFromEditor,
  saveSuccess,
  solutionsPath,
  taskPath,
  textParts,
} from "./task-form-submit-helpers";

const sentPatch = (page: Page, taskId: number) =>
  page.waitForRequest(isRequest("PATCH", taskPath(taskId)));

const patched = (page: Page, taskId: number) =>
  page.waitForResponse(isResponse("PATCH", taskPath(taskId)));

test.describe("/task/{id}/detail submitting", () => {
  let form: TaskFormFieldsPageModel;
  let taskId: number;
  let title: string;

  test.beforeEach(async ({ context, page }) => {
    await useAdminUser(context);
    await routeEditor(page);
  });

  const open = async (
    page: Page,
    baseURL: string,
    request: Parameters<typeof openStoredTask>[2],
    apiURL: string,
    options: Parameters<typeof openStoredTask>[4] = {},
  ) => {
    ({ form, taskId, title } = await openStoredTask(
      page,
      baseURL,
      request,
      apiURL,
      options,
    ));
  };

  test("sends the new title and description with the unchanged file and initial solution", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await open(page, baseURL!, request, apiURL);
    const before = await readStored(request, apiURL, taskId);
    const sent = sentPatch(page, taskId);
    const response = patched(page, taskId);
    await form.inputs.title.fill(`${title} changed`);
    await form.inputs.description.fill("A changed description.");

    await form.submitButton.click();

    expect((await response).status()).toBe(200);
    expect(textParts(await sent)).toMatchObject({
      title: `${title} changed`,
      description: "A changed description.",
      type: "SCRATCH",
      isPublic: "false",
    });
    const after = await readStored(request, apiURL, taskId);
    expect(after.task.title).toBe(`${title} changed`);
    expect(after.fileHash).toBe(
      hash(await checkXPositionWithAssertion.template()),
    );
    expect(after.solutions).toHaveLength(1);
    expect(after.solutions[0].id).toBe(before.solutions[0].id);
    expect(after.solutions[0].isInitial).toBe(true);
    expect(after.solutions[0].fileHash).toBe(before.solutions[0].fileHash);
  });

  test("keeps a public task public when it is saved by the admin", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await open(page, baseURL!, request, apiURL, { isPublic: true });
    const sent = sentPatch(page, taskId);
    await form.inputs.title.fill(`${title} changed`);

    await form.submitButton.click();

    expect(textParts(await sent).isPublic).toBe("true");
    await expect(page.getByText(saveSuccess)).toBeVisible();
    expect((await readStored(request, apiURL, taskId)).task.isPublic).toBe(
      true,
    );
  });

  test("keeps the reference solutions which are not the initial one", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await open(page, baseURL!, request, apiURL, { extraSolution: true });
    const before = await readStored(request, apiURL, taskId);
    expect(before.solutions).toHaveLength(2);
    const sent = sentPatch(page, taskId);
    await form.inputs.title.fill(`${title} changed`);

    await form.submitButton.click();

    await expect(page.getByText(saveSuccess)).toBeVisible();
    expect(referenceSolutionsSent(await sent)).toHaveLength(2);
    const after = await readStored(request, apiURL, taskId);
    expect(after.solutions.map((solution) => solution.id).sort()).toEqual(
      before.solutions.map((solution) => solution.id).sort(),
    );
  });

  test("stores a file replaced in the editor and replaces the initial solution keeping its id; its tests are lost (known defect)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const tests = makeTests("replaced", 1, 2);
    await open(page, baseURL!, request, apiURL);
    const editor = await routeEditor(page, {
      failedTests: tests.failed,
      passedTests: tests.passed,
    });
    const before = await readStored(request, apiURL, taskId);
    await saveFromEditor(form);
    await expect(form.submitButton).toBeEnabled();
    const response = patched(page, taskId);

    await form.submitButton.click();

    expect((await response).status()).toBe(200);
    const after = await readStored(request, apiURL, taskId);
    expect(hash(after.fileText)).toBe(hash(editor.settings.taskContent));
    expect(after.solutions).toHaveLength(1);
    expect(after.solutions[0].id).toBe(before.solutions[0].id);
    expect(after.solutions[0].fileText).toBe(editor.settings.solutionContent);
    // the request carried the three tests, the stored solution has none
    await expectKnownDefect(
      (async () => {
        expect(after.solutions[0].tests).toEqual(
          expect.arrayContaining([
            { name: "replaced failed 0", passed: false },
            { name: "replaced passed 0", passed: true },
            { name: "replaced passed 1", passed: true },
          ]),
        );
        expect(after.solutions[0].tests).toHaveLength(3);
      })(),
    );
  });

  test("asks before the file is replaced when other reference solutions exist and keeps only the initial solution", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await open(page, baseURL!, request, apiURL, { extraSolution: true });
    const sent = sentPatch(page, taskId);

    await form.editButton.click();
    await expect(form.confirmationModal).toBeVisible();
    await form.confirm();
    await (await TaskEditModalPageModel.create(page)).save();
    await expect(form.submitButton).toBeEnabled();
    await form.submitButton.click();

    await expect(page.getByText(saveSuccess)).toBeVisible();
    expect(referenceSolutionsSent(await sent)).toHaveLength(1);
    const after = await readStored(request, apiURL, taskId);
    expect(after.solutions).toHaveLength(1);
    expect(after.solutions[0].isInitial).toBe(true);
  });

  test("asks for a file after a confirmed type change and sends nothing without one", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await open(page, baseURL!, request, apiURL);
    const patches = countRequests(page, "PATCH", taskPath(taskId));
    await form.setTaskType("JUPYTER");
    await form.confirm();

    await form.submitButton.click();

    await expect(page.getByText(fileRequiredText)).toHaveCount(2);
    await expect(form.error(fileRequiredText)).toHaveCount(1);
    await expect(form.editButton).toHaveText(
      "Create task in external application",
    );
    await expect(form.submitButton).toBeEnabled();
    expect(patches.count).toBe(0);
  });

  test("saves a type change with a new file as the new type and clears the other reference solutions", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await open(page, baseURL!, request, apiURL, { extraSolution: true });
    const editor = await routeEditor(page);
    const sent = sentPatch(page, taskId);
    await form.setTaskType("JUPYTER");
    await form.confirm();
    await saveFromEditor(form);

    await form.submitButton.click();

    await expect(page.getByText(saveSuccess)).toBeVisible();
    const request1 = await sent;
    expect(textParts(request1).type).toBe("JUPYTER");
    expect(referenceSolutionsSent(request1)).toHaveLength(1);
    const after = await readStored(request, apiURL, taskId);
    expect(after.task.type).toBe("JUPYTER");
    expect(after.fileText).toBe(editor.settings.taskContent);
    expect(after.solutions).toHaveLength(1);
    expect(after.solutions[0].fileText).toBe(editor.settings.solutionContent);
  });

  test("spends the clear flag with the save so that a later save keeps new solutions", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await open(page, baseURL!, request, apiURL, { extraSolution: true });
    await form.editButton.click();
    await form.confirm();
    await (await TaskEditModalPageModel.create(page)).save();
    await form.submitButton.click();
    await expect(page.getByText(saveSuccess)).toBeVisible();
    await addReferenceSolution(request, apiURL, taskId, "made later");
    // the page learns about the new solution when it reads the task again
    await expect(async () => {
      const read = page.waitForResponse(
        async (response) =>
          new URL(response.url()).pathname === solutionsPath(taskId) &&
          ((await response.json()).referenceSolutions ?? []).length === 2,
        { timeout: 3000 },
      );
      await page.evaluate(() => window.dispatchEvent(new Event("focus")));
      await read;
    }).toPass();
    const sent = sentPatch(page, taskId);
    await form.inputs.title.fill(`${title} again`);

    await form.submitButton.click();

    expect(referenceSolutionsSent(await sent)).toHaveLength(2);
    await expect
      .poll(
        async () =>
          (await readStored(request, apiURL, taskId)).solutions.length,
      )
      .toBe(2);
  });

  test("opens a default task before a saved type change and the saved file after it", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await open(page, baseURL!, request, apiURL);
    const editor = await routeEditor(page);
    await form.setTaskType("JUPYTER");
    await form.confirm();
    const loads = () =>
      editor.log.filter((entry) => entry.method === "loadTask");

    await form.openEditTaskModal();
    await expect.poll(() => loads().length).toBe(1);
    expect(loads()[0]).toMatchObject({ useDefaultTask: true, task: null });
    await form.saveTask();
    await form.submitButton.click();
    await expect(page.getByText(saveSuccess)).toBeVisible();
    await expect(form.editButton).toHaveText(
      "Edit task in external application",
    );

    await form.openEditTaskModal();

    await expect.poll(() => loads().length).toBe(2);
    expect(loads()[1]).toMatchObject({
      useDefaultTask: false,
      task: editor.settings.taskContent,
    });
  });

  test("shows the success toast and stays on the page after a save", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await open(page, baseURL!, request, apiURL);
    await form.inputs.title.fill(`${title} changed`);

    await form.submitButton.click();

    await expect(page.getByText(saveSuccess)).toBeVisible();
    await expect(page).toHaveURL(`${baseURL}/task/${taskId}/detail`);
    await expect(form.submitButton).toBeDisabled();
    await expect(form.inputs.title).toHaveValue(`${title} changed`);
  });

  test("submits with Enter in the title field", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await open(page, baseURL!, request, apiURL);
    const patches = countRequests(page, "PATCH", taskPath(taskId));
    await form.inputs.title.fill(`${title} changed`);

    await form.inputs.title.press("Enter");

    await expect(page.getByText(saveSuccess)).toBeVisible();
    expect(patches.count).toBe(1);
  });

  test("sends nothing for an untouched form", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await open(page, baseURL!, request, apiURL);
    const patches = countRequests(page, "PATCH", taskPath(taskId));
    await expect(form.submitButton).toBeDisabled();

    await form.inputs.title.press("Enter");
    await form.inputs.title.fill(`${title} changed`);
    await form.submitButton.click();

    await expect(page.getByText(saveSuccess)).toBeVisible();
    expect(patches.count).toBe(1);
  });
});
