import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  downloadPath,
  expectNotShown,
  failRequests,
  holdRequests,
  taskPath,
} from "./task-form-submit-helpers";
import {
  breadcrumb,
  getTask,
  heading,
  loadFailedText,
  navigateInApp,
  openWithStub,
  routeViewStub,
  spinner,
  unreachableText,
  viewPath,
  ViewTask,
} from "./task-view-helpers";

test.describe("/task/{id}/view loading and errors", () => {
  let task: ViewTask;

  test.beforeEach(async ({ context, request, apiURL }, testInfo) => {
    await useAdminUser(context);
    task = await getTask(request, apiURL, testInfo);
  });

  test("shows only a spinner while the task file downloads, then the whole page", async ({
    page,
    baseURL,
  }) => {
    const held = await holdRequests(page, "GET", downloadPath(task.id));
    await openWithStub(page, baseURL!, task.id);

    await expect(spinner(page)).toBeVisible();
    await expect(heading(page, task.title)).toHaveCount(0);
    await expect(page.getByRole("tab")).toHaveCount(0);
    await expect(page.locator("iframe")).toHaveCount(0);
    // the task itself is known by now, the page still waits for the file
    await expect(
      breadcrumb(page).getByRole("link", { name: task.title }),
    ).toBeVisible();

    held.release();

    await expect(heading(page, task.title)).toHaveCount(1);
    await expect(page.getByRole("tab")).toHaveCount(3);
    await expect(page.locator("iframe")).toHaveCount(1);
  });

  test("shows one generic error instead of the page when the task cannot be loaded", async ({
    page,
    baseURL,
  }) => {
    await failRequests(page, "GET", taskPath(task.id), { status: 500 });
    await openWithStub(page, baseURL!, task.id);

    await expect(page.getByText(loadFailedText)).toHaveCount(1);
    await expect(heading(page, task.title)).toHaveCount(0);
    await expect(page.getByRole("tab")).toHaveCount(0);
    await expect(page.locator("iframe")).toHaveCount(0);
    await expect(spinner(page)).toHaveCount(0);
    await expect(breadcrumb(page).getByRole("listitem")).toHaveText([
      "Home",
      "Tasks",
    ]);
  });

  test("shows one generic error and hides the task when only its file cannot be loaded (known quirk?)", async ({
    page,
    baseURL,
  }) => {
    await failRequests(page, "GET", downloadPath(task.id), { status: 500 });
    await openWithStub(page, baseURL!, task.id);

    await expect(page.getByText(loadFailedText)).toHaveCount(1);
    await expect(heading(page, task.title)).toHaveCount(0);
    await expect(page.getByRole("tab")).toHaveCount(0);
    await expect(page.locator("iframe")).toHaveCount(0);
    await expect(spinner(page)).toHaveCount(0);
    // the task was loaded: the breadcrumb knows it
    await expect(
      breadcrumb(page).getByRole("link", { name: task.title }),
    ).toBeVisible();
  });

  test("shows the generic error twice for a task that does not exist (known quirk?)", async ({
    page,
    baseURL,
  }) => {
    await routeViewStub(page);
    await page.goto(`${baseURL}${viewPath(99999999)}`);

    await expect(page.getByText(loadFailedText).first()).toBeVisible();
    await expect(page.getByText(loadFailedText)).toHaveCount(2);
    await expect(page.locator("iframe")).toHaveCount(0);
    await expect(heading(page, task.title)).toHaveCount(0);
  });

  test("tells that the server cannot be reached when the task request is dropped", async ({
    page,
    baseURL,
  }) => {
    await failRequests(page, "GET", taskPath(task.id), "abort");
    await openWithStub(page, baseURL!, task.id);

    await expect(page.getByText(unreachableText)).toBeVisible();
    await expect(page.getByText(loadFailedText)).toHaveCount(0);
    await expect(page.locator("iframe")).toHaveCount(0);
    await expect(heading(page, task.title)).toHaveCount(0);
  });

  test("keeps the spinner for an id that is not a number, and requests nothing (known quirk?)", async ({
    page,
    baseURL,
  }) => {
    // the server of the fast stack answers a path with a non-numeric id with
    // "Cannot GET", so the page is reached by a navigation inside the app
    const asked: string[] = [];
    await routeViewStub(page);

    await navigateInApp(page, baseURL!, viewPath("abc"), () =>
      page.on("request", (request) =>
        asked.push(new URL(request.url()).pathname),
      ),
    );

    await expect(spinner(page)).toBeVisible();
    await page.waitForLoadState("networkidle");
    await expect(spinner(page)).toBeVisible();
    await expectNotShown(page.getByText(loadFailedText));
    await expect(page.locator("iframe")).toHaveCount(0);
    await expect(page.getByRole("tab")).toHaveCount(0);
    expect(asked.filter((path) => path.startsWith("/api/v0/tasks"))).toEqual(
      [],
    );
  });

  test("shows the generic error and stays signed in when the login is refused on the task file", async ({
    page,
    baseURL,
  }) => {
    await failRequests(page, "GET", downloadPath(task.id), { status: 401 });
    await openWithStub(page, baseURL!, task.id);

    await expect(page.getByText(loadFailedText)).toHaveCount(1);
    await expect(heading(page, task.title)).toHaveCount(0);
    expect(new URL(page.url()).pathname).toBe(viewPath(task.id));
    await page.waitForLoadState("networkidle");
    expect(new URL(page.url()).pathname).toBe(viewPath(task.id));
  });
});
