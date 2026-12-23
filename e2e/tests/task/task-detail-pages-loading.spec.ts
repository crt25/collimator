import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { openDetailForm } from "./task-form-fields-helpers";
import {
  deleteTaskThroughApi,
  loadFailedText,
  paragraph,
  spinner,
  storedTask,
  taskForm,
} from "./task-detail-pages-helpers";
import {
  downloadPath,
  expectNotShown,
  failRequests,
  holdRequests,
  isResponse,
  solutionsPath,
} from "./task-form-submit-helpers";

test.describe("/task/{id}/detail page loading", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("shows a spinner and no form while the task loads, then the form", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const task = await storedTask(request, apiURL);
    const held = await holdRequests(page, "GET", solutionsPath(task.id));

    await page.goto(`${baseURL}/task/${task.id}/detail`);

    await expect(spinner(page)).toBeVisible();
    await expect(taskForm(page)).toHaveCount(0);
    // the page around the content is there
    await expect(page.getByText("ClassMosaic").first()).toBeVisible();
    await expect(page.getByRole("link", { name: "Impressum" })).toBeVisible();
    await expect(paragraph(page, task.title)).toHaveCount(0);

    held.release();

    await expect(taskForm(page)).toBeVisible();
    await expect(spinner(page)).toHaveCount(0);
    await expect(paragraph(page, task.title)).toHaveCount(1);
  });

  test("shows a friendly message instead of the form when the task cannot be loaded", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const task = await storedTask(request, apiURL);
    await failRequests(page, "GET", solutionsPath(task.id), { status: 500 });

    await page.goto(`${baseURL}/task/${task.id}/detail`);

    await expect(page.getByText(loadFailedText).first()).toBeVisible();
    await expect(taskForm(page)).toHaveCount(0);
    await expect(spinner(page)).toHaveCount(0);
    await expect(paragraph(page, task.title)).toHaveCount(0);
  });

  test("shows the same message for a task that was deleted", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const task = await storedTask(request, apiURL);
    await deleteTaskThroughApi(request, apiURL, task.id);

    await page.goto(`${baseURL}/task/${task.id}/detail`);

    await expect(page.getByText(loadFailedText).first()).toBeVisible();
    await expect(taskForm(page)).toHaveCount(0);
    await expect(paragraph(page, task.title)).toHaveCount(0);
  });

  test("shows the message and no form when only the task file cannot be loaded", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const task = await storedTask(request, apiURL);
    await failRequests(page, "GET", downloadPath(task.id), { status: 500 });
    const loaded = page.waitForResponse(
      isResponse("GET", solutionsPath(task.id)),
    );

    await page.goto(`${baseURL}/task/${task.id}/detail`);

    // the task data arrived
    expect((await loaded).status()).toBe(200);
    await expect(page.getByText(loadFailedText).first()).toBeVisible();
    await expect(taskForm(page)).toHaveCount(0);
    await expect(paragraph(page, task.title)).toHaveCount(0);
  });

  test("shows the message for an id that does not exist and an empty title in the tab", async ({
    page,
    baseURL,
  }) => {
    await page.goto(`${baseURL}/task/99999999/detail`);

    await expect(page.getByText(loadFailedText).first()).toBeVisible();
    await expect(taskForm(page)).toHaveCount(0);
    await expect(page).toHaveTitle(/^ClassMosaic - Edit Task - ?$/);
  });

  test("keeps the spinner for an id that is not a number, and requests nothing (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    // the server of the fast stack answers a path with a non-numeric id with
    // "Cannot GET", so the page is reached by a navigation inside the app
    const task = await storedTask(request, apiURL);
    await openDetailForm(page, baseURL!, task.id);
    const asked: string[] = [];
    page.on("request", (request) =>
      asked.push(new URL(request.url()).pathname),
    );

    await page.evaluate(() =>
      (
        window as unknown as {
          next: { router: { push: (url: string) => void } };
        }
      ).next.router.push("/task/abc/detail"),
    );
    await page.waitForURL((url) => url.pathname === "/task/abc/detail");

    await expect(spinner(page)).toBeVisible();
    await page.waitForLoadState("networkidle");
    await expect(spinner(page)).toBeVisible();
    await expectNotShown(page.getByText(loadFailedText));
    await expect(taskForm(page)).toHaveCount(0);
    expect(asked.filter((path) => path.startsWith("/api/v0/tasks"))).toEqual(
      [],
    );
  });
});
