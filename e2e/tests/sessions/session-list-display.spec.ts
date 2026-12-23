import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { progressList } from "../../selectors";
import { startLesson } from "./session-update-helpers";
import {
  cellOf,
  changeLessonsAnswer,
  chooseFrench,
  createListSetup,
  escapeRegExp,
  headers,
  heading,
  listRoot,
  openList,
  progressPath,
  readLessons,
  rowOf,
  rows,
  shareButton,
  shownStamp,
  titleCells,
  unique,
} from "./session-list-helpers";

test.describe("/class/{id}/session display", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("names the page after the class and shows the class name as the heading", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createListSetup(request, apiURL, [
      { title: unique("heading lesson") },
    ]);

    await openList(page, baseURL!, setup.classId);

    await expect(heading(page, setup.className)).toHaveCount(1);
    await expect(page).toHaveTitle(
      new RegExp(`^\\S+ - ${escapeRegExp(setup.className)} - Lessons$`),
    );
  });

  test("shows the page, the table and the buttons in French after the language was changed", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createListSetup(request, apiURL, [
      { title: unique("french lesson a"), isAnonymous: true },
      { title: unique("french lesson b"), isAnonymous: false },
    ]);
    const [anonymous, privateLesson] = setup.lessons;
    const [stored] = await readLessons(request, apiURL, setup.classId);
    await openList(page, baseURL!, setup.classId);

    await chooseFrench(page);

    await expect(page).toHaveTitle(
      new RegExp(`^\\S+ - ${escapeRegExp(setup.className)} - Leçons$`),
    );
    await expect(headers(page)).toHaveText([
      "ID",
      "Titre",
      "Commencé à",
      "Type de partage",
      "Actions",
      "",
    ]);
    await expect(cellOf(page, anonymous.sessionId, 3)).toHaveText("Anonyme");
    await expect(cellOf(page, privateLesson.sessionId, 3)).toHaveText("Privé");
    await expect(
      cellOf(page, anonymous.sessionId, 2).locator("time"),
    ).toHaveText(await shownStamp(page, stored.createdAt, "fr"));
    await expect(shareButton(page, anonymous.sessionId)).toHaveText(
      "Copier le lien de la leçon",
    );
    await expect(page.getByTestId("session-create-button")).toHaveText(
      "Créer une leçon",
    );
    await expect(page.getByTestId("session-copy-button")).toHaveText(
      "Copier une leçon existante",
    );
  });

  test("shows the empty state in French after the language was changed", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createListSetup(request, apiURL);
    await openList(page, baseURL!, setup.classId);

    await chooseFrench(page);

    await expect(page.getByTestId("empty-state-content")).toHaveText(
      "Il n'y a pas encore de leçons. Créez-en quelques-unes!",
    );
  });

  test("shows the day first and then the time, as the language of the page writes them, for the date of creation", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createListSetup(request, apiURL, [
      { title: unique("stamp lesson a") },
      { title: unique("stamp lesson b") },
    ]);
    const [first, second] = setup.lessons;
    const stamps = ["2024-03-15T12:00:00.000Z", "2025-07-09T12:30:00.000Z"];
    await changeLessonsAnswer(page, setup.classId, (lessons) =>
      lessons.map((lesson, index) => ({ ...lesson, createdAt: stamps[index] })),
    );

    await openList(page, baseURL!, setup.classId);

    const firstTime = cellOf(page, first.sessionId, 2).locator("time");
    const secondTime = cellOf(page, second.sessionId, 2).locator("time");
    await expect(firstTime).toHaveText(await shownStamp(page, stamps[0]));
    await expect(secondTime).toHaveText(await shownStamp(page, stamps[1]));
    await expect(firstTime).toHaveText(
      /^3\/1[456]\/2024 \d{1,2}:\d{2}\s?[AP]M$/,
    );
    await expect(secondTime).toHaveText(
      /^7\/(8|9|10)\/2025 \d{1,2}:\d{2}\s?[AP]M$/,
    );
  });

  test("shows the date of creation under Start Date also for a lesson which has been started (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createListSetup(request, apiURL, [
      { title: unique("started lesson"), isAnonymous: true },
    ]);
    const lesson = setup.lessons[0];
    const [before] = await readLessons(request, apiURL, setup.classId);
    // a lesson is started when a student begins it; the list has no other
    // date to show
    await startLesson(request, apiURL, lesson);
    const [after] = await readLessons(request, apiURL, setup.classId);
    expect(after.status).not.toBe(before.status);

    await openList(page, baseURL!, setup.classId);

    await expect(headers(page).nth(2)).toHaveText("Start Date");
    await expect(cellOf(page, lesson.sessionId, 2).locator("time")).toHaveText(
      await shownStamp(page, after.createdAt),
    );
    expect(after.createdAt).toBe(before.createdAt);
  });

  test("wraps a title without spaces inside the table and keeps the row clickable", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createListSetup(request, apiURL, [
      { title: unique("wrap lesson") },
    ]);
    const lesson = setup.lessons[0];
    const long = "W".repeat(200);
    await changeLessonsAnswer(page, setup.classId, (lessons) =>
      lessons.map((item) => ({ ...item, title: long })),
    );

    await openList(page, baseURL!, setup.classId);

    await expect(titleCells(page)).toHaveText([long]);
    const widths = await page.evaluate(() => {
      const root = document.querySelector("[data-testid='session-list']")!;
      const table = root.querySelector("table")!;
      const title = root.querySelector("[data-testid$='-title']")!;
      const cell = title.closest("td")!;

      return {
        table: table.getBoundingClientRect().width,
        root: root.getBoundingClientRect().width,
        cellScroll: cell.scrollWidth,
        cellClient: cell.clientWidth,
        page: document.documentElement.scrollWidth,
        window: window.innerWidth,
      };
    });
    expect(widths.table).toBeLessThanOrEqual(widths.root + 1);
    expect(widths.cellScroll).toBeLessThanOrEqual(widths.cellClient + 1);
    expect(widths.page).toBeLessThanOrEqual(widths.window);

    await page.getByTestId(`session-${lesson.sessionId}-title`).click();

    await page.waitForURL(
      `${baseURL}${progressPath(setup.classId, lesson.sessionId)}`,
    );
    await expect(page.locator(progressList)).toBeVisible();
  });

  test("shows an empty date cell and no time element for a lesson without a creation date", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createListSetup(request, apiURL, [
      { title: unique("undated lesson"), isAnonymous: true },
      { title: unique("dated lesson"), isAnonymous: true },
    ]);
    const [undated, dated] = setup.lessons;
    await changeLessonsAnswer(page, setup.classId, (lessons) =>
      lessons.map((lesson) =>
        lesson.id === undated.sessionId ? { ...lesson, createdAt: "" } : lesson,
      ),
    );

    await openList(page, baseURL!, setup.classId);

    await expect(rows(page)).toHaveCount(2);
    await expect(rowOf(page, undated.sessionId).locator("time")).toHaveCount(0);
    await expect(cellOf(page, undated.sessionId, 2)).toHaveText("");
    await expect(cellOf(page, undated.sessionId, 1)).toHaveText(undated.title);
    await expect(cellOf(page, undated.sessionId, 3)).toHaveText("Anonymous");
    await expect(shareButton(page, undated.sessionId)).toBeEnabled();
    await expect(rowOf(page, dated.sessionId).locator("time")).toHaveCount(1);
    await expect(listRoot(page).locator("time")).toHaveCount(1);
  });
});
