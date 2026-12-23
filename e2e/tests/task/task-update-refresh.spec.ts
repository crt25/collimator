/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { APIRequestContext, Page } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { closeStudents } from "./solve-submit-helpers";
import { replaceFileTitle } from "./task-editor-dialogs-helpers";
import { createUsedLesson, lockedTitle } from "./task-detail-pages-helpers";
import { TaskFormFieldsPageModel } from "./task-form-fields-page-model";
import { TaskFormReferenceSolutionsPageModel } from "./task-form-reference-solutions-page-model";
import {
  addCreatedEntry,
  createStoredTaskWithSolutions,
  openReferenceSolutions,
  removeButton,
  routeSolveApp,
  save,
} from "./reference-solution-saving-helpers";
import { expectKnownDefect } from "./task-form-fields-helpers";
import {
  isRequest,
  openStoredTask,
  routeEditor,
  saveSuccess,
  solutionsPath,
  downloadPath,
  taskPath,
} from "./task-form-submit-helpers";
import { heading, refocus, spinner, tab } from "./task-view-helpers";
import {
  flipByte,
  gateGets,
  hash,
  isGet,
  readFiles,
  refocusAll,
  sentUpdate,
  updateElsewhere,
} from "./task-update-helpers";

test.describe("what a saved task changes on the reference solutions tab", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  /** An Edit-Task page of a task with a solution, changed to Jupyter, saved. */
  const saveClearingAll = async (
    page: Page,
    baseURL: string,
    request: APIRequestContext,
    apiURL: string,
    beforeSave: (taskId: number) => Promise<void> = async () => {},
  ) => {
    await routeEditor(page);
    const { form, taskId } = await openStoredTask(
      page,
      baseURL,
      request,
      apiURL,
      { extraSolution: true },
    );
    const before = await readFiles(request, apiURL, taskId);
    const extra = before.solutions.find((solution) => !solution.isInitial)!;
    await form.setTaskType("JUPYTER");
    await form.confirm();
    await form.openEditTaskModal();
    await form.saveTask();
    await expect(form.submitButton).toBeEnabled();
    await beforeSave(taskId);
    await form.submitButton.click();
    await expect(page.getByText(saveSuccess)).toBeVisible();
    const after = await readFiles(request, apiURL, taskId);
    // the save deleted the solution
    expect(after.solutions.map((solution) => solution.isInitial)).toEqual([
      true,
    ]);

    return { taskId, extra };
  };

  test("lists no reference solution on the tab when the save was refreshed before the tab is opened", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    let refetched: Promise<unknown> = Promise.resolve();
    const { extra } = await saveClearingAll(
      page,
      baseURL!,
      request,
      apiURL,
      async (id) => {
        refetched = page.waitForResponse((response) =>
          isGet(solutionsPath(id))(response.request()),
        );
      },
    );
    await refetched;

    await tab(page, "Reference Solutions").click();

    const model = await TaskFormReferenceSolutionsPageModel.create(page);
    await expect(spinner(page)).toHaveCount(0);
    await expect(page.getByTestId(`solution-${extra.id}`)).toHaveCount(0);
    expect(await model.getAllSolutionsIds()).toEqual([]);
  });

  test("lists the reference solutions which the save deleted when the tab is opened before the refreshed record arrives (known defect)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const solutions: { current?: Awaited<ReturnType<typeof gateGets>> } = {};
    const { taskId, extra } = await saveClearingAll(
      page,
      baseURL!,
      request,
      apiURL,
      async (id) => {
        solutions.current = await gateGets(page, solutionsPath(id));
        solutions.current.close();
      },
    );
    const held = solutions.current!;
    await expect.poll(() => held.gate.held).toBe(1);

    await tab(page, "Reference Solutions").click();

    await TaskFormReferenceSolutionsPageModel.create(page);
    await expect(spinner(page)).toHaveCount(0);
    // the record of the tab is the one from before the save
    await expect(page.getByTestId(`solution-${extra.id}`)).toBeVisible();
    const refetched = page.waitForResponse((response) =>
      isGet(solutionsPath(taskId))(response.request()),
    );
    held.open();
    await refetched;
    // the refreshed record does not reach the form of the tab
    await expectKnownDefect(
      expect(page.getByTestId(`solution-${extra.id}`)).toHaveCount(0, {
        timeout: 2000,
      }),
    );
    // a page which is loaded again lists none
    await page.reload();
    const reloaded = await TaskFormReferenceSolutionsPageModel.create(page);
    await expect(spinner(page)).toHaveCount(0);
    expect(await reloaded.getAllSolutionsIds()).toEqual([]);
  });

  test("offers the question about the reference solutions on the details tab after a solution was added on this tab", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const app = await routeSolveApp(page);
    await routeEditor(page);
    const { taskId } = await createStoredTaskWithSolutions(request, apiURL, 0);
    const model = await openReferenceSolutions(page, baseURL!, taskId);
    await addCreatedEntry(page, model, app, {
      title: "an added solution",
      content: `added file ${Date.now()}`,
    });
    const refetched = page.waitForResponse((response) =>
      isGet(solutionsPath(taskId))(response.request()),
    );

    const response = await save(page, model, taskId);

    expect((await response).status()).toBe(200);
    await refetched;
    await tab(page, "Task Details").click();
    const form = await TaskFormFieldsPageModel.create(page);
    await form.editButton.click();
    await expect(form.confirmationModal.getByRole("heading")).toHaveText(
      replaceFileTitle,
    );
  });

  test("shows the form of the tab at once from what the details tab loaded and still asks for the record again", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await routeEditor(page);
    const { taskId } = await openStoredTask(page, baseURL!, request, apiURL);
    const solutions = await gateGets(page, solutionsPath(taskId));
    solutions.close();

    // a visit within two seconds of the first request is not asked for again
    await expect(async () => {
      await tab(page, "Reference Solutions").click();
      await expect(
        page.getByTestId("task-reference-solutions-form"),
      ).toBeVisible();
      await expect(spinner(page)).toHaveCount(0);
      try {
        await expect
          .poll(() => solutions.gate.held, { timeout: 1000 })
          .toBeGreaterThan(0);
      } catch (error) {
        await tab(page, "Task Details").click();
        await TaskFormFieldsPageModel.create(page);
        throw error;
      }
    }).toPass({ timeout: 20000 });
    solutions.open();
  });
});

