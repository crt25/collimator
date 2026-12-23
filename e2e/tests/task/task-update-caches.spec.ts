import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  downloadPath,
  isRequest,
  openStoredTask,
  routeEditor,
  saveSuccess,
  solutionsPath,
  taskPath,
} from "./task-form-submit-helpers";
import {
  heading,
  routeViewStub,
  spinner,
  tab,
  taskLoads,
} from "./task-view-helpers";
import { countGets, gateGets } from "./task-update-helpers";

test.describe("what a saved task changes in the pages which show it", () => {
  test.beforeEach(async ({ context, page }) => {
    await useAdminUser(context);
    await routeViewStub(page);
  });

  test("asks again for the solutions and the file of the open page once each, and not for the task itself", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await routeEditor(page);
    const { form, taskId, title } = await openStoredTask(
      page,
      baseURL!,
      request,
      apiURL,
    );
    const solutions = countGets(page, solutionsPath(taskId));
    const file = countGets(page, downloadPath(taskId));
    const task = countGets(page, taskPath(taskId));
    await form.inputs.title.fill(`${title} changed`);

    await form.submitButton.click();

    await expect(page.getByText(saveSuccess)).toBeVisible();
    await expect.poll(() => solutions.count).toBe(1);
    await expect.poll(() => file.count).toBe(1);
    expect(task.count).toBe(0);
  });

  test("shows the new title on the view page at once, from what the save answered", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await routeEditor(page);
    const { form, taskId, title } = await openStoredTask(
      page,
      baseURL!,
      request,
      apiURL,
    );
    const changed = `${title} changed`;
    await form.inputs.title.fill(changed);
    await form.submitButton.click();
    await expect(page.getByText(saveSuccess)).toBeVisible();
    const task = await gateGets(page, taskPath(taskId));
    task.close();

    await tab(page, "View Task").click();

    await expect(heading(page, changed)).toBeVisible();
    await expect(spinner(page)).toHaveCount(0);
    await expect.poll(() => task.gate.held).toBe(1);
    task.open();
    await expect(heading(page, changed)).toBeVisible();
  });

  test("writes the cache from the answer of the server, not from the form", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await routeEditor(page);
    const { form, taskId, title } = await openStoredTask(
      page,
      baseURL!,
      request,
      apiURL,
    );
    const typed = `${title} typed`;
    const answered = `${title} answered`;
    await page.route(
      (url) => url.pathname === taskPath(taskId),
      async (route) => {
        if (route.request().method() !== "PATCH") {
          return route.fallback();
        }
        const response = await route.fetch();
        const body = await response.json();
        const headers = { ...response.headers() };
        delete headers["content-length"];

        return route.fulfill({
          status: response.status(),
          headers,
          body: JSON.stringify({ ...body, title: answered }),
        });
      },
    );
    await form.inputs.title.fill(typed);
    await form.submitButton.click();
    await expect(page.getByText(saveSuccess)).toBeVisible();
    const task = await gateGets(page, taskPath(taskId));
    task.close();

    await tab(page, "View Task").click();

    await expect(heading(page, answered)).toBeVisible();
    await expect(heading(page, typed)).toHaveCount(0);
    await expect.poll(() => task.gate.held).toBe(1);
    task.open();
    // the refetch brings the stored title
    await expect(heading(page, typed)).toBeVisible();
    await expect(heading(page, answered)).toHaveCount(0);
  });

  test("shows the saved task file on the view page at once, while the download is still asked for", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const editor = await routeEditor(page);
    const { form, taskId } = await openStoredTask(
      page,
      baseURL!,
      request,
      apiURL,
    );
    await form.openEditTaskModal();
    await form.saveTask();
    await expect(form.submitButton).toBeEnabled();
    const file = await gateGets(page, downloadPath(taskId));
    file.close();
    await form.submitButton.click();
    await expect(page.getByText(saveSuccess)).toBeVisible();
    await expect.poll(() => file.gate.held).toBe(1);

    await tab(page, "View Task").click();

    await expect
      .poll(async () => (await taskLoads(page)).map((load) => load.task))
      .toEqual([editor.settings.taskContent]);
    file.open();
  });

  test("shows the success and the clean form while the asked-for records are still on their way", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await routeEditor(page);
    const { form, taskId, title } = await openStoredTask(
      page,
      baseURL!,
      request,
      apiURL,
    );
    const changed = `${title} changed`;
    const solutions = await gateGets(page, solutionsPath(taskId));
    solutions.close();
    await form.inputs.title.fill(changed);
    const saved = page.waitForResponse(
      (response) =>
        isRequest("PATCH", taskPath(taskId))(response.request()) &&
        response.status() === 200,
    );

    await form.submitButton.click();

    await saved;
    await expect(page.getByText(saveSuccess)).toBeVisible();
    await expect(form.submitButton).toBeDisabled();
    await expect.poll(() => solutions.gate.held).toBe(1);
    await expect(heading(page, title)).toBeVisible();
    solutions.open();
    await expect(heading(page, changed)).toBeVisible();
  });
});
