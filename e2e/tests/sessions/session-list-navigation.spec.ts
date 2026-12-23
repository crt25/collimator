import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { progressList } from "../../selectors";
import {
  cellOf,
  createListSetup,
  detailsButton,
  headers,
  listPath,
  openList,
  progressPath,
  rowOf,
  titleCells,
  unique,
} from "./session-list-helpers";

test.describe("/class/{id}/session navigation", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("opens the progress page of a lesson with a click on its title", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createListSetup(request, apiURL, [
      { title: unique("first title lesson") },
      { title: unique("second title lesson") },
    ]);
    const second = setup.lessons[1];
    await openList(page, baseURL!, setup.classId);

    await page.getByTestId(`session-${second.sessionId}-title`).click();

    await page.waitForURL(
      `${baseURL}${progressPath(setup.classId, second.sessionId)}`,
    );
    await expect(page.locator(progressList)).toBeVisible();
  });

  test("opens the progress page of a lesson with a click on any other cell of its row", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createListSetup(request, apiURL, [
      { title: unique("cell lesson") },
    ]);
    const lesson = setup.lessons[0];
    const target = `${baseURL}${progressPath(setup.classId, lesson.sessionId)}`;

    for (const index of [0, 2, 3]) {
      await openList(page, baseURL!, setup.classId);

      await cellOf(page, lesson.sessionId, index).click();

      await page.waitForURL(target);
      await expect(page.locator(progressList)).toBeVisible();
    }
  });

  test("opens the progress page with the details button, once", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createListSetup(request, apiURL, [
      { title: unique("details lesson") },
    ]);
    const lesson = setup.lessons[0];
    await openList(page, baseURL!, setup.classId);

    await detailsButton(page, lesson.sessionId).click();

    await page.waitForURL(
      `${baseURL}${progressPath(setup.classId, lesson.sessionId)}`,
    );
    await expect(page.locator(progressList)).toBeVisible();

    // one entry of the history: going back leads to the list
    await page.goBack();

    await page.waitForURL(`${baseURL}${listPath(setup.classId)}`);
    await expect(titleCells(page)).toHaveText([lesson.title]);
  });

  test("names the details button Quick Action like the header of the column of the Share buttons (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createListSetup(request, apiURL, [
      { title: unique("name lesson") },
    ]);
    const lesson = setup.lessons[0];
    await openList(page, baseURL!, setup.classId);

    const named = rowOf(page, lesson.sessionId).getByRole("button", {
      name: "Quick Action",
    });

    await expect(named).toHaveCount(1);
    await expect(named).toHaveAttribute(
      "data-testid",
      `session-${lesson.sessionId}-details-button`,
    );
    await expect(headers(page).nth(4)).toHaveText("Quick Action");
    // the details column itself has no name
    await expect(headers(page).nth(5)).toHaveText("");
  });

  test("opens the form for a new lesson with Create Lesson", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createListSetup(request, apiURL);
    await openList(page, baseURL!, setup.classId);

    await page.getByTestId("session-create-button").click();

    await page.waitForURL(`${baseURL}${listPath(setup.classId)}/create`);
    await expect(page.getByTestId("session-form")).toBeVisible();
  });

  test("opens the dialog to copy a lesson with Copy Existing Lesson and stays on the list", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createListSetup(request, apiURL, [
      { title: unique("copy button lesson") },
    ]);
    await openList(page, baseURL!, setup.classId);
    await expect(page.getByTestId("copy-lesson-modal")).toBeHidden();

    await page.getByTestId("session-copy-button").click();

    await expect(page.getByTestId("copy-lesson-modal")).toBeVisible();
    await expect(
      page
        .getByTestId("copy-lesson-modal")
        .getByText("Copy existing lesson", { exact: true }),
    ).toBeVisible();
    expect(new URL(page.url()).pathname).toBe(listPath(setup.classId));
  });
});
