import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  answerWith,
  connectivityText,
  createListSetup,
  emptyStateText,
  genericLoadText,
  heading,
  holdAnswer,
  listRoot,
  loadingSpinner,
  openList,
  rows,
  sessionsApiPath,
  titleCells,
  unique,
} from "./session-list-helpers";

const classPath = (classId: number | string): string =>
  `/api/v0/classes/${classId}`;

test.describe("/class/{id}/session states", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("shows the empty state and still the buttons to create and to copy a lesson for a class without lessons", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createListSetup(request, apiURL);

    await openList(page, baseURL!, setup.classId);

    await expect(page.getByTestId("empty-state-content")).toHaveText(
      emptyStateText,
    );
    await expect(listRoot(page).locator("table")).toHaveCount(0);
    await expect(rows(page)).toHaveCount(0);
    await expect(page.getByTestId("session-create-button")).toBeVisible();
    await expect(page.getByTestId("session-copy-button")).toBeVisible();
    await expect(page.getByRole("button", { name: "Next" })).toHaveCount(0);
  });

  test("shows the error instead of the table when the lessons cannot be loaded, and keeps the heading and the buttons", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createListSetup(request, apiURL, [
      { title: unique("failing lesson") },
    ]);
    await answerWith(page, "GET", sessionsApiPath(setup.classId), {
      status: 500,
      contentType: "application/json",
      body: "{}",
    });

    await openList(page, baseURL!, setup.classId);

    await expect(page.getByText(genericLoadText)).toBeVisible();
    await expect(rows(page)).toHaveCount(0);
    await expect(listRoot(page).locator("table")).toHaveCount(0);
    await expect(heading(page, setup.className)).toHaveCount(1);
    await expect(page.getByTestId("session-create-button")).toBeVisible();
    await expect(page.getByTestId("session-copy-button")).toBeVisible();
  });

  test("shows the connection error instead of the table when the request for the lessons is dropped", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createListSetup(request, apiURL, [
      { title: unique("dropped lesson") },
    ]);
    await answerWith(page, "GET", sessionsApiPath(setup.classId), "abort");

    await openList(page, baseURL!, setup.classId);

    await expect(page.getByText(connectivityText)).toBeVisible();
    await expect(page.getByText(genericLoadText)).toHaveCount(0);
    await expect(rows(page)).toHaveCount(0);
  });

  test("shows the same error when the lessons are refused with 403", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createListSetup(request, apiURL, [
      { title: unique("refused lesson") },
    ]);
    await answerWith(page, "GET", sessionsApiPath(setup.classId), {
      status: 403,
      contentType: "application/json",
      body: JSON.stringify({ message: "refused by the test" }),
    });

    await openList(page, baseURL!, setup.classId);

    await expect(page.getByText(genericLoadText)).toBeVisible();
    await expect(rows(page)).toHaveCount(0);
    await expect(listRoot(page).locator("table")).toHaveCount(0);
  });

  test("shows the error and no list when the class cannot be loaded", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createListSetup(request, apiURL, [
      { title: unique("class failing lesson") },
    ]);
    await answerWith(page, "GET", classPath(setup.classId), {
      status: 500,
      contentType: "application/json",
      body: "{}",
    });

    await page.goto(`${baseURL}/class/${setup.classId}/session`);

    await expect(page.getByText(genericLoadText)).toBeVisible();
    await expect(page.getByTestId("session-list")).toHaveCount(0);
    await expect(rows(page)).toHaveCount(0);
    await expect(page.getByTestId("session-create-button")).toHaveCount(0);
  });

  test("shows the error and no list for a class which does not exist", async ({
    page,
    baseURL,
  }) => {
    await page.goto(`${baseURL}/class/987654321/session`);

    await expect(page.getByText(genericLoadText)).toBeVisible();
    await expect(page.getByTestId("session-list")).toHaveCount(0);
  });

  test("shows a spinner and no rows while the lessons are loading, and the rows once they arrived", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createListSetup(request, apiURL, [
      { title: unique("slow lesson") },
    ]);
    const held = await holdAnswer(page, "GET", sessionsApiPath(setup.classId));

    await page.goto(`${baseURL}/class/${setup.classId}/session`);
    await expect.poll(() => held.seen()).toBeGreaterThan(0);

    await expect(loadingSpinner(page)).toBeVisible();
    await expect(rows(page)).toHaveCount(0);
    await expect(page.getByTestId("empty-state-content")).toHaveCount(0);
    await expect(page.getByText(genericLoadText)).toHaveCount(0);

    held.release();

    await expect(titleCells(page)).toHaveText([setup.lessons[0].title]);
    await expect(loadingSpinner(page)).toHaveCount(0);
  });

  test("shows no table while the class is still loading and the table once it arrived", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createListSetup(request, apiURL, [
      { title: unique("class slow lesson") },
    ]);
    const held = await holdAnswer(page, "GET", classPath(setup.classId));

    await page.goto(`${baseURL}/class/${setup.classId}/session`);
    await expect.poll(() => held.seen()).toBeGreaterThan(0);

    await expect(page.getByTestId("session-list")).toHaveCount(0);
    await expect(rows(page)).toHaveCount(0);

    held.release();

    await expect(titleCells(page)).toHaveText([setup.lessons[0].title]);
    await expect(
      page.getByTestId(
        `session-${setup.lessons[0].sessionId}-copy-session-link-button`,
      ),
    ).toBeEnabled();
  });
});
