import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  isRequest,
  openStoredTask,
  routeEditor,
  saveSuccess,
} from "./task-form-submit-helpers";
import { openDetailForm } from "./task-form-fields-helpers";
import {
  createTaskWithoutInitial,
  hash,
  readFiles,
  sentUpdate,
  taskPath,
} from "./task-update-helpers";
import {
  openFormWithRemoval,
  readExtraSolutions,
  save,
} from "./reference-solution-saving-helpers";

test.describe("the request which updates a task", () => {
  test.beforeEach(async ({ context, page }) => {
    await useAdminUser(context);
    await routeEditor(page);
  });

  test("sends the solutions which are not the initial one first, each with its file in the same place, and the initial one last", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { form, taskId, title } = await openStoredTask(
      page,
      baseURL!,
      request,
      apiURL,
      { extraSolution: true },
    );
    const before = await readFiles(request, apiURL, taskId);
    const extra = before.solutions.find((solution) => !solution.isInitial)!;
    const initial = before.solutions.find((solution) => solution.isInitial)!;
    expect(hash(extra.file)).not.toBe(hash(initial.file));
    await form.inputs.title.fill(`${title} changed`);
    const sent = page.waitForRequest(isRequest("PATCH", taskPath(taskId)));

    await form.submitButton.click();

    const update = sentUpdate(await sent);
    expect(update.solutions.map((entry) => entry.id)).toEqual([
      extra.id,
      initial.id,
    ]);
    expect(update.solutions.map((entry) => entry.isInitial)).toEqual([
      false,
      true,
    ]);
    expect(update.solutionFiles.map(hash)).toEqual([
      hash(extra.file),
      hash(initial.file),
    ]);
    await expect(page.getByText(saveSuccess)).toBeVisible();
    const after = await readFiles(request, apiURL, taskId);
    expect(after.solutions.map((solution) => solution.id).sort()).toEqual(
      [extra.id, initial.id].sort(),
    );
  });

  test("saves a task which has no initial solution with the solutions it has and adds none", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { taskId, title, solutionId } = await createTaskWithoutInitial(
      request,
      apiURL,
    );
    const form = await openDetailForm(page, baseURL!, taskId);
    const before = await readFiles(request, apiURL, taskId);
    await form.inputs.title.fill(`${title} changed`);
    const sent = page.waitForRequest(isRequest("PATCH", taskPath(taskId)));

    await form.submitButton.click();

    const update = sentUpdate(await sent);
    expect(update.solutions).toHaveLength(1);
    expect(update.solutions[0]).toMatchObject({
      id: solutionId,
      isInitial: false,
    });
    expect(update.solutionFiles.map(hash)).toEqual([
      hash(before.solutions[0].file),
    ]);
    await expect(page.getByText(saveSuccess)).toBeVisible();
    const after = await readFiles(request, apiURL, taskId);
    expect(after.title).toBe(`${title} changed`);
    expect(after.solutions.map((solution) => solution.id)).toEqual([
      solutionId,
    ]);
    expect(after.solutions[0].isInitial).toBe(false);
  });

  test("sends from the reference solutions tab the stored task fields and file, the kept solutions and the initial solution last", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const opened = await openFormWithRemoval(
      page,
      baseURL!,
      request,
      apiURL,
      1,
    );
    const before = await readFiles(request, apiURL, opened.taskId);
    const initial = before.solutions.find((solution) => solution.isInitial)!;
    const sent = page.waitForRequest(
      isRequest("PATCH", taskPath(opened.taskId)),
    );

    const response = await save(page, opened.model, opened.taskId);

    const update = sentUpdate(await sent);
    expect(update.text("title")).toBe(before.title);
    expect(update.text("description")).toBe(before.description);
    expect(update.text("type")).toBe(before.type);
    expect(update.text("isPublic")).toBe(String(before.isPublic));
    expect(hash(update.taskFile)).toBe(hash(before.taskFile));
    expect(update.solutions.map((entry) => entry.id)).toEqual([
      opened.kept[0].id,
      initial.id,
    ]);
    expect(update.solutionFiles.map((file) => file.toString())).toEqual([
      opened.kept[0].content,
      initial.file.toString(),
    ]);
    expect((await response).status()).toBe(200);
    const stored = await readExtraSolutions(request, apiURL, opened.taskId);
    expect(stored.map((solution) => solution.id)).toEqual([opened.kept[0].id]);
  });
});
