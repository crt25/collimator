import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  captureSent,
  createStoredTaskWithSolutions,
  dragEntry,
  expectIds,
  openEditorAfterDrag,
  openReferenceSolutions,
  readStoredOrder,
  routeSolveApp,
  taskPath,
} from "./reference-solution-editing-helpers";
import { hash, saveSuccess } from "./task-form-submit-helpers";

test.describe("reordering the reference solutions by dragging", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("moves the dragged entry and makes the form dirty", async ({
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

    await dragEntry(page, entries[2].id, entries[0].id);

    await expectIds(model, [entries[2].id, entries[0].id, entries[1].id]);
    await expect(model.submitButton).toBeEnabled();
  });

  test("keeps title, description and file with the entry which was moved", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const app = await routeSolveApp(page);
    const { taskId, entries } = await createStoredTaskWithSolutions(
      request,
      apiURL,
      3,
    );
    const model = await openReferenceSolutions(page, baseURL!, taskId, entries);
    await dragEntry(page, entries[2].id, entries[0].id);
    await expectIds(model, [entries[2].id, entries[0].id, entries[1].id]);

    await openEditorAfterDrag(page, model, entries[2].id);

    await expect(model.getTitleInput(entries[2].id)).toHaveValue(
      entries[2].title,
    );
    await expect(model.getDescriptionTextarea(entries[2].id)).toHaveValue(
      entries[2].description,
    );
    expect(app.entries("loadSubmission")).toHaveLength(1);
    expect(app.entries("loadSubmission")[0].submissionHash).toBe(
      hash(entries[2].content),
    );
  });

  // Save sorts the entries by id before it sends them, so the order chosen by
  // the drag is not what is stored; the list after a reload shows the entries
  // in the order the backend returns them. Whether the drag should be kept is undecided (known quirk?).
  test("sends the entries sorted by id, not in the order of the drag (known quirk?)", async ({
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
    const sent = await captureSent(page, "PATCH", taskPath(taskId));
    await dragEntry(page, entries[2].id, entries[0].id);
    await expectIds(model, [entries[2].id, entries[0].id, entries[1].id]);

    await model.submitButton.click();

    await expect.poll(() => sent.length).toBe(1);
    const ids = sent[0]
      .solutions()
      .filter((solution) => !solution.isInitial)
      .map((solution) => solution.id as number);
    expect(ids).toEqual(entries.map((entry) => entry.id).sort((a, b) => a - b));
    await expect(page.getByText(saveSuccess)).toBeVisible();

    await page.reload();
    const reloaded = await openReferenceSolutions(page, baseURL!, taskId);
    const stored = await readStoredOrder(request, apiURL, taskId);
    // the backend hands the entries out in a different order from request to
    // request, so only the set of ids is compared
    await expect
      .poll(async () =>
        [...(await reloaded.getAllSolutionsIds())].sort((a, b) => a - b),
      )
      .toEqual([...stored].sort((a, b) => a - b));
    expect([...stored].sort((a, b) => a - b)).toEqual(
      [...ids].sort((a, b) => a - b),
    );
  });

  test("does not start a drag when the inputs of an entry are used", async ({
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
    const ids = entries.map((entry) => entry.id);

    await model.getTitleInput(ids[0]).click();
    await model.getTitleInput(ids[0]).pressSequentially(" typed");
    await model.getTitleInput(ids[0]).dblclick();
    await model.getDescriptionTextarea(ids[1]).click();
    await model.getDescriptionTextarea(ids[1]).pressSequentially(" typed");

    await expect(model.getTitleInput(ids[0])).toHaveValue(
      `${entries[0].title} typed`,
    );
    await expect(model.getDescriptionTextarea(ids[1])).toHaveValue(
      `${entries[1].description} typed`,
    );
    await expectIds(model, ids);
  });
});
