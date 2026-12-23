/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  addCreatedEntry,
  closeStudents,
  createStoredTaskWithSolutions,
  downloadHash,
  expectIds,
  failRequests,
  formLocator,
  isResponse,
  makePublic,
  makeSolveTests,
  openEditor,
  openFormWithRemoval,
  openReferenceSolutions,
  openStoredSolutions,
  putIntoUse,
  readExtraSolutions,
  readStoredTask,
  removeButton,
  routeSolveApp,
  save,
  saveErrorText,
  saveInEditor,
  saveSuccess,
  solutionsPath,
  taskPath,
  unique,
  lockedTitle,
} from "./reference-solution-pages-helpers";
import { captureSent } from "./reference-solution-editing-helpers";

test.describe("saving on the /task/{id}/reference-solutions page", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test.afterEach(async () => {
    await closeStudents();
  });

  test("stores a new solution with its file and tests, confirms with a message and disables Save", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const app = await routeSolveApp(page);
    const { taskId } = await createStoredTaskWithSolutions(request, apiURL, 0);
    const model = await openReferenceSolutions(page, baseURL!, taskId);
    const tests = makeSolveTests("page", 1, 1);
    const title = unique("page saved");
    const content = unique("page file");
    await addCreatedEntry(page, model, app, {
      title,
      description: "page description",
      content,
      failedTests: tests.failed,
      passedTests: tests.passed,
    });

    const response = await save(page, model, taskId);

    expect(response.status()).toBe(200);
    await expect(page.getByText(saveSuccess)).toBeVisible();
    await expect(model.submitButton).toBeDisabled();
    const stored = await readExtraSolutions(request, apiURL, taskId);
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({
      title,
      description: "page description",
      isInitial: false,
      fileText: content,
    });
    expect(stored[0].tests).toEqual([
      { ...tests.failed[0], passed: false },
      { ...tests.passed[0], passed: true },
    ]);
  });

  test("keeps the initial solution of the task, with its id and file, when the others are saved", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { model, kept, taskId } = await openFormWithRemoval(
      page,
      baseURL!,
      request,
      apiURL,
      1,
    );
    const before = await readStoredTask(request, apiURL, taskId);
    const initial = before.solutions.find((solution) => solution.isInitial);
    await model.getTitleInput(kept[0].id).fill("edited next to the initial");

    await save(page, model, taskId);

    await expect(page.getByText(saveSuccess)).toBeVisible();
    const after = await readStoredTask(request, apiURL, taskId);
    expect(after.solutions.filter((solution) => solution.isInitial)).toEqual([
      expect.objectContaining({
        id: initial?.id,
        title: initial?.title,
        fileText: initial?.fileText,
      }),
    ]);
    expect(
      after.solutions
        .filter((solution) => !solution.isInitial)
        .map(({ id, title }) => ({ id, title })),
    ).toEqual([{ id: kept[0].id, title: "edited next to the initial" }]);
    await expectIds(model, [kept[0].id]);
  });

  test("keeps the title, description, type, visibility and file of a public task", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const created = await createStoredTaskWithSolutions(request, apiURL, 2);
    await makePublic(request, apiURL, created.taskId);
    const before = await readStoredTask(request, apiURL, created.taskId);
    expect(before.isPublic).toBe(true);
    const fileBefore = await downloadHash(request, apiURL, created.taskId);
    const model = await openReferenceSolutions(
      page,
      baseURL!,
      created.taskId,
      created.entries,
    );
    await removeButton(page, created.entries[1].id).click();
    await model.getTitleInput(created.entries[0].id).fill("public edit");

    await save(page, model, created.taskId);

    await expect(page.getByText(saveSuccess)).toBeVisible();
    const after = await readStoredTask(request, apiURL, created.taskId);
    expect({
      title: after.title,
      description: after.description,
      type: after.type,
      isPublic: after.isPublic,
    }).toEqual({
      title: before.title,
      description: before.description,
      type: before.type,
      isPublic: true,
    });
    expect(await downloadHash(request, apiURL, created.taskId)).toBe(
      fileBefore,
    );
  });

  test("updates the title and the description of a stored solution in place and leaves the others", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { model, kept, taskId } = await openFormWithRemoval(
      page,
      baseURL!,
      request,
      apiURL,
      2,
    );
    const before = await readExtraSolutions(request, apiURL, taskId);
    await model.getTitleInput(kept[0].id).fill("changed title");
    await model.getDescriptionTextarea(kept[0].id).fill("changed description");

    await save(page, model, taskId);

    await expect(page.getByText(saveSuccess)).toBeVisible();
    const after = await readExtraSolutions(request, apiURL, taskId);
    const byId = (list: typeof after, id: number) =>
      list.find((solution) => solution.id === id);
    expect(after).toHaveLength(2);
    expect(byId(after, kept[0].id)).toMatchObject({
      title: "changed title",
      description: "changed description",
      fileText: byId(before, kept[0].id)?.fileText,
    });
    expect(byId(after, kept[1].id)).toMatchObject({
      title: kept[1].title,
      description: kept[1].description,
      fileText: byId(before, kept[1].id)?.fileText,
    });
  });

  test("deletes only the solution which was removed, from the middle of three", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { model, entries, taskId } = await openStoredSolutions(
      page,
      baseURL!,
      request,
      apiURL,
      3,
    );
    await removeButton(page, entries[1].id).click();
    await expectIds(model, [entries[0].id, entries[2].id]);

    await save(page, model, taskId);

    await expect(page.getByText(saveSuccess)).toBeVisible();
    const after = await readStoredTask(request, apiURL, taskId);
    expect(
      after.solutions
        .filter((solution) => !solution.isInitial)
        .map((solution) => solution.id)
        .sort(),
    ).toEqual([entries[0].id, entries[2].id].sort());
    expect(
      after.solutions.filter((solution) => solution.isInitial),
    ).toHaveLength(1);
  });

  test("leaves only the initial solution when every solution is removed, and shows an empty list without an error", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { model, entries, taskId } = await openStoredSolutions(
      page,
      baseURL!,
      request,
      apiURL,
      2,
    );
    await removeButton(page, entries[0].id).click();
    await removeButton(page, entries[1].id).click();
    await expectIds(model, []);

    await save(page, model, taskId);

    await expect(page.getByText(saveSuccess)).toBeVisible();
    await expect(page.getByText(saveErrorText)).toHaveCount(0);
    const after = await readStoredTask(request, apiURL, taskId);
    expect(after.solutions.map((solution) => solution.isInitial)).toEqual([
      true,
    ]);
    await expectIds(model, []);
  });

  test("shows the error message and keeps the edit and the enabled Save when the save fails", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { model, kept, taskId } = await openFormWithRemoval(
      page,
      baseURL!,
      request,
      apiURL,
      1,
    );
    await model.getTitleInput(kept[0].id).fill("not stored");
    await failRequests(page, "PATCH", taskPath(taskId), { status: 500 });

    await model.submitButton.click();

    await expect(page.getByText(saveErrorText)).toBeVisible();
    await expect(page.getByText(saveSuccess)).toHaveCount(0);
    await expect(model.getTitleInput(kept[0].id)).toHaveValue("not stored");
    await expect(model.submitButton).toBeEnabled();
    const stored = await readExtraSolutions(request, apiURL, taskId);
    expect(stored.map((solution) => solution.title)).toContain(kept[0].title);
    expect(stored.map((solution) => solution.title)).not.toContain(
      "not stored",
    );
  });

  test("shows the same message when the save request cannot be sent", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { model, kept, taskId } = await openFormWithRemoval(
      page,
      baseURL!,
      request,
      apiURL,
      1,
    );
    await model.getTitleInput(kept[0].id).fill("not sent");
    await failRequests(page, "PATCH", taskPath(taskId), "abort");

    await model.submitButton.click();

    await expect(page.getByText(saveErrorText)).toBeVisible();
    await expect(page.getByText(saveSuccess)).toHaveCount(0);
    await expect(model.getTitleInput(kept[0].id)).toHaveValue("not sent");
    await expect(model.submitButton).toBeEnabled();
  });

  test("refuses the save of a task which came into use after the page loaded, with the general message and an editable form", async ({
    page,
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const { model, kept, taskId } = await openFormWithRemoval(
      page,
      baseURL!,
      request,
      apiURL,
      1,
    );
    await putIntoUse(browser, baseURL!, taskId);
    await model.getTitleInput(kept[0].id).fill("too late");

    const response = await save(page, model, taskId);

    expect(response.status()).toBe(409);
    await expect(page.getByText(saveErrorText)).toBeVisible();
    await expect(page.getByText(saveSuccess)).toHaveCount(0);
    const stored = await readExtraSolutions(request, apiURL, taskId);
    expect(stored.map((solution) => solution.title)).not.toContain("too late");
    // the page never asks again whether the task is in use (known quirk?)
    await expect(page.getByText(lockedTitle)).toHaveCount(0);
    await expect(model.getTitleInput(kept[0].id)).toBeEnabled();
    await expect(model.submitButton).toBeEnabled();
  });

  test("asks the backend for the solutions again after a save and keeps the rows", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { model, kept, taskId } = await openFormWithRemoval(
      page,
      baseURL!,
      request,
      apiURL,
      1,
    );
    const calls: string[] = [];
    page.on("request", (sent) => {
      const path = new URL(sent.url()).pathname;
      if (
        (sent.method() === "PATCH" && path === taskPath(taskId)) ||
        (sent.method() === "GET" && path === solutionsPath(taskId))
      ) {
        calls.push(`${sent.method()} ${path}`);
      }
    });
    await model.getTitleInput(kept[0].id).fill("after the save");

    await save(page, model, taskId);

    await expect(page.getByText(saveSuccess)).toBeVisible();
    await expect
      .poll(() => calls)
      .toEqual([`PATCH ${taskPath(taskId)}`, `GET ${solutionsPath(taskId)}`]);
    await expectIds(model, [kept[0].id]);
    await expect(model.getTitleInput(kept[0].id)).toHaveValue("after the save");
    await expect(formLocator(page)).toBeVisible();
  });

  test("stores a solution once when it is saved twice without a reload, under a new id (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const app = await routeSolveApp(page);
    const { taskId } = await createStoredTaskWithSolutions(request, apiURL, 0);
    const model = await openReferenceSolutions(page, baseURL!, taskId);
    const id = await addCreatedEntry(page, model, app, {
      title: "first save",
      content: unique("first save file"),
    });
    const first = await save(page, model, taskId);
    expect(first.status()).toBe(200);
    await expect(page.getByText(saveSuccess)).toBeVisible();
    const [storedFirst] = await readExtraSolutions(request, apiURL, taskId);
    expect(storedFirst.title).toBe("first save");

    // typing alone does not enable Save, so the file is replaced as well
    await model.getTitleInput(id).fill("second save");
    app.settings.content = unique("second save file");
    await openEditor(page, model, id);
    await saveInEditor(page);
    await expect(model.submitButton).toBeEnabled();
    const sent = await captureSent(page, "PATCH", taskPath(taskId));
    const second = page.waitForResponse(isResponse("PATCH", taskPath(taskId)));
    await model.submitButton.click();

    expect((await second).status()).toBe(200);
    expect(sent[0].solutions().filter((s) => !s.isInitial)).toMatchObject([
      { id: null },
    ]);
    await expect
      .poll(async () =>
        (await readExtraSolutions(request, apiURL, taskId)).map(
          ({ title, fileText }) => ({ title, fileText }),
        ),
      )
      .toEqual([{ title: "second save", fileText: app.settings.content }]);
    const [storedSecond] = await readExtraSolutions(request, apiURL, taskId);
    expect(storedSecond.id).not.toBe(storedFirst.id);
    await expect(page.getByText(saveErrorText)).toHaveCount(0);
  });
});
