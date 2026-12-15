import { readFile } from "fs/promises";
import path from "path";
import { Page } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import checkXPositionWithAssertion from "../sessions/tasks/scratch/check-x-position-with-assertion";
import { FakeEditor } from "./task-fake-editor";
import {
  TaskFormWithEditor,
  createTaskWithFakeEditor,
} from "./task-form-with-editor";
import { FakeViewApp } from "./task-view-fake-app";
import { TaskFormReferenceSolutionsPageModel } from "./task-form-reference-solutions-page-model";
import { createReferenceSolutionForTask } from "./task-management";
import { TaskViewPageModel } from "./task-view-solutions-page-model";

const taskContent = "content of the task";
const withSolutionsUrl = /\/api\/v0\/tasks\/\d+\/with-reference-solutions/;

/** Adds reference solutions through the reference solutions page, with the real editor. */
const addReferenceSolutions = async (
  page: Page,
  baseURL: string,
  taskId: number,
  titles: string[],
): Promise<void> => {
  // Two solutions of one task must differ. The second file is the correct
  // solution with the sprite moved (project.json, x: 30).
  const files = [
    checkXPositionWithAssertion.solutions.correct[0],
    (): Promise<Buffer> =>
      readFile(path.join(import.meta.dirname, "task-view-second-solution.sb3")),
  ];
  await page.goto(`${baseURL}/task/${taskId}/reference-solutions`);

  for (const [index, title] of titles.entries()) {
    const form = await TaskFormReferenceSolutionsPageModel.create(page);
    await createReferenceSolutionForTask(form, page, {
      title,
      description: `${title} description`,
      template: {
        ...checkXPositionWithAssertion,
        solutions: {
          ...checkXPositionWithAssertion.solutions,
          correct: [files[index]],
        },
      },
    });
  }
};

/** Creates a task with the real Scratch editor, from the template of the repo. */
const createTaskWithRealEditor = async (
  page: Page,
  baseURL: string,
): Promise<number> => {
  await page.goto(`${baseURL}/task/create`);
  const form = await TaskFormWithEditor.create(page);
  await form.inputs.title.fill("viewed task");
  await form.inputs.description.fill("viewed description");
  await form.setTaskType(checkXPositionWithAssertion.type);
  await form.openEditTaskModal();

  const fileChooserPromise = page.waitForEvent("filechooser");
  await form.importTask();
  const fileChooser = await fileChooserPromise;
  await fileChooser.setFiles({
    name: "task template",
    mimeType: checkXPositionWithAssertion.mimeType.template,
    buffer: await checkXPositionWithAssertion.template(),
  });
  await form.saveTask();

  const responsePromise = page.waitForResponse(
    (r) =>
      r.request().method() === "POST" &&
      /\/api\/v0\/tasks\/?$/.test(new URL(r.url()).pathname),
  );
  await form.submitButton.click();
  const created = (await (await responsePromise).json()) as { id: number };
  await page.waitForURL(`**/task/${created.id}/detail`);
  return created.id;
};

test.describe("/task/[taskId]/view without reference solutions", () => {
  test("shows no selector for a task with only its initial solution", async ({
    context,
    page,
    baseURL,
  }) => {
    await useAdminUser(context);
    const editor = await FakeEditor.route(page);
    const taskId = await createTaskWithFakeEditor(page, baseURL!, editor, {
      title: "viewed task",
      description: "viewed description",
      content: taskContent,
    });
    const app = await FakeViewApp.route(page);
    const view = TaskViewPageModel.attach(page);
    const solutions = page.waitForResponse((r) =>
      withSolutionsUrl.test(r.url()),
    );

    await page.goto(`${baseURL}/task/${taskId}/view`);

    expect((await solutions).status()).toBe(200);
    await expect
      .poll(() => app.last)
      .toEqual({ method: "loadTask", content: taskContent });
    await expect(view.solutionSelect).toHaveCount(0);
  });
});