test.describe("what the page does when it is focused again", () => {
  test.beforeEach(async ({ context, page }) => {
    await useAdminUser(context);
    await routeEditor(page);
  });

  test.afterEach(async () => {
    await closeStudents();
  });

  test("shows the lock when the task has become used in the meantime", async ({
    page,
    baseURL,
    request,
    apiURL,
    browser,
  }) => {
    const { form, taskId } = await openStoredTask(
      page,
      baseURL!,
      request,
      apiURL,
    );
    await expect(page.getByText(lockedTitle)).toHaveCount(0);
    await expect(form.inputs.title).toBeEnabled();
    await createUsedLesson(browser, baseURL!, request, apiURL, taskId);

    await refocus(page, solutionsPath(taskId));

    await expect(page.getByText(lockedTitle)).toBeVisible();
    await expect(form.inputs.title).toBeDisabled();
  });

  test("keeps what the teacher typed when the stored task has not changed", async ({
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
    );
    await form.inputs.title.fill(`${title} typed`);

    await refocus(page, solutionsPath(taskId));

    await expect(form.inputs.title).toHaveValue(`${title} typed`);
    await expect(form.badge("title")).toBeVisible();
  });

  test("keeps what the teacher typed when the stored title has changed elsewhere", async ({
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
    );
    await form.inputs.title.fill(`${title} typed`);
    await updateElsewhere(request, apiURL, taskId, {
      title: `${title} elsewhere`,
    });

    await refocus(page, solutionsPath(taskId));

    // the page took the stored record: its heading shows the other title
    await expect(heading(page, `${title} elsewhere`)).toBeVisible();
    await expect(form.inputs.title).toHaveValue(`${title} typed`);
    await expect(form.badge("title")).toBeVisible();
  });
});

