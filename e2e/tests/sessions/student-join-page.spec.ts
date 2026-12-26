import { expect, test } from "../../helpers";
import { chooseFrench } from "../task/solve-load-helpers";
import { nicknameFor } from "./progress-overview-helpers";
import {
  closeJoiners,
  createJoinLesson,
  failRequest,
  newVisitor,
  paths,
  solvePath,
  storedState,
  StudentJoinPageModel,
} from "./student-join-helpers";

test.describe("/class/{id}/session/{id}/join: the lesson and the join button", () => {
  test.afterEach(async () => {
    await closeJoiners();
  });

  test("shows the title, the description and the tasks of the lesson in the order of the lesson", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await createJoinLesson(browser, baseURL!, request, apiURL);
    const page = await newVisitor(browser);
    const join = new StudentJoinPageModel(page);

    await join.open(lesson.link);

    await expect(join.joinButton).toBeVisible();
    await expect(page.getByText(lesson.title, { exact: true })).toBeVisible();
    await expect(
      page.getByText(lesson.description, { exact: true }),
    ).toBeVisible();
    await expect(
      page.locator("[data-testid^='task-'][data-testid$='-title']"),
    ).toHaveText(lesson.taskTitles);
    await expect(join.taskTitle(lesson.taskIds[0])).toHaveText(
      lesson.taskTitles[0],
    );
  });

  test("opens the first task of the lesson with the join button", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await createJoinLesson(browser, baseURL!, request, apiURL);
    const page = await newVisitor(browser);
    const join = new StudentJoinPageModel(page);
    await join.open(lesson.link);

    await join.joinButton.click();

    await page.waitForURL(
      (url) => url.pathname === solvePath(lesson, lesson.taskIds[0]),
    );
    expect(lesson.taskIds[0]).not.toBe(lesson.taskIds[1]);
  });

  test("replaces the join page in the history when the student joins", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await createJoinLesson(browser, baseURL!, request, apiURL);
    const page = await newVisitor(browser);
    const join = new StudentJoinPageModel(page);
    await join.open(lesson.link);
    await join.joinButton.click();
    await page.waitForURL(
      (url) => url.pathname === solvePath(lesson, lesson.taskIds[0]),
    );

    await page.goBack();

    // the entry before the join page is the blank page of the new tab
    await expect(page).toHaveURL("about:blank");
  });

  test("opens the first task once when the join button is double clicked", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await createJoinLesson(browser, baseURL!, request, apiURL);
    const page = await newVisitor(browser);
    const join = new StudentJoinPageModel(page);
    await join.open(lesson.link);
    await expect(join.joinButton).toBeVisible();

    await join.joinButton.dblclick();

    await page.waitForURL(
      (url) => url.pathname === solvePath(lesson, lesson.taskIds[0]),
    );
    await page.goBack();
    await expect(page).toHaveURL("about:blank");
  });

  test("hides the sign-in and the user menu in the header of an anonymous lesson", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await createJoinLesson(browser, baseURL!, request, apiURL);
    const page = await newVisitor(browser);
    const join = new StudentJoinPageModel(page);

    await join.open(lesson.link);

    await expect(join.joinButton).toBeVisible();
    await expect(join.signInButton).toHaveCount(0);
    await expect(join.userMenu).toHaveCount(0);
  });

  test("shows the join button in the language the student chose", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await createJoinLesson(browser, baseURL!, request, apiURL);
    const page = await newVisitor(browser);
    const join = new StudentJoinPageModel(page);
    await join.open(lesson.link);
    await expect(join.joinButton).toHaveText("Join Lesson");

    await chooseFrench(page);

    await expect(join.joinButton).toHaveText("Rejoindre la leçon");
  });

  test("keeps a student nickname, not a name, for a student of an anonymous lesson", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await createJoinLesson(browser, baseURL!, request, apiURL);
    const page = await newVisitor(browser);
    const join = new StudentJoinPageModel(page);
    await join.open(lesson.link);
    await expect(join.joinButton).toBeVisible();

    await expect
      .poll(async () => (await storedState(page))?.studentId)
      .toEqual(expect.any(Number));
    const state = (await storedState(page))!;

    expect(state.name).toBe(nicknameFor(state.studentId as number));
    expect(await join.visibleText()).not.toContain(state.name as string);
  });

  test("shows a long description of the lesson in full", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const words = Array.from({ length: 120 }, (_, index) => `word${index + 1}`);
    const lesson = await createJoinLesson(browser, baseURL!, request, apiURL, {
      description: words.join(" "),
    });
    const page = await newVisitor(browser);
    const join = new StudentJoinPageModel(page);

    await join.open(lesson.link);

    const description = page.getByText(/^word1 word2 /);
    await expect(description).toBeVisible();
    await expect(description).toContainText("word120");
    const box = await description.evaluate((element) => ({
      clamp: getComputedStyle(element).getPropertyValue("-webkit-line-clamp"),
      clipped: element.scrollHeight > element.clientHeight + 1,
      lines:
        element.getClientRects()[0].height /
        parseFloat(getComputedStyle(element).lineHeight),
    }));
    expect(box.clamp).toBe("none");
    expect(box.clipped).toBe(false);
    expect(box.lines).toBeGreaterThan(2.5);
  });

  test("shows an empty list and a disabled join button for a lesson without tasks", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await createJoinLesson(browser, baseURL!, request, apiURL, {
      taskCount: 0,
    });
    const page = await newVisitor(browser);
    const join = new StudentJoinPageModel(page);

    await join.open(lesson.link);

    await expect(join.emptyList).toBeVisible();
    await expect(join.joinButton).toBeDisabled();
    await join.joinButton.dispatchEvent("click");
    await expect(page).toHaveURL(lesson.link);
  });

  test("shows the load error and no join button when the lesson cannot be loaded", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await createJoinLesson(browser, baseURL!, request, apiURL);
    const page = await newVisitor(browser);
    const join = new StudentJoinPageModel(page);
    await failRequest(page, "GET", paths(lesson).session, 500);

    await join.open(lesson.link);

    await expect(join.loadError.first()).toBeVisible();
    await expect(join.joinButton).toHaveCount(0);
  });

  test("shows the error in the task list and keeps the join button usable when the progress cannot be loaded", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await createJoinLesson(browser, baseURL!, request, apiURL);
    const page = await newVisitor(browser);
    const join = new StudentJoinPageModel(page);
    await failRequest(page, "GET", paths(lesson).progress, 500);

    await join.open(lesson.link);

    await expect(join.loadError.first()).toBeVisible();
    await expect(join.joinButton).toBeVisible();
    await expect(join.taskTitle(lesson.taskIds[0])).toHaveCount(0);
    await join.joinButton.click();
    await page.waitForURL(
      (url) => url.pathname === solvePath(lesson, lesson.taskIds[0]),
    );
  });
});
