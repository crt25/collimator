/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { Page } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { closeStudents } from "./solve-submit-helpers";
import {
  addCreatedEntry,
  duplicateText,
  openStoredSolutions,
  routeSolveApp,
  save,
} from "./reference-solution-saving-helpers";
import {
  downloadPath,
  failRequests,
  inLessonWithStudentsText,
  isRequest,
  openStoredTask,
  routeEditor,
  saveErrorText,
  saveSuccess,
  solutionsPath,
  taskPath,
  tasksPath,
} from "./task-form-submit-helpers";
import { createUsedLesson, lockedTitle } from "./task-detail-pages-helpers";
import { heading, routeViewStub, spinner, tab } from "./task-view-helpers";
import { countGets, gateGets } from "./task-update-helpers";

/** The reads which a successful save repeats, and the list. */
const watchReads = (page: Page, taskId: number) => ({
  solutions: countGets(page, solutionsPath(taskId)),
  file: countGets(page, downloadPath(taskId)),
  task: countGets(page, taskPath(taskId)),
  list: countGets(page, tasksPath),
});

test.describe("what a task save which does not succeed changes", () => {
  test.beforeEach(async ({ context, page }) => {
    await useAdminUser(context);
    await routeEditor(page);
    await routeViewStub(page);
  });

  test.afterEach(async () => {
    await closeStudents();
  });

  const expectNothingWritten = async (
    page: Page,
    taskId: number,
    title: string,
    changed: string,
    reads: ReturnType<typeof watchReads>,
    leave: () => Promise<void>,
  ) => {
    expect(reads.solutions.count).toBe(0);
    expect(reads.file.count).toBe(0);
    expect(reads.task.count).toBe(0);
    expect(reads.list.count).toBe(0);
    const task = await gateGets(page, taskPath(taskId));
    task.close();

    await tab(page, "View Task").click();
    await leave();

    // nothing was written for the view page: it has to wait for the record
    await expect.poll(() => task.gate.held).toBe(1);
    await expect(spinner(page)).toBeVisible();
    await expect(heading(page, changed)).toHaveCount(0);
    task.open();
    await expect(heading(page, title)).toBeVisible();
  };

  for (const [name, how] of [
    ["the server fails", { status: 500, body: { message: "failed" } }],
    ["the connection drops", "abort"],
  ] as const) {
    test(`asks for nothing again and writes nothing when ${name}`, async ({
      page,
      baseURL,
      request,
      apiURL,
    }) => {
      const { form, taskId, title } = await openStoredTask(
        page,
        baseURL!,
        request,
        apiURL,
      );
      const changed = `${title} changed`;
      const reads = watchReads(page, taskId);
      await failRequests(page, "PATCH", taskPath(taskId), how);
      await form.inputs.title.fill(changed);

      await form.submitButton.click();

      await expect(page.getByText(saveErrorText)).toBeVisible();
      await expect(page.getByText(saveSuccess)).toHaveCount(0);
      await expectNothingWritten(page, taskId, title, changed, reads, () =>
        form.confirm(),
      );
    });
  }

  test("asks for nothing again when the server refuses a duplicate reference solution", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const app = await routeSolveApp(page);
    const { model, taskId, entries } = await openStoredSolutions(
      page,
      baseURL!,
      request,
      apiURL,
      1,
    );
    const reads = watchReads(page, taskId);
    await addCreatedEntry(page, model, app, {
      title: "a copy",
      content: entries[0].content,
    });

    const response = await save(page, model, taskId);

    expect(response.status()).toBe(400);
    await expect(page.getByText(duplicateText)).toBeVisible();
    await expect(page.getByText(saveSuccess)).toHaveCount(0);
    expect(reads.solutions.count).toBe(0);
    expect(reads.file.count).toBe(0);
    expect(reads.task.count).toBe(0);
    expect(reads.list.count).toBe(0);
  });

  test("asks only for the record with the solutions again when the task has become used in the meantime", async ({
    page,
    baseURL,
    request,
    apiURL,
    browser,
  }) => {
    const { form, taskId, title } = await openStoredTask(
      page,
      baseURL!,
      request,
      apiURL,
    );
    await createUsedLesson(browser, baseURL!, request, apiURL, taskId);
    const reads = watchReads(page, taskId);
    await form.inputs.title.fill(`${title} changed`);
    const answered = page.waitForResponse(
      (response) =>
        isRequest("PATCH", taskPath(taskId))(response.request()) &&
        response.status() === 409,
    );

    await form.submitButton.click();

    await answered;
    await expect(page.getByText(inLessonWithStudentsText)).toBeVisible();
    await expect(page.getByText(saveSuccess)).toHaveCount(0);
    await expect(page.getByText(lockedTitle)).toBeVisible();
    expect(reads.solutions.count).toBe(1);
    expect(reads.file.count).toBe(0);
    expect(reads.task.count).toBe(0);
    expect(reads.list.count).toBe(0);
    const task = await gateGets(page, taskPath(taskId));
    task.close();

    await tab(page, "View Task").click();

    await expect.poll(() => task.gate.held).toBe(1);
    await expect(spinner(page)).toBeVisible();
    task.open();
    await expect(heading(page, title)).toBeVisible();
  });
});
