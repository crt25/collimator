import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { SessionFormFieldsPageModel } from "./session-form-fields-page-model";
import { SessionListPageModel } from "./session-list-page-model";
import {
  cellOf,
  createListSetup,
  createStoredClass,
  detailsButton,
  headers,
  listPath,
  listRoot,
  openList,
  readLessons,
  rowOf,
  rows,
  shareButton,
  shownStamp,
  titleCells,
  unique,
} from "./session-list-helpers";

test.describe("/class/{id}/session rows", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("lists the lessons of the class and none of another class", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const first = await createListSetup(request, apiURL, [
      { title: unique("first class lesson") },
    ]);
    const second = await createListSetup(request, apiURL, [
      { title: unique("second class lesson a") },
      { title: unique("second class lesson b") },
    ]);

    await openList(page, baseURL!, first.classId);

    await expect(rows(page)).toHaveCount(1);
    await expect(titleCells(page)).toHaveText([first.lessons[0].title]);
    await expect(
      page.getByTestId(`session-${second.lessons[0].sessionId}-title`),
    ).toHaveCount(0);

    await openList(page, baseURL!, second.classId);

    await expect(rows(page)).toHaveCount(2);
    await expect(titleCells(page)).toHaveText(
      second.lessons.map((lesson) => lesson.title),
    );
    await expect(
      page.getByTestId(`session-${first.lessons[0].sessionId}-title`),
    ).toHaveCount(0);
  });

  test("shows the id, the title, the date and time of creation, the sharing type and a Share button in a row", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createListSetup(request, apiURL, [
      { title: unique("row lesson"), isAnonymous: false },
    ]);
    const lesson = setup.lessons[0];
    const [stored] = await readLessons(request, apiURL, setup.classId);

    await openList(page, baseURL!, setup.classId);

    await expect(cellOf(page, lesson.sessionId, 0)).toHaveText(
      String(lesson.sessionId),
    );
    await expect(cellOf(page, lesson.sessionId, 1)).toHaveText(lesson.title);
    const time = cellOf(page, lesson.sessionId, 2).locator("time");
    await expect(time).toHaveCount(1);
    await expect(time).toHaveText(await shownStamp(page, stored.createdAt));
    await expect(time).toHaveText(
      /^\d{1,2}\/\d{1,2}\/\d{4} \d{1,2}:\d{2}\s?(AM|PM)$/,
    );
    await expect(cellOf(page, lesson.sessionId, 3)).toHaveText("Private");
    await expect(shareButton(page, lesson.sessionId)).toHaveText("Share");
    await expect(shareButton(page, lesson.sessionId)).toBeEnabled();
    await expect(detailsButton(page, lesson.sessionId)).toBeVisible();
  });

  test("shows Anonymous for an anonymous lesson and Private for a private one", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createListSetup(request, apiURL, [
      { title: unique("anonymous lesson"), isAnonymous: true },
      { title: unique("private lesson"), isAnonymous: false },
    ]);
    const [anonymous, privateLesson] = setup.lessons;

    await openList(page, baseURL!, setup.classId);

    await expect(cellOf(page, anonymous.sessionId, 3)).toHaveText("Anonymous");
    await expect(cellOf(page, privateLesson.sessionId, 3)).toHaveText(
      "Private",
    );
  });

  test("has the columns ID, Title, Start Date, Sharing Type and Quick Action and an unnamed one, and shows neither a status nor an end date", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createListSetup(request, apiURL, [
      { title: unique("column lesson") },
    ]);

    await openList(page, baseURL!, setup.classId);

    await expect(headers(page)).toHaveText([
      "ID",
      "Title",
      "Start Date",
      "Sharing Type",
      "Quick Action",
      "",
    ]);
    await expect(rowOf(page, setup.lessons[0].sessionId)).toBeVisible();
    await expect(listRoot(page).getByText("End Date")).toHaveCount(0);
    await expect(listRoot(page).getByText(/status/i)).toHaveCount(0);
    await expect(listRoot(page).getByText(/finished|started/i)).toHaveCount(0);
  });

  test("shows the lessons in the order of their creation until a sort is chosen", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const titles = [
      unique("order lesson c"),
      unique("order lesson a"),
      unique("order lesson b"),
    ];
    const setup = await createListSetup(
      request,
      apiURL,
      titles.map((title) => ({ title })),
    );

    await openList(page, baseURL!, setup.classId);

    await expect(titleCells(page)).toHaveText(titles);
  });

  test("shows a lesson which was created from the form in the list without loading the page again", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const classId = await createStoredClass(request, apiURL, unique("created"));
    const title = unique("created lesson");
    await openList(page, baseURL!, classId);
    await page.evaluate(() => {
      (window as unknown as { keptDocument: boolean }).keptDocument = true;
    });

    await page.getByTestId("session-create-button").click();
    const form = await SessionFormFieldsPageModel.create(page);
    await form.inputs.title.fill(title);
    await form.inputs.description.fill("a description");
    await form.setSessionSharingType(true);
    await form.submitButton.click();
    await page.getByTestId("go-back-to-session-list").click();
    await page.waitForURL(`${baseURL}${listPath(classId)}`);

    await expect(titleCells(page)).toHaveText([title]);
    expect(
      await page.evaluate(
        () =>
          (window as unknown as { keptDocument?: boolean }).keptDocument ===
          true,
      ),
      "the page was loaded again",
    ).toBe(true);
  });

  test("leaves a lesson out of the list once it was deleted and keeps the others", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createListSetup(request, apiURL, [
      { title: unique("kept lesson") },
      { title: unique("deleted lesson") },
    ]);
    const [kept, deleted] = setup.lessons;
    await openList(page, baseURL!, setup.classId);
    await expect(rows(page)).toHaveCount(2);

    const list = await SessionListPageModel.create(page);
    await list.editItem(deleted.sessionId);
    await list.deleteItemAndConfirm(deleted.sessionId);
    await page.goto(`${baseURL}${listPath(setup.classId)}`);

    await expect(titleCells(page)).toHaveText([kept.title]);
    await expect(
      page.getByTestId(`session-${deleted.sessionId}-title`),
    ).toHaveCount(0);
    expect((await readLessons(request, apiURL, setup.classId)).length).toBe(1);
  });

  test("has no search field although the title column could be filtered (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createListSetup(request, apiURL, [
      { title: unique("search lesson") },
    ]);

    await openList(page, baseURL!, setup.classId);

    await expect(rows(page)).toHaveCount(1);
    await expect(page.getByTestId("table-search-input")).toHaveCount(0);
    await expect(page.getByPlaceholder("Search")).toHaveCount(0);
  });
});