test.describe("/task/[taskId]/view reference solutions", () => {
  let taskId: number;
  let view: TaskViewPageModel;

  test.beforeEach(async ({ context, page, baseURL }) => {
    await useAdminUser(context);
    taskId = await createTaskWithRealEditor(page, baseURL!);
    view = TaskViewPageModel.attach(page);
  });

  test("loads the chosen solution and the task again", async ({
    page,
    baseURL,
  }) => {
    await addReferenceSolutions(page, baseURL!, taskId, ["first", "second"]);
    const app = await FakeViewApp.route(page);
    await page.goto(`${baseURL}/task/${taskId}/view`);

    // the solutions come in no defined order, so only "Task" has a fixed place
    await expect(view.solutionOptions).toHaveCount(3);
    await expect(view.solutionOptions.first()).toHaveText("Task");
    for (const title of ["first", "second"]) {
      await expect(view.solutionOptions.filter({ hasText: title })).toHaveCount(
        1,
      );
    }
    await expect.poll(() => app.last?.method).toBe("loadTask");
    const task = app.last!.content;

    await view.solutionSelect.selectOption({ label: "first" });
    await expect.poll(() => app.last?.method).toBe("loadSubmission");
    const first = app.last!.content;
    expect(first).not.toBe(task);

    await view.solutionSelect.selectOption({ label: "second" });
    await expect.poll(() => app.last?.content).not.toBe(first);
    expect(app.last!.method).toBe("loadSubmission");
    expect(app.last!.content).not.toBe(task);

    await view.solutionSelect.selectOption({ label: "first" });
    await expect
      .poll(() => app.last)
      .toEqual({ method: "loadSubmission", content: first });

    await view.solutionSelect.selectOption({ label: "Task" });
    await expect
      .poll(() => app.last)
      .toEqual({ method: "loadTask", content: task });
  });

  for (const status of [403, 500]) {
    test(`still shows the task when the solutions answer ${status}`, async ({
      page,
      baseURL,
    }) => {
      // the task has a solution, so only the failed request hides the selector
      await addReferenceSolutions(page, baseURL!, taskId, ["hidden"]);
      const app = await FakeViewApp.route(page);
      await page.route(withSolutionsUrl, (route) =>
        route.fulfill({ status, json: { message: "boom" } }),
      );
      const refused = page.waitForResponse((r) =>
        withSolutionsUrl.test(r.url()),
      );

      await page.goto(`${baseURL}/task/${taskId}/view`);

      expect((await refused).status()).toBe(status);
      await expect.poll(() => app.last?.method).toBe("loadTask");
      await expect(view.appFrame).toBeVisible();
      await expect(view.solutionSelect).toHaveCount(0);
    });
  }

  test("reports a solution that the app cannot load", async ({
    page,
    baseURL,
  }) => {
    await addReferenceSolutions(page, baseURL!, taskId, ["broken"]);
    const app = await FakeViewApp.route(page, {
      submissionError: "not loadable",
    });
    await page.goto(`${baseURL}/task/${taskId}/view`);
    await expect.poll(() => app.last?.method).toBe("loadTask");

    await view.solutionSelect.selectOption({ label: "broken" });

    await expect(
      view.toast("Cannot load submission: not loadable"),
    ).toBeVisible();
  });

  // Fails on purpose, decision open: neither the backend query nor the view
  // sorts the solutions, so their order is up to the database. Assumes they
  // should be listed in the order they were created.
  test("lists the solutions in the order they were created", async ({
    page,
    baseURL,
  }) => {
    await addReferenceSolutions(page, baseURL!, taskId, ["first", "second"]);
    await FakeViewApp.route(page);
    // answer newest first, as the database is free to do
    await page.route(withSolutionsUrl, async (route) => {
      const response = await route.fetch();
      const json = (await response.json()) as {
        referenceSolutions: { id: number }[];
      };
      json.referenceSolutions.sort((a, b) => b.id - a.id);
      return route.fulfill({ response, json });
    });

    await page.goto(`${baseURL}/task/${taskId}/view`);

    await expect(view.solutionOptions).toHaveText(["Task", "first", "second"]);
  });
});
