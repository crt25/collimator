import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  addCreatedEntry,
  adminHeaders,
  captureSent,
  createStoredTaskWithSolutions,
  dragEntry,
  entryOf,
  expectIds,
  expectKnownDefect,
  hash,
  makeSolveTests,
  openEditor,
  openFormWithRemoval,
  openReferenceSolutions,
  openStoredSolutions,
  readExtraSolutions,
  readStoredTask,
  removeButton,
  routeSolveApp,
  save,
  saveInEditor,
  saveSuccess,
  taskPath,
  unique,
} from "./reference-solution-saving-helpers";

test.describe("saving the reference solutions of a task", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("stores a new solution with its title, description and file and reports it", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const app = await routeSolveApp(page);
    const { taskId } = await createStoredTaskWithSolutions(request, apiURL, 0);
    const model = await openReferenceSolutions(page, baseURL!, taskId);
    const title = unique("saved title");
    const content = unique("saved file");
    await addCreatedEntry(page, model, app, {
      title,
      description: "a saved description",
      content,
    });
    await expect(model.submitButton).toBeEnabled();

    const response = await save(page, model, taskId);

    expect((await response).status()).toBe(200);
    await expect(page.getByText(saveSuccess)).toBeVisible();
    await expect(model.submitButton).toBeDisabled();
    const stored = await readExtraSolutions(request, apiURL, taskId);
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({
      title,
      description: "a saved description",
      isInitial: false,
      fileText: content,
    });
  });

  test("stores the tests of the editor with their names, identifiers, contexts and flags", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const app = await routeSolveApp(page);
    const { taskId } = await createStoredTaskWithSolutions(request, apiURL, 0);
    const model = await openReferenceSolutions(page, baseURL!, taskId);
    const tests = makeSolveTests("saved", 1, 2);
    const sent = await captureSent(page, "PATCH", taskPath(taskId));
    await addCreatedEntry(page, model, app, {
      title: unique("tests title"),
      content: unique("tests file"),
      failedTests: tests.failed,
      passedTests: tests.passed,
    });

    await save(page, model, taskId);

    await expect(page.getByText(saveSuccess)).toBeVisible();
    const created = sent[0].solutions().filter((s) => !s.isInitial);
    expect(created[0].tests).toMatchObject([
      { name: tests.failed[0].name, passed: false },
      { name: tests.passed[0].name, passed: true },
      { name: tests.passed[1].name, passed: true },
    ]);
    const stored = await readExtraSolutions(request, apiURL, taskId);
    expect(stored[0].tests).toEqual([
      { ...tests.failed[0], passed: false },
      { ...tests.passed[0], passed: true },
      { ...tests.passed[1], passed: true },
    ]);
  });

  test("stores several new solutions in one save, each with its own file", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const app = await routeSolveApp(page);
    const { taskId } = await createStoredTaskWithSolutions(request, apiURL, 0);
    const model = await openReferenceSolutions(page, baseURL!, taskId);
    const stamp = Date.now();
    await addCreatedEntry(page, model, app, {
      title: `a first ${stamp}`,
      content: `first file ${stamp}`,
    });
    await addCreatedEntry(page, model, app, {
      title: `b second ${stamp}`,
      content: `second file ${stamp}`,
    });

    await save(page, model, taskId);

    await expect(page.getByText(saveSuccess)).toBeVisible();
    const stored = await readExtraSolutions(request, apiURL, taskId);
    expect(stored.map(({ title, fileText }) => ({ title, fileText }))).toEqual([
      { title: `a first ${stamp}`, fileText: `first file ${stamp}` },
      { title: `b second ${stamp}`, fileText: `second file ${stamp}` },
    ]);
  });

  test("changes the title and description of a stored solution in place", async ({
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
    await model.getTitleInput(kept[0].id).fill("a changed title");
    await model.getDescriptionTextarea(kept[0].id).fill("a changed text");

    const response = await save(page, model, taskId);

    expect((await response).status()).toBe(200);
    await expect(page.getByText(saveSuccess)).toBeVisible();
    const stored = await readExtraSolutions(request, apiURL, taskId);
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({
      id: kept[0].id,
      title: "a changed title",
      description: "a changed text",
      fileText: kept[0].content,
    });

    await page.reload();
    const reloaded = await openReferenceSolutions(page, baseURL!, taskId);
    await expectIds(reloaded, [kept[0].id]);
    await expect(reloaded.getTitleInput(kept[0].id)).toHaveValue(
      "a changed title",
    );
    await expect(reloaded.getDescriptionTextarea(kept[0].id)).toHaveValue(
      "a changed text",
    );
  });

  test("stores the file and the tests of a stored solution replaced in the editor", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const tests = makeSolveTests("replaced", 1, 1);
    const app = await routeSolveApp(page);
    const { model, kept, taskId } = await openFormWithRemoval(
      page,
      baseURL!,
      request,
      apiURL,
      1,
    );
    app.settings.content = unique("replacing file");
    app.settings.failedTests = tests.failed;
    app.settings.passedTests = tests.passed;
    await openEditor(page, model, kept[0].id);
    await saveInEditor(page);

    await save(page, model, taskId);

    await expect(page.getByText(saveSuccess)).toBeVisible();
    const stored = await readExtraSolutions(request, apiURL, taskId);
    expect(stored).toHaveLength(1);
    expect(stored[0].title).toBe(kept[0].title);
    expect(stored[0].fileText).toBe(app.settings.content);
    // the stored solution has no tests: same cause as the replaced initial
    // solution of the task form (known defect)
    await expectKnownDefect(
      expect
        .poll(() => stored[0].tests.map(({ name }) => name), { timeout: 1000 })
        .toEqual([tests.failed[0].name, tests.passed[0].name]),
    );
  });

  test("deletes the stored solution which was removed in the form and keeps the other", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { model, kept, removed, taskId } = await openFormWithRemoval(
      page,
      baseURL!,
      request,
      apiURL,
      1,
    );

    await save(page, model, taskId);

    await expect(page.getByText(saveSuccess)).toBeVisible();
    const stored = await readExtraSolutions(request, apiURL, taskId);
    expect(stored.map((solution) => solution.id)).toEqual([kept[0].id]);
    expect(stored.map((solution) => solution.id)).not.toContain(removed.id);

    await page.reload();
    const reloaded = await openReferenceSolutions(page, baseURL!, taskId);
    await expectIds(reloaded, [kept[0].id]);
  });

  test("deletes all stored solutions when the last one is removed and keeps the initial one", async ({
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
      1,
    );
    const before = await readStoredTask(request, apiURL, taskId);
    const initial = before.solutions.find((solution) => solution.isInitial);
    await removeButton(page, entries[0].id).click();
    await expectIds(model, []);
    await expect(model.submitButton).toBeEnabled();

    const response = await save(page, model, taskId);

    expect((await response).status()).toBe(200);
    await expect(page.getByText(saveSuccess)).toBeVisible();
    const after = await readStoredTask(request, apiURL, taskId);
    expect(after.solutions.filter((solution) => !solution.isInitial)).toEqual(
      [],
    );
    expect(after.solutions.filter((solution) => solution.isInitial)).toEqual([
      expect.objectContaining({
        title: initial?.title,
        fileText: initial?.fileText,
      }),
    ]);
  });

  test("keeps the initial solution with its title and file when other solutions are saved", async ({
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
    const initial = before.solutions.filter((solution) => solution.isInitial);
    expect(initial).toHaveLength(1);
    await model.getTitleInput(kept[0].id).fill("only the extra one");

    await save(page, model, taskId);

    await expect(page.getByText(saveSuccess)).toBeVisible();
    const after = await readStoredTask(request, apiURL, taskId);
    const initialAfter = after.solutions.filter(
      (solution) => solution.isInitial,
    );
    expect(initialAfter).toHaveLength(1);
    expect(initialAfter[0]).toMatchObject({
      title: initial[0].title,
      description: initial[0].description,
      fileText: initial[0].fileText,
    });
    expect(hash(initialAfter[0].fileText)).toBe(hash(initial[0].fileText));
  });

  test("saves twice in a row and keeps the first edit", async ({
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
    await removeButton(page, entries[2].id).click();
    await model.getTitleInput(entries[0].id).fill("first edit");
    const first = await save(page, model, taskId);
    expect(first.status()).toBe(200);
    await expect(page.getByText(saveSuccess)).toBeVisible();
    await expect(model.submitButton).toBeDisabled();

    // typing alone does not enable Save, so another entry is removed
    await removeButton(page, entries[1].id).click();
    await model.getDescriptionTextarea(entries[0].id).fill("second edit");
    await expect(model.submitButton).toBeEnabled();
    const second = await save(page, model, taskId);

    expect(second.status()).toBe(200);
    await expect
      .poll(async () => {
        const stored = await readExtraSolutions(request, apiURL, taskId);

        return stored.map(({ id, title, description }) => ({
          id,
          title,
          description,
        }));
      })
      .toEqual([
        {
          id: entries[0].id,
          title: "first edit",
          description: "second edit",
        },
      ]);
  });

  test("does not duplicate a new solution which is saved again with another file", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const app = await routeSolveApp(page);
    const { taskId } = await createStoredTaskWithSolutions(request, apiURL, 0);
    const model = await openReferenceSolutions(page, baseURL!, taskId);
    const id = await addCreatedEntry(page, model, app, {
      title: "first title",
      content: unique("first file"),
    });
    await save(page, model, taskId);
    await expect(page.getByText(saveSuccess)).toBeVisible();
    await expect(model.submitButton).toBeDisabled();

    await model.getTitleInput(id).fill("second title");
    app.settings.content = unique("second file");
    await openEditor(page, model, id);
    await saveInEditor(page);
    await expect(model.submitButton).toBeEnabled();
    const sent = await captureSent(page, "PATCH", taskPath(taskId));
    const second = await save(page, model, taskId);

    expect(second.status()).toBe(200);
    // the saved solution is still a new one for the form (known quirk?)
    expect(sent[0].solutions().filter((s) => !s.isInitial)).toMatchObject([
      { id: null },
    ]);
    await expect
      .poll(async () => {
        const stored = await readExtraSolutions(request, apiURL, taskId);

        return stored.map(({ title, fileText }) => ({ title, fileText }));
      })
      .toEqual([{ title: "second title", fileText: app.settings.content }]);
  });

  test("keeps each title with its own file when the entries were dragged", async ({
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
    const sent = await captureSent(page, "PATCH", taskPath(taskId));
    await dragEntry(page, entries[1].id, entries[0].id);
    await expectIds(model, [entries[1].id, entries[0].id]);
    await expect(model.submitButton).toBeEnabled();

    await save(page, model, taskId);

    await expect(page.getByText(saveSuccess)).toBeVisible();
    const sentIds = sent[0]
      .solutions()
      .filter((solution) => !solution.isInitial)
      .map((solution) => solution.id);
    expect(sentIds).toEqual(
      [entries[0].id, entries[1].id].sort((a, b) => a - b),
    );
    const stored = await readExtraSolutions(request, apiURL, taskId);
    expect(
      stored.map(({ id, title, fileText }) => ({ id, title, fileText })),
    ).toEqual(
      entries
        .map(({ id, title, content }) => ({ id, title, fileText: content }))
        .sort((a, b) => a.title.localeCompare(b.title)),
    );
    await expect(entryOf(page, entries[0].id)).toBeVisible();
  });

  test("leaves the fields of the task itself as they were", async ({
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
    const fileBefore = await request.get(
      `${apiURL}${taskPath(taskId)}/download`,
      {
        headers: adminHeaders(),
      },
    );
    const fileHashBefore = hash(await fileBefore.body());
    await model.getTitleInput(kept[0].id).fill("another title");

    await save(page, model, taskId);

    await expect(page.getByText(saveSuccess)).toBeVisible();
    const after = await readStoredTask(request, apiURL, taskId);
    expect({
      title: after.title,
      description: after.description,
      type: after.type,
      isPublic: after.isPublic,
    }).toEqual({
      title: before.title,
      description: before.description,
      type: before.type,
      isPublic: before.isPublic,
    });
    const fileAfter = await request.get(
      `${apiURL}${taskPath(taskId)}/download`,
      {
        headers: adminHeaders(),
      },
    );
    expect(hash(await fileAfter.body())).toBe(fileHashBefore);
  });
});
