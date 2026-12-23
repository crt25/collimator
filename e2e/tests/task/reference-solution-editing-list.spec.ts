import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  addEntry,
  createButtonText,
  createStoredTaskWithSolutions,
  descriptionRequired,
  editButtonText,
  entryOf,
  expectIds,
  expectKnownDefect,
  filesRequired,
  openReferenceSolutions,
  removeButton,
  titleRequired,
} from "./reference-solution-editing-helpers";

test.describe("the list of reference solutions in the task form", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("shows an empty list with the Add button and no Save button for a task without extra solutions", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { taskId } = await createStoredTaskWithSolutions(request, apiURL, 0);

    const model = await openReferenceSolutions(page, baseURL!, taskId);

    await expect(model.addReferenceSolutionButton).toBeVisible();
    await expect(
      model.referenceSolutionsList.getByTestId(/^solution-/),
    ).toHaveCount(0);
    await expect(model.submitButton).toHaveCount(0);
  });

  test("lists the stored solutions with title and description in the order the backend returns them, without the initial one (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { taskId, entries } = await createStoredTaskWithSolutions(
      request,
      apiURL,
      3,
    );

    const model = await openReferenceSolutions(page, baseURL!, taskId, entries);

    await expectIds(
      model,
      entries.map((entry) => entry.id),
    );
    for (const entry of entries) {
      await expect(model.getTitleInput(entry.id)).toHaveValue(entry.title);
      await expect(model.getDescriptionTextarea(entry.id)).toHaveValue(
        entry.description,
      );
      await expect(
        page.getByTestId(`reference-solution-${entry.id}-title`),
      ).toHaveText("Title");
      await expect(
        entryOf(page, entry.id).getByText("Description", { exact: true }),
      ).toHaveCount(1);
      await expect(model.getEditSolutionButton(entry.id)).toHaveText(
        editButtonText,
      );
    }
    await expect(page.locator('input[value="initial"]')).toHaveCount(0);
    await expect(page.getByText("initial", { exact: true })).toHaveCount(0);
    await expect(model.submitButton).toBeDisabled();
  });

  test("appends an empty entry which asks for a file and makes the form dirty", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { taskId } = await createStoredTaskWithSolutions(request, apiURL, 0);
    const model = await openReferenceSolutions(page, baseURL!, taskId);

    const id = await addEntry(model);

    await expect(entryOf(page, id)).toBeVisible();
    await expect(model.getTitleInput(id)).toHaveValue("");
    await expect(model.getDescriptionTextarea(id)).toHaveValue("");
    await expect(model.getEditSolutionButton(id)).toHaveText(createButtonText);
    await expect(model.submitButton).toBeVisible();
    await expect(model.submitButton).toBeEnabled();
  });

  test("gives each added entry the next id and appends it below", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { taskId } = await createStoredTaskWithSolutions(request, apiURL, 0);
    const model = await openReferenceSolutions(page, baseURL!, taskId);

    await addEntry(model);
    await addEntry(model);
    await addEntry(model);

    await expectIds(model, [1, 2, 3]);
  });

  test("gives a new entry the highest id shown plus one", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { taskId, entries } = await createStoredTaskWithSolutions(
      request,
      apiURL,
      2,
    );
    const model = await openReferenceSolutions(page, baseURL!, taskId, entries);
    const highest = Math.max(...entries.map((entry) => entry.id));

    const id = await addEntry(model);

    expect(id).toBe(highest + 1);
    await expectIds(model, [...entries.map((entry) => entry.id), highest + 1]);
  });

  test("gives the id of a removed highest entry to the next new entry, without a file", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { taskId } = await createStoredTaskWithSolutions(request, apiURL, 2);
    const model = await openReferenceSolutions(page, baseURL!, taskId);
    const first = await addEntry(model);
    await removeButton(page, first).click();
    await expect(entryOf(page, first)).toHaveCount(0);

    const second = await addEntry(model);

    expect(second).toBe(first);
    await expect(model.getEditSolutionButton(second)).toHaveText(
      createButtonText,
    );
  });

  test("gives a new entry the id of a removed stored entry, without its file", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { taskId, entries } = await createStoredTaskWithSolutions(
      request,
      apiURL,
      2,
    );
    const model = await openReferenceSolutions(page, baseURL!, taskId, entries);
    // The entries are listed in the order of the backend, which is not the id
    // order, so the entry with the highest id is chosen, not the second shown.
    const [kept, removed] = [...entries].sort((a, b) => a.id - b.id);
    await removeButton(page, removed.id).click();
    await expectIds(model, [kept.id]);

    const id = await addEntry(model);

    expect(id).toBe(kept.id + 1);
    await expect(model.getTitleInput(id)).toHaveValue("");
    await expect(model.getEditSolutionButton(id)).toHaveText(createButtonText);
  });

  test("changes only the entry which is typed into and enables Save (known defect: Save stays disabled)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { taskId, entries } = await createStoredTaskWithSolutions(
      request,
      apiURL,
      2,
    );
    const model = await openReferenceSolutions(page, baseURL!, taskId, entries);
    await expect(model.submitButton).toBeDisabled();

    await model.fillReferenceSolution(entries[0].id, {
      title: "changed title",
      description: "changed description",
    });

    await expect(model.getTitleInput(entries[0].id)).toHaveValue(
      "changed title",
    );
    await expect(model.getDescriptionTextarea(entries[0].id)).toHaveValue(
      "changed description",
    );
    await expect(model.getTitleInput(entries[1].id)).toHaveValue(
      entries[1].title,
    );
    await expect(model.getDescriptionTextarea(entries[1].id)).toHaveValue(
      entries[1].description,
    );
    await expectKnownDefect(
      expect(model.submitButton).toBeEnabled({ timeout: 2000 }),
    );
  });

  test("enables Save for a changed title and disables it again when the stored title is typed back (known defect: Save stays disabled)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { taskId, entries } = await createStoredTaskWithSolutions(
      request,
      apiURL,
      1,
    );
    const model = await openReferenceSolutions(page, baseURL!, taskId, entries);

    await model.getTitleInput(entries[0].id).fill("another title");
    await expect(model.getTitleInput(entries[0].id)).toHaveValue(
      "another title",
    );
    await expectKnownDefect(
      expect(model.submitButton).toBeEnabled({ timeout: 2000 }),
    );

    await model.getTitleInput(entries[0].id).fill(entries[0].title);

    await expect(model.getTitleInput(entries[0].id)).toHaveValue(
      entries[0].title,
    );
    await expect(model.submitButton).toBeDisabled();
  });

  test("shows no message before the first Save, however the fields are changed", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { taskId } = await createStoredTaskWithSolutions(request, apiURL, 0);
    const model = await openReferenceSolutions(page, baseURL!, taskId);
    const id = await addEntry(model);

    await model.getTitleInput(id).fill("typed");
    await model.getTitleInput(id).fill("");
    await model.getDescriptionTextarea(id).fill("typed");
    await model.getDescriptionTextarea(id).fill("");

    await expect(model.getDescriptionTextarea(id)).toHaveValue("");
    await expect(page.getByText(titleRequired)).toHaveCount(0);
    await expect(page.getByText(descriptionRequired)).toHaveCount(0);
    await expect(page.getByText(filesRequired)).toHaveCount(0);
  });

  test("removes only the chosen entry, keeps the others and makes the form dirty", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { taskId, entries } = await createStoredTaskWithSolutions(
      request,
      apiURL,
      3,
    );
    const model = await openReferenceSolutions(page, baseURL!, taskId, entries);
    await expect(model.submitButton).toBeDisabled();

    await removeButton(page, entries[1].id).click();

    await expectIds(model, [entries[0].id, entries[2].id]);
    for (const entry of [entries[0], entries[2]]) {
      await expect(model.getTitleInput(entry.id)).toHaveValue(entry.title);
      await expect(model.getDescriptionTextarea(entry.id)).toHaveValue(
        entry.description,
      );
    }
    await expect(model.submitButton).toBeEnabled();
  });

  test("hides the Save button again when the only new entry of an empty form is removed", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { taskId } = await createStoredTaskWithSolutions(request, apiURL, 0);
    const model = await openReferenceSolutions(page, baseURL!, taskId);
    const id = await addEntry(model);
    await expect(model.submitButton).toBeVisible();

    await removeButton(page, id).click();

    await expectIds(model, []);
    await expect(model.submitButton).toHaveCount(0);
  });

  test("keeps the Save button, enabled, when the only stored entry is removed", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { taskId, entries } = await createStoredTaskWithSolutions(
      request,
      apiURL,
      1,
    );
    const model = await openReferenceSolutions(page, baseURL!, taskId, entries);

    await removeButton(page, entries[0].id).click();

    await expectIds(model, []);
    await expect(model.submitButton).toBeVisible();
    await expect(model.submitButton).toBeEnabled();
  });
});
