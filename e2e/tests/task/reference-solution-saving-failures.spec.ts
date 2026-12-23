import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { closeStudents, joinAsStudent } from "./solve-submit-helpers";
import {
  addCreatedEntry,
  adminPage,
  countRequests,
  createLessonWithTasks,
  duplicateText,
  entryOf,
  expectIds,
  failRequests,
  isResponse,
  openFormWithRemoval,
  openStoredSolutions,
  question,
  readExtraSolutions,
  routeSolveApp,
  save,
  saveErrorText,
  saveSuccess,
  taskPath,
  tasksLink,
  unique,
} from "./reference-solution-saving-helpers";

const inUseText =
  "Cannot perform this action because the task is currently in use by one or more lessons or classes with students.";

test.describe("saving the reference solutions fails", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test.afterEach(async () => {
    await closeStudents();
  });

  test("names the duplicate when two new solutions have the same file and keeps the form as it is", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const app = await routeSolveApp(page);
    const { model, taskId } = await openStoredSolutions(
      page,
      baseURL!,
      request,
      apiURL,
      0,
    );
    const content = unique("the same file");
    const first = await addCreatedEntry(page, model, app, {
      title: "first twin",
      content,
    });
    const second = await addCreatedEntry(page, model, app, {
      title: "second twin",
      content,
    });

    const response = await save(page, model, taskId);

    expect(response.status()).toBe(400);
    await expect(page.getByText(duplicateText)).toBeVisible();
    await expect(page.getByText(saveSuccess)).toHaveCount(0);
    await expect(page.getByText(saveErrorText)).toHaveCount(0);
    await expectIds(model, [first, second]);
    await expect(model.getTitleInput(first)).toHaveValue("first twin");
    await expect(model.submitButton).toBeEnabled();
    expect(await readExtraSolutions(request, apiURL, taskId)).toEqual([]);
  });

  test("names the duplicate when a new solution has the file of a stored one", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const app = await routeSolveApp(page);
    const { model, entries, taskId } = await openStoredSolutions(
      page,
      baseURL!,
      request,
      apiURL,
      1,
    );
    await addCreatedEntry(page, model, app, {
      title: "a copy",
      content: entries[0].content,
    });

    const response = await save(page, model, taskId);

    expect(response.status()).toBe(400);
    await expect(page.getByText(duplicateText)).toBeVisible();
    await expect(page.getByText(saveSuccess)).toHaveCount(0);
    await expect(page.getByText(saveErrorText)).toHaveCount(0);
    await expect(model.submitButton).toBeEnabled();
    const stored = await readExtraSolutions(request, apiURL, taskId);
    expect(stored.map((solution) => solution.id)).toEqual([entries[0].id]);
  });

  test("shows the error text and keeps the edits when the server fails, and saves with the next click", async ({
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
    await model.getTitleInput(kept[0].id).fill("kept after a failure");
    await failRequests(page, "PATCH", taskPath(taskId), { status: 500 }, 1);

    await model.submitButton.click();

    await expect(page.getByText(saveErrorText)).toBeVisible();
    await expect(page.getByText(saveSuccess)).toHaveCount(0);
    await expect(model.getTitleInput(kept[0].id)).toHaveValue(
      "kept after a failure",
    );
    await expect(model.submitButton).toBeEnabled();
    expect((await readExtraSolutions(request, apiURL, taskId)).length).toBe(2);

    const retry = await save(page, model, taskId);

    expect(retry.status()).toBe(200);
    await expect(page.getByText(saveSuccess)).toBeVisible();
    await expect(model.submitButton).toBeDisabled();
    const stored = await readExtraSolutions(request, apiURL, taskId);
    expect(stored).toHaveLength(1);
    expect(stored[0].title).toBe("kept after a failure");
  });

  test("shows the same error text when the connection drops", async ({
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
    await model.getTitleInput(kept[0].id).fill("kept after a drop");
    await failRequests(page, "PATCH", taskPath(taskId), "abort");

    await model.submitButton.click();

    await expect(page.getByText(saveErrorText)).toBeVisible();
    await expect(page.getByText(saveSuccess)).toHaveCount(0);
    await expect(model.getTitleInput(kept[0].id)).toHaveValue(
      "kept after a drop",
    );
    await expect(model.submitButton).toBeEnabled();
  });

  test("shows the general error text, not the reason, when the task came into use during the edit", async ({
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
    const { context, page: adminTab } = await adminPage(browser);

    try {
      const lesson = await createLessonWithTasks(adminTab, baseURL!, [taskId]);
      await joinAsStudent(browser, lesson, { waitForApp: false });
    } finally {
      await context.close();
    }
    await model.getTitleInput(kept[0].id).fill("too late");

    const response = await save(page, model, taskId);

    expect(response.status()).toBe(409);
    await expect(page.getByText(saveErrorText)).toBeVisible();
    await expect(page.getByText(inUseText)).toHaveCount(0);
    await expect(page.getByText(saveSuccess)).toHaveCount(0);
    await expect(model.getTitleInput(kept[0].id)).toHaveValue("too late");
    await expect(model.submitButton).toBeEnabled();
  });

  test("signs the user out when the login is refused", async ({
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
    await model.getTitleInput(kept[0].id).fill("refused");
    // the sign-out page would send the browser on to the identity provider
    await page.route("**/logout*", (route) =>
      route.fulfill({ contentType: "text/html", body: "<html></html>" }),
    );
    await failRequests(page, "PATCH", taskPath(taskId), { status: 401 });

    await model.submitButton.click();

    await page.waitForURL((url) => url.pathname === "/logout");
    await expect(page.getByText(saveErrorText)).toHaveCount(0);
    await expect(page.getByText(saveSuccess)).toHaveCount(0);
    expect(page.url()).toBe(`${baseURL}/logout`);
  });

  test("shows one error text when two saves fail in a row", async ({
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
    await model.getTitleInput(kept[0].id).fill("failing twice");
    const patches = countRequests(page, "PATCH", taskPath(taskId));
    await failRequests(page, "PATCH", taskPath(taskId), { status: 500 });
    await model.submitButton.click();
    await expect(page.getByText(saveErrorText)).toBeVisible();

    const second = page.waitForResponse(isResponse("PATCH", taskPath(taskId)));
    await model.submitButton.click();
    await second;

    await expect.poll(() => patches.count).toBe(2);
    await expect(page.getByText(saveErrorText)).toBeVisible();
    await expect(page.getByText(saveErrorText)).toHaveCount(1);
  });

  test("still asks before leaving after a failed save", async ({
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
    await failRequests(page, "PATCH", taskPath(taskId), { status: 500 });
    await model.submitButton.click();
    await expect(page.getByText(saveErrorText)).toBeVisible();

    await tasksLink(page).click();

    await expect(question(page)).toBeVisible();
    await expect(page).toHaveURL(
      `${baseURL}/task/${taskId}/reference-solutions`,
    );
    await expect(entryOf(page, kept[0].id)).toBeVisible();
  });
});
