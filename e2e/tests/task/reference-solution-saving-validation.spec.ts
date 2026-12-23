import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  addCreatedEntry,
  addEntry,
  captureSent,
  createStoredTaskWithSolutions,
  descriptionRequired,
  entryOf,
  errorTexts,
  filesRequired,
  openReferenceSolutions,
  removeButton,
  routeSolveApp,
  save,
  saveSuccess,
  taskPath,
  titleRequired,
  unique,
} from "./reference-solution-saving-helpers";

test.describe("checking the reference solutions when they are saved", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("refuses a new solution without a file with a message and sends nothing", async ({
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

    await model.submitButton.click();

    await expect(page.getByText(filesRequired)).toBeVisible();
    expect(sent).toHaveLength(0);
    await expect(page.getByText(saveSuccess)).toHaveCount(0);
    await expect(model.submitButton).toBeEnabled();
  });

  test("removes the message about the missing file with the entry and then saves the valid entry", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const app = await routeSolveApp(page);
    const { taskId } = await createStoredTaskWithSolutions(request, apiURL, 0);
    const model = await openReferenceSolutions(page, baseURL!, taskId);
    const content = unique("valid file");
    await addCreatedEntry(page, model, app, {
      title: "a valid title",
      content,
    });
    const without = await addEntry(model);
    await model.fillReferenceSolution(without, {
      title: "without a file",
      description: "without a file",
    });
    const sent = await captureSent(page, "PATCH", taskPath(taskId));
    await model.submitButton.click();
    await expect(page.getByText(filesRequired)).toBeVisible();
    expect(sent).toHaveLength(0);

    await removeButton(page, without).click();

    await expect(page.getByText(filesRequired)).toHaveCount(0);
    const response = await save(page, model, taskId);
    expect(response.status()).toBe(200);
    await expect(page.getByText(saveSuccess)).toBeVisible();
  });

  test("refuses an empty title and an empty description at the entry and sends nothing", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const app = await routeSolveApp(page);
    const { taskId } = await createStoredTaskWithSolutions(request, apiURL, 0);
    const model = await openReferenceSolutions(page, baseURL!, taskId);
    const sent = await captureSent(page, "PATCH", taskPath(taskId));
    const id = await addCreatedEntry(page, model, app, {
      title: "a title",
      content: unique("file"),
    });
    await model.getTitleInput(id).fill("");

    await model.submitButton.click();

    await expect(entryOf(page, id).getByText(titleRequired)).toBeVisible();
    expect(sent).toHaveLength(0);

    await model.getTitleInput(id).fill("a title");
    await model.getDescriptionTextarea(id).fill("");
    await expect(page.getByText(titleRequired)).toHaveCount(0);

    await model.submitButton.click();

    await expect(
      entryOf(page, id).getByText(descriptionRequired),
    ).toBeVisible();
    expect(sent).toHaveLength(0);
    await expect(page.getByText(saveSuccess)).toHaveCount(0);
  });

  test("refuses a title of 201 characters and a description of 2001 characters with the limit named", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const app = await routeSolveApp(page);
    const { taskId } = await createStoredTaskWithSolutions(request, apiURL, 0);
    const model = await openReferenceSolutions(page, baseURL!, taskId);
    const sent = await captureSent(page, "PATCH", taskPath(taskId));
    const id = await addCreatedEntry(page, model, app, {
      title: "a title",
      content: unique("file"),
    });
    await model.getTitleInput(id).fill("t".repeat(201));

    await model.submitButton.click();

    await expect(
      entryOf(page, id).getByText(/Title must be at most 200 characters/),
    ).toBeVisible();
    expect(sent).toHaveLength(0);

    await model.getTitleInput(id).fill("a title");
    await model.getDescriptionTextarea(id).fill("d".repeat(2001));
    await model.submitButton.click();

    await expect(
      entryOf(page, id).getByText(
        /Description must be at most 2000 characters/,
      ),
    ).toBeVisible();
    expect(sent).toHaveLength(0);
  });

  test("clears the message of a field while it is typed into once Save was clicked", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const app = await routeSolveApp(page);
    const { taskId } = await createStoredTaskWithSolutions(request, apiURL, 0);
    const model = await openReferenceSolutions(page, baseURL!, taskId);
    const id = await addCreatedEntry(page, model, app, {
      title: "a title",
      content: unique("file"),
    });
    await model.getTitleInput(id).fill("");
    await model.submitButton.click();
    await expect(page.getByText(titleRequired)).toBeVisible();

    await model.getTitleInput(id).fill("x");

    await expect(page.getByText(titleRequired)).toHaveCount(0);
    const response = await save(page, model, taskId);
    expect(response.status()).toBe(200);
  });

  // The schema also checks the name of every test, but the page shows no
  // message for it: Save does nothing, without a word (known quirk?).
  for (const [label, name] of [
    ["an empty name", ""],
    ["a name of 201 characters", "n".repeat(201)],
  ] as const) {
    test(`blocks Save without any message for a test with ${label} (known quirk?)`, async ({
      page,
      baseURL,
      request,
      apiURL,
    }) => {
      const app = await routeSolveApp(page);
      const { taskId } = await createStoredTaskWithSolutions(
        request,
        apiURL,
        0,
      );
      const model = await openReferenceSolutions(page, baseURL!, taskId);
      const sent = await captureSent(page, "PATCH", taskPath(taskId));
      const id = await addCreatedEntry(page, model, app, {
        title: "a title",
        content: unique("file"),
        failedTests: [{ identifier: "id", name, contextName: "context" }],
      });

      await model.submitButton.click();

      // the click was handled once a cleared title is checked at once
      await model.getTitleInput(id).fill("");
      await expect(page.getByText(titleRequired)).toBeVisible();
      expect(sent).toHaveLength(0);
      await expect(errorTexts(page)).toHaveCount(1);
      await expect(page.getByText(saveSuccess)).toHaveCount(0);
      await expect(
        page.getByText("An error occurred while saving the task"),
      ).toHaveCount(0);
    });
  }
});