test.describe("a file which was changed elsewhere", () => {
  test.beforeEach(async ({ context, page }) => {
    await useAdminUser(context);
    await routeEditor(page);
  });

  test("is overwritten by the next save of a page which was open before, also when the new file has the size of the old one (known quirk?)", async ({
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
    );
    const before = await readFiles(request, apiURL, taskId);
    const other = flipByte(before.taskFile);
    await updateElsewhere(request, apiURL, taskId, {
      taskFile: other,
      title: `${title} elsewhere`,
    });
    expect(hash((await readFiles(request, apiURL, taskId)).taskFile)).toBe(
      hash(other),
    );
    await refocusAll(page, [downloadPath(taskId), solutionsPath(taskId)]);
    // the page has taken the record which was stored elsewhere
    await expect(heading(page, `${title} elsewhere`)).toBeVisible();
    await form.inputs.title.fill(`${title} changed`);
    const sent = page.waitForRequest(isRequest("PATCH", taskPath(taskId)));

    await form.submitButton.click();

    const update = sentUpdate(await sent);
    await expect(page.getByText(saveSuccess)).toBeVisible();
    const after = await readFiles(request, apiURL, taskId);
    expect(hash(update.taskFile)).toBe(hash(before.taskFile));
    expect(hash(after.taskFile)).toBe(hash(before.taskFile));
  });

  test("is overwritten by the next save of a page which was open before, also when the new file has another size (known quirk?)", async ({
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
    );
    const before = await readFiles(request, apiURL, taskId);
    const longer = Buffer.concat([before.taskFile, Buffer.from("more")]);
    await updateElsewhere(request, apiURL, taskId, {
      taskFile: longer,
      title: `${title} elsewhere`,
    });
    await refocusAll(page, [downloadPath(taskId), solutionsPath(taskId)]);
    await expect(heading(page, `${title} elsewhere`)).toBeVisible();
    await form.inputs.title.fill(`${title} changed`);
    const sent = page.waitForRequest(isRequest("PATCH", taskPath(taskId)));

    await form.submitButton.click();

    const update = sentUpdate(await sent);
    await expect(page.getByText(saveSuccess)).toBeVisible();
    // as with the file of the same size: the size makes no difference
    expect(hash(update.taskFile)).toBe(hash(before.taskFile));
    const after = await readFiles(request, apiURL, taskId);
    expect(hash(after.taskFile)).toBe(hash(before.taskFile));
    expect(hash(after.taskFile)).not.toBe(hash(longer));
  });

  test("sends the file of a reference solution which was changed elsewhere to a file of the same size", async ({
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
    const other = flipByte(extra.file);
    await updateElsewhere(request, apiURL, taskId, {
      title: `${title} elsewhere`,
      solutionFiles: { [extra.id]: other },
    });
    const stored = await readFiles(request, apiURL, taskId);
    expect(
      hash(stored.solutions.find((solution) => solution.id === extra.id)!.file),
    ).toBe(hash(other));
    await refocusAll(page, [downloadPath(taskId), solutionsPath(taskId)]);
    await expect(heading(page, `${title} elsewhere`)).toBeVisible();
    await form.inputs.title.fill(`${title} changed`);
    const sent = page.waitForRequest(isRequest("PATCH", taskPath(taskId)));

    await form.submitButton.click();

    const update = sentUpdate(await sent);
    await expect(page.getByText(saveSuccess)).toBeVisible();
    const ids = update.solutions.map((entry) => entry.id);
    expect(hash(update.solutionFiles[ids.indexOf(extra.id)])).toBe(hash(other));
    const after = await readFiles(request, apiURL, taskId);
    expect(
      hash(after.solutions.find((solution) => solution.id === extra.id)!.file),
    ).toBe(hash(other));
  });

  test("sends from the reference solutions tab the task file which was changed elsewhere", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await routeSolveApp(page);
    const stored = await createStoredTaskWithSolutions(request, apiURL, 2);
    const model = await openReferenceSolutions(
      page,
      baseURL!,
      stored.taskId,
      stored.entries,
    );
    const before = await readFiles(request, apiURL, stored.taskId);
    const other = flipByte(before.taskFile);
    await updateElsewhere(request, apiURL, stored.taskId, {
      taskFile: other,
      title: `${before.title} elsewhere`,
    });
    await refocusAll(page, [
      downloadPath(stored.taskId),
      solutionsPath(stored.taskId),
    ]);
    await expect(heading(page, `${before.title} elsewhere`)).toBeVisible();
    await removeButton(page, stored.entries[1].id).click();
    await expect(model.submitButton).toBeEnabled();
    const sent = page.waitForRequest(
      isRequest("PATCH", taskPath(stored.taskId)),
    );

    await model.submitButton.click();

    const update = sentUpdate(await sent);
    await expect(page.getByText(saveSuccess)).toBeVisible();
    expect(hash(update.taskFile)).toBe(hash(other));
    const after = await readFiles(request, apiURL, stored.taskId);
    expect(hash(after.taskFile)).toBe(hash(other));
  });
});
