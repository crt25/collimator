import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { chooseFrench } from "./solve-load-helpers";
import {
  addEntry,
  captureSent,
  createStoredTaskWithSolutions,
  descriptionRequired,
  entryOf,
  expectIds,
  expectKnownDefect,
  filesRequired,
  openDirtyForm,
  openReferenceSolutions,
  removeButton,
  taskPath,
  titleRequired,
} from "./reference-solution-editing-helpers";

const titleTooLong = "Title must be at most 200 characters";
const descriptionTooLong = "Description must be at most 2000 characters";

test.describe("the validation of the reference solutions of a task", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("shows the required message at the entry with an empty title and sends nothing", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { model, entries, taskId } = await openDirtyForm(
      page,
      baseURL!,
      request,
      apiURL,
      2,
    );
    const sent = await captureSent(page, "PATCH", taskPath(taskId));
    await model.getTitleInput(entries[1].id).fill("");

    await model.submitButton.click();

    await expect(
      entryOf(page, entries[1].id).getByText(titleRequired),
    ).toBeVisible();
    await expect(
      entryOf(page, entries[0].id).getByText(titleRequired),
    ).toHaveCount(0);
    await expect(page.getByText(titleRequired)).toHaveCount(1);
    await expect(page.getByText(descriptionRequired)).toHaveCount(0);
    expect(sent).toHaveLength(0);
  });

  test("shows the required message at the entry with an empty description and sends nothing", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { model, entries, taskId } = await openDirtyForm(
      page,
      baseURL!,
      request,
      apiURL,
      2,
    );
    const sent = await captureSent(page, "PATCH", taskPath(taskId));
    await model.getDescriptionTextarea(entries[0].id).fill("");

    await model.submitButton.click();

    await expect(
      entryOf(page, entries[0].id).getByText(descriptionRequired),
    ).toBeVisible();
    await expect(page.getByText(descriptionRequired)).toHaveCount(1);
    await expect(page.getByText(titleRequired)).toHaveCount(0);
    expect(sent).toHaveLength(0);
  });

  test("rejects a title of 201 characters and accepts one of 200", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { model, entries, taskId } = await openDirtyForm(
      page,
      baseURL!,
      request,
      apiURL,
      1,
    );
    const sent = await captureSent(page, "PATCH", taskPath(taskId));
    await model.getTitleInput(entries[0].id).fill("t".repeat(201));

    await model.submitButton.click();

    await expect(page.getByText(titleTooLong)).toBeVisible();
    expect(sent).toHaveLength(0);

    await model.getTitleInput(entries[0].id).fill("t".repeat(200));
    await expect(page.getByText(titleTooLong)).toHaveCount(0);
    await model.submitButton.click();

    await expect.poll(() => sent.length).toBe(1);
    const stored = sent[0]
      .solutions()
      .filter((solution) => !solution.isInitial) as unknown as {
      title: string;
    }[];
    expect(stored).toHaveLength(1);
    expect(stored[0].title).toBe("t".repeat(200));
  });

  test("rejects a description of 2001 characters and accepts one of 2000", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { model, entries, taskId } = await openDirtyForm(
      page,
      baseURL!,
      request,
      apiURL,
      1,
    );
    const sent = await captureSent(page, "PATCH", taskPath(taskId));
    await model.getDescriptionTextarea(entries[0].id).fill("d".repeat(2001));

    await model.submitButton.click();

    await expect(page.getByText(descriptionTooLong)).toBeVisible();
    expect(sent).toHaveLength(0);

    await model.getDescriptionTextarea(entries[0].id).fill("d".repeat(2000));
    await expect(page.getByText(descriptionTooLong)).toHaveCount(0);
    await model.submitButton.click();

    await expect.poll(() => sent.length).toBe(1);
    const stored = sent[0]
      .solutions()
      .filter((solution) => !solution.isInitial) as unknown as {
      description: string;
    }[];
    expect(stored).toHaveLength(1);
    expect(stored[0].description).toBe("d".repeat(2000));
  });

  // The check only rejects the empty string: blank text is accepted, as in the
  // task form. Whether blank titles are wanted is undecided (known quirk?).
  test("accepts a title and a description of only spaces (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { model, entries, taskId } = await openDirtyForm(
      page,
      baseURL!,
      request,
      apiURL,
      1,
    );
    const sent = await captureSent(page, "PATCH", taskPath(taskId));
    await model.fillReferenceSolution(entries[0].id, {
      title: "   ",
      description: "   ",
    });

    await model.submitButton.click();

    await expect.poll(() => sent.length).toBe(1);
    await expect(page.getByText(titleRequired)).toHaveCount(0);
    await expect(page.getByText(descriptionRequired)).toHaveCount(0);
  });

  test("checks an entry again while it is typed into after the first Save", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { model, entries, taskId } = await openDirtyForm(
      page,
      baseURL!,
      request,
      apiURL,
      2,
    );
    const sent = await captureSent(page, "PATCH", taskPath(taskId));
    await model.getTitleInput(entries[0].id).fill("");
    await model.submitButton.click();
    await expect(page.getByText(titleRequired)).toHaveCount(1);

    await model.getTitleInput(entries[0].id).fill("a new title");

    await expect(page.getByText(titleRequired)).toHaveCount(0);

    await model.getTitleInput(entries[0].id).fill("");

    await expect(page.getByText(titleRequired)).toHaveCount(1);
    expect(sent).toHaveLength(0);
  });

  test("blocks Save of an entry without a file with the message below the list and sends nothing", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { taskId } = await createStoredTaskWithSolutions(request, apiURL, 0);
    const model = await openReferenceSolutions(page, baseURL!, taskId);
    const sent = await captureSent(page, "PATCH", taskPath(taskId));
    const id = await addEntry(model);
    await model.fillReferenceSolution(id, {
      title: "a title",
      description: "a description",
    });
    await expect(page.getByText(filesRequired)).toHaveCount(0);

    await model.submitButton.click();

    await expect(page.getByText(filesRequired)).toBeVisible();
    await expect(page.getByText(titleRequired)).toHaveCount(0);
    expect(sent).toHaveLength(0);
  });

  test("clears the missing-file message when the entry without a file is removed", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { taskId } = await createStoredTaskWithSolutions(request, apiURL, 0);
    const model = await openReferenceSolutions(page, baseURL!, taskId);
    const id = await addEntry(model);
    await model.fillReferenceSolution(id, {
      title: "a title",
      description: "a description",
    });
    await model.submitButton.click();
    await expect(page.getByText(filesRequired)).toBeVisible();

    await removeButton(page, id).click();

    await expectIds(model, []);
    await expect(page.getByText(filesRequired)).toHaveCount(0);
  });

  // The Add handler does not check again: the new empty entry shows no message
  // until it is typed into or Save is clicked again (known quirk?).
  test("shows no message at an entry added after the first Save until the next Save (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { taskId } = await createStoredTaskWithSolutions(request, apiURL, 0);
    const model = await openReferenceSolutions(page, baseURL!, taskId);
    const first = await addEntry(model);
    await model.fillReferenceSolution(first, {
      title: "a title",
      description: "a description",
    });
    await model.submitButton.click();
    await expect(page.getByText(filesRequired)).toBeVisible();

    const second = await addEntry(model);

    await expect(entryOf(page, second)).toBeVisible();
    await expect(page.getByText(titleRequired)).toHaveCount(0);
    await expect(page.getByText(descriptionRequired)).toHaveCount(0);

    await model.submitButton.click();

    await expect(entryOf(page, second).getByText(titleRequired)).toBeVisible();
    await expect(
      entryOf(page, second).getByText(descriptionRequired),
    ).toBeVisible();
  });

  test("shows the messages in the language of the header (known defect, as the task form)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { model, entries } = await openDirtyForm(
      page,
      baseURL!,
      request,
      apiURL,
      1,
    );
    await chooseFrench(page);
    await model.getTitleInput(entries[0].id).fill("");

    await model.submitButton.click();

    const error = entryOf(page, entries[0].id).locator(
      '[data-part="error-text"]',
    );
    await expect(error).toContainText("Titre");
    // known defect: the message is still in the language chosen before
    await expectKnownDefect(
      expect(error).toHaveText("Titre est un champ requis", {
        timeout: 1000,
      }),
    );
  });
});
