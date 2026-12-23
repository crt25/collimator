import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  createFormWithFile,
  findTasks,
  hash,
  isResponse,
  makeTests,
  readStored,
  referenceSolutionsSent,
  saveFromEditor,
  saveSuccess,
  tasksPath,
  textParts,
  unique,
  routeEditor,
} from "./task-form-submit-helpers";
import { openCreateForm } from "./task-form-fields-helpers";

test.describe("/task/create submitting", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("stores the typed title and description with the type and visibility of the form", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const title = unique("created task");
    const { form } = await createFormWithFile(page, baseURL!, title);
    const created = page.waitForResponse(isResponse("POST", tasksPath));
    const sent = page.waitForRequest(
      (r) => r.method() === "POST" && r.url().endsWith(tasksPath),
    );

    await form.submitButton.click();

    const response = await created;
    expect(response.status()).toBe(201);
    const task = await response.json();
    expect(task).toMatchObject({
      title,
      description: `${title} description`,
      type: "SCRATCH",
      isPublic: false,
    });
    expect(textParts(await sent)).toMatchObject({
      title,
      description: `${title} description`,
      type: "SCRATCH",
      isPublic: "false",
    });
    const found = await findTasks(request, apiURL, title);
    expect(found.map((stored) => stored.id)).toEqual([task.id]);
  });

  test("stores the task file and the initial solution the editor returned", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const title = unique("created task");
    const tests = makeTests("stored", 2, 1);
    const { form, editor } = await createFormWithFile(page, baseURL!, title, {
      settings: { failedTests: tests.failed, passedTests: tests.passed },
    });
    const created = page.waitForResponse(isResponse("POST", tasksPath));
    const sent = page.waitForRequest(
      (r) => r.method() === "POST" && r.url().endsWith(tasksPath),
    );

    await form.submitButton.click();

    const id = (await (await created).json()).id;
    const stored = await readStored(request, apiURL, id);
    expect(hash(stored.fileText)).toBe(hash(editor.settings.taskContent));
    expect(stored.solutions).toHaveLength(1);
    expect(stored.solutions[0].isInitial).toBe(true);
    expect(hash(stored.solutions[0].fileText)).toBe(
      hash(editor.settings.solutionContent),
    );
    expect(stored.solutions[0].tests).toHaveLength(3);
    expect(stored.solutions[0].tests).toEqual(
      expect.arrayContaining([
        { name: "stored failed 0", passed: false },
        { name: "stored failed 1", passed: false },
        { name: "stored passed 0", passed: true },
      ]),
    );
    // the failed tests come first, then the passed ones
    expect(
      referenceSolutionsSent(await sent)[0].tests.map(
        (sentTest) => sentTest.name,
      ),
    ).toEqual(["stored failed 0", "stored failed 1", "stored passed 0"]);
  });

  test("shows the success toast after a create", async ({ page, baseURL }) => {
    const { form } = await createFormWithFile(
      page,
      baseURL!,
      unique("created task"),
    );

    await form.submitButton.click();

    await expect(page.getByText(saveSuccess)).toBeVisible();
  });

  test("goes to the detail page of the new task without asking to leave", async ({
    page,
    baseURL,
  }) => {
    const { form } = await createFormWithFile(
      page,
      baseURL!,
      unique("created task"),
    );
    const created = page.waitForResponse(isResponse("POST", tasksPath));

    await form.submitButton.click();

    const id = (await (await created).json()).id;
    await expect(page).toHaveURL(`${baseURL}/task/${id}/detail`);
    await expect(form.confirmationModal).toHaveCount(0);
  });

  test("creates a public task when the admin confirmed the question", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { form } = await createFormWithFile(
      page,
      baseURL!,
      unique("public task"),
    );
    await form.isPublic.click();
    await form.confirm();
    const created = page.waitForResponse(isResponse("POST", tasksPath));
    const sent = page.waitForRequest(
      (r) => r.method() === "POST" && r.url().endsWith(tasksPath),
    );

    await form.submitButton.click();

    const response = await created;
    expect(response.status()).toBe(201);
    const task = await response.json();
    expect(task.isPublic).toBe(true);
    expect(textParts(await sent).isPublic).toBe("true");
    expect((await readStored(request, apiURL, task.id)).task.isPublic).toBe(
      true,
    );
  });

  test("creates a Jupyter task with the type of the form", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const title = unique("jupyter task");
    const editor = await routeEditor(page);
    const form = await openCreateForm(page, baseURL!);
    await form.inputs.title.fill(title);
    await form.inputs.description.fill("A description.");
    await form.setTaskType("JUPYTER");
    await saveFromEditor(form);
    const created = page.waitForResponse(isResponse("POST", tasksPath));
    const sent = page.waitForRequest(
      (r) => r.method() === "POST" && r.url().endsWith(tasksPath),
    );

    await form.submitButton.click();

    const response = await created;
    expect(response.status()).toBe(201);
    const task = await response.json();
    expect(task.type).toBe("JUPYTER");
    expect(textParts(await sent).type).toBe("JUPYTER");
    const stored = await readStored(request, apiURL, task.id);
    expect(stored.task.type).toBe("JUPYTER");
    expect(stored.fileText).toBe(editor.settings.taskContent);
  });
});
