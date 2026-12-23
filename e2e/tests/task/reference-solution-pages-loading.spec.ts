import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  createStoredTaskWithSolutions,
  downloadPath,
  expectNotShown,
  failRequests,
  formLocator,
  formOf,
  holdRequests,
  isResponse,
  loadFailedText,
  networkFailedText,
  openReferenceSolutions,
  paragraph,
  solutionsPath,
  spinner,
  taskRoute,
} from "./reference-solution-pages-helpers";

test.describe("/task/{id}/reference-solutions page loading", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("shows no form and no message while the solutions load, an empty name in the tab title, then the form", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { taskId, title, entries } = await createStoredTaskWithSolutions(
      request,
      apiURL,
      1,
    );
    const held = await holdRequests(page, "GET", solutionsPath(taskId));

    await page.goto(`${baseURL}${taskRoute(taskId)}`);

    await expect(spinner(page)).toBeVisible();
    await expect(formLocator(page)).toHaveCount(0);
    await expect(page).toHaveTitle(/^\S+ - Edit Reference Solution - ?$/);
    await expect(page.getByText(loadFailedText)).toHaveCount(0);

    held.release();

    const model = await formOf(page);
    await expect(model.getTitleInput(entries[0].id)).toHaveValue(
      entries[0].title,
    );
    await expect(page).toHaveTitle(
      new RegExp(`^\\S+ - Edit Reference Solution - ${title}$`),
    );
    await expect(spinner(page)).toHaveCount(0);
  });

  test("keeps the page empty while only the task file is pending, then shows the form", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { taskId, title } = await createStoredTaskWithSolutions(
      request,
      apiURL,
      1,
    );
    const held = await holdRequests(page, "GET", downloadPath(taskId));
    const loaded = page.waitForResponse(
      isResponse("GET", solutionsPath(taskId)),
    );

    await page.goto(`${baseURL}${taskRoute(taskId)}`);

    // the solutions arrived and the title of the tab names the task
    expect((await loaded).status()).toBe(200);
    await expect(page).toHaveTitle(
      new RegExp(`^\\S+ - Edit Reference Solution - ${title}$`),
    );
    await expect(spinner(page)).toBeVisible();
    await expect(formLocator(page)).toHaveCount(0);
    await expect(paragraph(page, title)).toHaveCount(0);
    await expect(page.getByText(loadFailedText)).toHaveCount(0);

    held.release();

    await formOf(page);
    await expect(paragraph(page, title)).toHaveCount(1);
    await expect(spinner(page)).toHaveCount(0);
  });

  test("shows the general message and neither the form nor the heading when the solutions request fails", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { taskId, title } = await createStoredTaskWithSolutions(
      request,
      apiURL,
      1,
    );
    await failRequests(page, "GET", solutionsPath(taskId), { status: 500 });

    await page.goto(`${baseURL}${taskRoute(taskId)}`);

    await expect(page.getByText(loadFailedText)).toHaveCount(1);
    await expect(formLocator(page)).toHaveCount(0);
    await expect(paragraph(page, title)).toHaveCount(0);
    await expect(spinner(page)).toHaveCount(0);
  });

  test("shows the same message and no form when only the task file fails", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { taskId, title } = await createStoredTaskWithSolutions(
      request,
      apiURL,
      1,
    );
    await failRequests(page, "GET", downloadPath(taskId), { status: 500 });
    const loaded = page.waitForResponse(
      isResponse("GET", solutionsPath(taskId)),
    );

    await page.goto(`${baseURL}${taskRoute(taskId)}`);

    // the solutions arrived
    expect((await loaded).status()).toBe(200);
    await expect(page.getByText(loadFailedText)).toHaveCount(1);
    await expect(formLocator(page)).toHaveCount(0);
    await expect(paragraph(page, title)).toHaveCount(0);
  });

  test("tells that the server could not be reached when the request is dropped", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { taskId } = await createStoredTaskWithSolutions(request, apiURL, 1);
    await failRequests(page, "GET", solutionsPath(taskId), "abort");

    await page.goto(`${baseURL}${taskRoute(taskId)}`);

    await expect(page.getByText(networkFailedText)).toHaveCount(1);
    await expect(page.getByText(loadFailedText)).toHaveCount(0);
    await expect(formLocator(page)).toHaveCount(0);
  });

  test("shows one message for each of the two requests when both fail", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { taskId } = await createStoredTaskWithSolutions(request, apiURL, 1);
    await failRequests(page, "GET", solutionsPath(taskId), { status: 500 });
    await failRequests(page, "GET", downloadPath(taskId), { status: 500 });

    await page.goto(`${baseURL}${taskRoute(taskId)}`);

    await expect(page.getByText(loadFailedText)).toHaveCount(2);
    await expect(formLocator(page)).toHaveCount(0);
  });

  test("shows the general message and an empty name in the tab title for a task that does not exist", async ({
    page,
    baseURL,
  }) => {
    await page.goto(`${baseURL}${taskRoute(99999999)}`);

    await expect(page.getByText(loadFailedText).first()).toBeVisible();
    await expect(formLocator(page)).toHaveCount(0);
    await expect(spinner(page)).toHaveCount(0);
    await expect(page).toHaveTitle(/^\S+ - Edit Reference Solution - ?$/);
  });

  test("keeps the spinner for an id that is not a number, and requests nothing (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    // the server of the fast stack answers a path with a non-numeric id with
    // "Cannot GET", so the page is reached by a navigation inside the app
    const { taskId, entries } = await createStoredTaskWithSolutions(
      request,
      apiURL,
      1,
    );
    await openReferenceSolutions(page, baseURL!, taskId, entries);
    const asked: string[] = [];
    page.on("request", (sent) => asked.push(new URL(sent.url()).pathname));

    await page.evaluate(() =>
      (
        window as unknown as {
          next: { router: { push: (url: string) => void } };
        }
      ).next.router.push("/task/abc/reference-solutions"),
    );
    await page.waitForURL(
      (url) => url.pathname === "/task/abc/reference-solutions",
    );

    await expect(spinner(page)).toBeVisible();
    await page.waitForLoadState("networkidle");
    await expect(spinner(page)).toBeVisible();
    await expectNotShown(page.getByText(loadFailedText));
    await expect(formLocator(page)).toHaveCount(0);
    expect(asked.filter((path) => path.startsWith("/api/v0/tasks"))).toEqual(
      [],
    );
  });
});
