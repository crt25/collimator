import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  addEntry,
  countRequests,
  createStoredTaskWithSolutions,
  expectIds,
  expectKnownDefect,
  holdRequests,
  openFormWithRemoval,
  openReferenceSolutions,
  openStoredSolutions,
  question,
  readExtraSolutions,
  removeButton,
  saveSuccess,
  taskPath,
  tasksLink,
} from "./reference-solution-saving-helpers";

test.describe("the Save button of the reference solutions", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("is not there for a task without solutions, appears with an added entry and goes with its removal", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { taskId } = await createStoredTaskWithSolutions(request, apiURL, 0);
    const model = await openReferenceSolutions(page, baseURL!, taskId);
    await expect(model.addReferenceSolutionButton).toBeVisible();
    await expect(model.submitButton).toHaveCount(0);

    const id = await addEntry(model);

    await expect(model.submitButton).toHaveCount(1);
    await expect(model.submitButton).toBeEnabled();

    await removeButton(page, id).click();

    await expectIds(model, []);
    await expect(model.submitButton).toHaveCount(0);
  });

  test("is there but disabled for a task with solutions until something changes", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { model, entries } = await openStoredSolutions(
      page,
      baseURL!,
      request,
      apiURL,
      1,
    );
    await expect(model.submitButton).toBeVisible();
    await expect(model.submitButton).toBeDisabled();

    await model.getTitleInput(entries[0].id).fill("typed");

    // known defect: typing does not enable Save (bug of the editing of entries)
    await expectKnownDefect(
      expect(model.submitButton).toBeEnabled({ timeout: 1000 }),
    );
  });

  test("is disabled again, and leaving asks nothing, when an added entry is removed", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { model, entries } = await openStoredSolutions(
      page,
      baseURL!,
      request,
      apiURL,
      1,
    );
    const id = await addEntry(model);
    await expect(model.submitButton).toBeEnabled();

    await removeButton(page, id).click();

    await expectIds(model, [entries[0].id]);
    await expect(model.submitButton).toBeDisabled();

    await tasksLink(page).click();

    await expect(page).toHaveURL(`${baseURL}/task`);
    await expect(question(page)).toHaveCount(0);
  });

  // The Save control is not locked while the request runs, so a second click
  // sends a second request (known quirk?).
  test("sends a second save when Save is clicked again while the first one runs (known quirk?)", async ({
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
    const patches = countRequests(page, "PATCH", taskPath(taskId));
    const held = await holdRequests(page, "PATCH", taskPath(taskId));

    await model.submitButton.click();
    await expect.poll(() => patches.count).toBe(1);
    await expect(model.submitButton).toBeEnabled();
    await model.submitButton.click();

    await expect.poll(() => patches.count).toBe(2);
    held.release();
    await expect(page.getByText(saveSuccess).first()).toBeVisible();
    await expect(model.submitButton).toBeDisabled();
    await expect
      .poll(async () =>
        (await readExtraSolutions(request, apiURL, taskId)).map((s) => s.id),
      )
      .toEqual([kept[0].id]);
  });

  test("shows no progress while the save runs and reports the result when it ends", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { model, taskId } = await openFormWithRemoval(
      page,
      baseURL!,
      request,
      apiURL,
      1,
    );
    const patches = countRequests(page, "PATCH", taskPath(taskId));
    const held = await holdRequests(page, "PATCH", taskPath(taskId));
    const label = await model.submitButton.getAttribute("value");

    await model.submitButton.click();

    await expect.poll(() => patches.count).toBe(1);
    await expect(model.submitButton).toBeEnabled();
    await expect(model.submitButton).toHaveAttribute("value", label ?? "");
    await expect(page.getByText(saveSuccess)).toHaveCount(0);

    held.release();

    await expect(page.getByText(saveSuccess)).toBeVisible();
    await expect(model.submitButton).toBeDisabled();
  });
});
