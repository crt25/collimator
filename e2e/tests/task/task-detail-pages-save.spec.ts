/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  closeStudents,
  adminHeaders,
  joinAsStudent,
} from "./solve-submit-helpers";
import { TaskEditModalPageModel } from "./task-edit-modal-page-model";
import { TaskFormFieldsPageModel } from "./task-form-fields-page-model";
import {
  breadcrumb,
  lockedExplanation,
  lockedTitle,
  paragraph,
  tab,
} from "./task-detail-pages-helpers";
import {
  addReferenceSolution,
  adminPage,
  createLessonWithTasks,
  downloadPath,
  failRequests,
  hash,
  inLessonWithStudentsText,
  isRequest,
  isResponse,
  openStoredTask,
  readStored,
  routeEditor,
  saveErrorText,
  saveFromEditor,
  saveSuccess,
  taskPath,
} from "./task-form-submit-helpers";

test.describe("/task/{id}/detail page saving", () => {
  let form: TaskFormFieldsPageModel;
  let taskId: number;
  let title: string;

  test.beforeEach(async ({ context, page }) => {
    await useAdminUser(context);
    await routeEditor(page);
  });

  test.afterEach(async () => {
    await closeStudents();
  });

  const open = async (
    page: Parameters<typeof openStoredTask>[0],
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

  const saveTitle = async (
    page: Parameters<typeof openStoredTask>[0],
    text: string,
  ) => {
    await form.inputs.title.fill(text);
    const saved = page.waitForResponse(isResponse("PATCH", taskPath(taskId)));
    await form.submitButton.click();
    expect((await saved).status()).toBe(200);
    await expect(page.getByText(saveSuccess)).toBeVisible();
  };

  test("keeps the reference solutions which are not the initial one over two saves and lists it in the tab", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await open(page, baseURL!, request, apiURL, { extraSolution: true });
    const before = await readStored(request, apiURL, taskId);
    expect(before.solutions).toHaveLength(2);
    const ids = before.solutions.map((solution) => solution.id).sort();

    await saveTitle(page, `${title} first`);
    await expect(form.submitButton).toBeDisabled();
    await saveTitle(page, `${title} second`);

    const after = await readStored(request, apiURL, taskId);
    expect(after.task.title).toBe(`${title} second`);
    expect(after.solutions.map((solution) => solution.id).sort()).toEqual(ids);
    expect(after.solutions.map((solution) => solution.fileHash).sort()).toEqual(
      before.solutions.map((solution) => solution.fileHash).sort(),
    );
    // the tab lists the solution which is not the initial one
    const extra = after.solutions.find((solution) => !solution.isInitial)!;
    await tab(page, "Reference Solutions").click();
    await expect(page.getByTestId(`solution-${extra.id}`)).toBeVisible();
  });

  test("replaces the file of the initial solution keeping its id and shows the new file in the export", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await open(page, baseURL!, request, apiURL);
    const editor = await routeEditor(page);
    const before = await readStored(request, apiURL, taskId);
    await saveFromEditor(form);
    await expect(form.submitButton).toBeEnabled();
    const saved = page.waitForResponse(isResponse("PATCH", taskPath(taskId)));

    await form.submitButton.click();

    expect((await saved).status()).toBe(200);
    await expect(page.getByText(saveSuccess)).toBeVisible();
    const after = await readStored(request, apiURL, taskId);
    expect(after.fileText).toBe(editor.settings.taskContent);
    expect(after.solutions).toHaveLength(1);
    expect(after.solutions[0].id).toBe(before.solutions[0].id);
    expect(after.solutions[0].fileText).toBe(editor.settings.solutionContent);
    // the page shows the new file too, not the one it loaded
    await page.getByTestId(`task-${taskId}-actions-dropdown-button`).click();
    const download = page.waitForEvent("download");
    await page.getByTestId(`task-${taskId}-export-button`).click();
    const exported = await (await download).createReadStream();
    const chunks: Buffer[] = [];
    for await (const chunk of exported) {
      chunks.push(chunk as Buffer);
    }
    expect(Buffer.concat(chunks).toString("utf-8")).toBe(
      editor.settings.taskContent,
    );
  });

  test("replaces the file after the question and then keeps only the initial solution", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await open(page, baseURL!, request, apiURL, { extraSolution: true });
    const editor = await routeEditor(page);
    const before = await readStored(request, apiURL, taskId);
    const initial = before.solutions.find((solution) => solution.isInitial)!;

    await form.editButton.click();
    await expect(form.confirmationModal).toBeVisible();
    await form.confirm();
    await (await TaskEditModalPageModel.create(page)).save();
    await expect(form.submitButton).toBeEnabled();
    await form.submitButton.click();

    await expect(page.getByText(saveSuccess)).toBeVisible();
    const after = await readStored(request, apiURL, taskId);
    expect(after.solutions).toHaveLength(1);
    expect(after.solutions[0].id).toBe(initial.id);
    expect(after.fileText).toBe(editor.settings.taskContent);
  });

  test("removes the other reference solutions after a confirmed type change with a new file", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await open(page, baseURL!, request, apiURL, { extraSolution: true });
    await routeEditor(page);
    await form.setTaskType("JUPYTER");
    await form.confirm();
    await saveFromEditor(form);

    await form.submitButton.click();

    await expect(page.getByText(saveSuccess)).toBeVisible();
    const after = await readStored(request, apiURL, taskId);
    expect(after.task.type).toBe("JUPYTER");
    expect(after.solutions).toHaveLength(1);
    expect(after.solutions[0].isInitial).toBe(true);
  });

  test("keeps the type and the reference solutions when the question about a type change is cancelled", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await open(page, baseURL!, request, apiURL, { extraSolution: true });

    await form.setTaskType("JUPYTER");
    await expect(form.confirmationModal).toBeVisible();
    await form.cancel();

    await expect(form.inputs.type).toHaveText("Scratch");
    await expect(form.submitButton).toBeDisabled();
    const after = await readStored(request, apiURL, taskId);
    expect(after.task.type).toBe("SCRATCH");
    expect(after.solutions).toHaveLength(2);
  });

  test("sends the stored file again when only the title changes", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await open(page, baseURL!, request, apiURL);
    const stored = await request.get(`${apiURL}${downloadPath(taskId)}`, {
      headers: adminHeaders(),
    });
    const bytes = await stored.body();
    const before = hash(bytes);
    const sent = page.waitForRequest(isRequest("PATCH", taskPath(taskId)));

    await saveTitle(page, `${title} renamed`);

    const body = (await sent).postDataBuffer()!;
    expect(body.includes(Buffer.from('name="taskFile"'))).toBe(true);
    expect(body.includes(bytes)).toBe(true);
    expect((await readStored(request, apiURL, taskId)).fileHash).toBe(before);
  });

  test("shows the conflict, the locked notice and the stored title when a student joined meanwhile", async ({
    page,
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    await open(page, baseURL!, request, apiURL);
    const { context, page: adminTab } = await adminPage(browser);
    try {
      const lesson = await createLessonWithTasks(adminTab, baseURL!, [taskId]);
      await joinAsStudent(browser, lesson, { stub: true, waitForApp: false });
    } finally {
      await context.close();
    }
    await form.inputs.title.fill(`${title} typed`);

    await form.submitButton.click();

    await expect(page.getByText(inLessonWithStudentsText)).toBeVisible();
    await expect(page.getByText(lockedTitle)).toBeVisible();
    await expect(page.getByText(lockedExplanation)).toBeVisible();
    await expect(form.inputs.title).toHaveValue(title);
    await expect(form.inputs.title).toBeDisabled();
    await expect(form.submitButton).toHaveCount(0);
    await expect(paragraph(page, title)).toHaveCount(1);
    expect((await readStored(request, apiURL, taskId)).task.title).toBe(title);
  });

  test("leaves the page as it was when the server fails", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await open(page, baseURL!, request, apiURL);
    await failRequests(page, "PATCH", taskPath(taskId), { status: 500 });
    await form.inputs.title.fill(`${title} typed`);

    await form.submitButton.click();

    await expect(page.getByText(saveErrorText)).toBeVisible();
    await expect(form.inputs.title).toHaveValue(`${title} typed`);
    await expect(form.submitButton).toBeEnabled();
    await expect(paragraph(page, title)).toHaveCount(1);
    await expect(page).toHaveTitle(`ClassMosaic - Edit Task - ${title}`);
    await expect(breadcrumb(page).getByRole("listitem")).toHaveText([
      "Home",
      "Tasks",
      title,
    ]);
  });

  test("removes a reference solution which was added elsewhere after the page loaded (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await open(page, baseURL!, request, apiURL);
    await addReferenceSolution(request, apiURL, taskId, "added elsewhere");
    expect((await readStored(request, apiURL, taskId)).solutions).toHaveLength(
      2,
    );

    await saveTitle(page, `${title} renamed`);

    const after = await readStored(request, apiURL, taskId);
    expect(after.task.title).toBe(`${title} renamed`);
    // the save sends the solutions the page loaded, and the backend deletes
    // the ones which are not sent: the solution added elsewhere is lost
    expect(after.solutions).toHaveLength(1);
    expect(after.solutions[0].isInitial).toBe(true);
  });
});
