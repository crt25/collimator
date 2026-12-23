import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  answerWith,
  breadcrumb,
  connectivityText,
  countRequests,
  createStoredClass,
  createTableSetup,
  expectTitles,
  genericLoadText,
  holdAnswer,
  lessonApiPath,
  loadingSpinner,
  openTasks,
  rows,
  table,
  tab,
  tasksApiPath,
  tasksPagePath,
  unique,
} from "./session-task-table-helpers";

test.describe("/class/{id}/session/{id}/task states", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("shows a spinner and no rows while the task list loads, and the rows once it arrived", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createTableSetup(request, apiURL, [
      unique("slow task"),
    ]);
    const held = await holdAnswer(page, "GET", tasksApiPath);

    await page.goto(
      `${baseURL}${tasksPagePath(setup.classId, setup.sessionId)}`,
    );
    await expect.poll(() => held.seen()).toBeGreaterThan(0);

    await expect(loadingSpinner(page)).toBeVisible();
    await expect(rows(page)).toHaveCount(0);
    await expect(page.getByTestId("empty-state-content")).toHaveCount(0);
    await expect(page.getByText(genericLoadText)).toHaveCount(0);

    held.release();

    await expectTitles(page, setup.taskTitles);
    await expect(loadingSpinner(page)).toHaveCount(0);
  });

  test("shows the error and no table, no empty state, when the task list cannot be loaded, and keeps the heading and the tabs", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createTableSetup(request, apiURL, [
      unique("failing task"),
    ]);
    await answerWith(page, "GET", tasksApiPath, {
      status: 500,
      contentType: "application/json",
      body: "{}",
    });

    await page.goto(
      `${baseURL}${tasksPagePath(setup.classId, setup.sessionId)}`,
    );

    await expect(page.getByText(genericLoadText)).toBeVisible();
    await expect(rows(page)).toHaveCount(0);
    await expect(page.getByTestId("empty-state-content")).toHaveCount(0);
    await expect(table(page).getByRole("columnheader")).toHaveCount(0);
    await expect(
      page.getByRole("paragraph").filter({ hasText: setup.title }),
    ).toHaveCount(1);
    await expect(tab(page, "Tasks")).toHaveAttribute("aria-selected", "true");
  });

  test("shows the connection error instead of the table when the request for the task list is dropped", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createTableSetup(request, apiURL, [
      unique("dropped task"),
    ]);
    await answerWith(page, "GET", tasksApiPath, "abort");

    await page.goto(
      `${baseURL}${tasksPagePath(setup.classId, setup.sessionId)}`,
    );

    await expect(page.getByText(connectivityText)).toBeVisible();
    await expect(page.getByText(genericLoadText)).toHaveCount(0);
    await expect(rows(page)).toHaveCount(0);
    await expect(page.getByTestId("empty-state-content")).toHaveCount(0);
  });

  test("signs the admin out when the task list is answered with 401", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createTableSetup(request, apiURL, [
      unique("signed out task"),
    ]);
    // the sign-out page would send the browser on to the identity provider
    await page.route("**/logout*", (route) =>
      route.fulfill({ contentType: "text/html", body: "<html></html>" }),
    );
    await answerWith(page, "GET", tasksApiPath, {
      status: 401,
      contentType: "application/json",
      body: "{}",
    });

    await page.goto(
      `${baseURL}${tasksPagePath(setup.classId, setup.sessionId)}`,
    );

    await page.waitForURL((url) => url.pathname === "/logout");
    await expect(rows(page)).toHaveCount(0);
  });

  test("shows the error and no heading, tabs or table for a lesson which does not exist", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createTableSetup(request, apiURL, [
      unique("missing lesson task"),
    ]);

    await page.goto(`${baseURL}${tasksPagePath(setup.classId, 999999999)}`);

    await expect(page.getByText(genericLoadText)).toBeVisible();
    await expect(table(page)).toHaveCount(0);
    await expect(rows(page)).toHaveCount(0);
    await expect(tab(page, "Tasks")).toHaveCount(0);
    await expect(
      page.getByRole("paragraph").filter({ hasText: setup.title }),
    ).toHaveCount(0);
  });

  test("shows the same error for a lesson requested under another class", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createTableSetup(request, apiURL, [
      unique("wrong class task"),
    ]);
    const otherClassId = await createStoredClass(
      request,
      apiURL,
      unique("other table class"),
    );

    await page.goto(
      `${baseURL}${tasksPagePath(otherClassId, setup.sessionId)}`,
    );

    await expect(page.getByText(genericLoadText)).toBeVisible();
    await expect(table(page)).toHaveCount(0);
    await expect(rows(page)).toHaveCount(0);
    await expect(
      page.getByRole("paragraph").filter({ hasText: setup.title }),
    ).toHaveCount(0);
  });

  test("does not ask for the tasks while the lesson is loading, and asks once when it arrived", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createTableSetup(request, apiURL, [
      unique("waiting task"),
    ]);
    const held = await holdAnswer(
      page,
      "GET",
      lessonApiPath(setup.classId, setup.sessionId),
    );
    const requests = countRequests(page, "GET", tasksApiPath);

    await page.goto(
      `${baseURL}${tasksPagePath(setup.classId, setup.sessionId)}`,
    );
    await expect.poll(() => held.seen()).toBeGreaterThan(0);
    await expect(breadcrumb(page)).toContainText(setup.className);

    expect(requests.count()).toBe(0);
    await expect(rows(page)).toHaveCount(0);

    held.release();

    await expectTitles(page, setup.taskTitles);
    expect(requests.count()).toBe(1);
  });

  test("asks for the whole task bank, not for the tasks of the lesson (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createTableSetup(request, apiURL, [
      unique("whole bank task"),
    ]);
    const urls: string[] = [];
    page.on("request", (sent) => {
      const url = new URL(sent.url());
      if (sent.method() === "GET" && url.pathname === tasksApiPath) {
        urls.push(url.search);
      }
    });

    await openTasks(page, baseURL!, setup.classId, setup.sessionId);

    expect(urls).toEqual([""]);
  });
});
