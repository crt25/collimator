import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { closeStudents, joinAsStudent } from "../task/solve-submit-helpers";
import {
  anonymousInfo,
  askToDelete,
  copyItem,
  createActionsSetup,
  joinLink,
  lessonPages,
  linkInput,
  modal,
  openLessonPage,
  openMenu,
  openShare,
  pagePath,
  privateInfo,
  shareClose,
  shareModal,
  trigger,
} from "./session-actions-helpers";
import { SessionListPageModel } from "./session-list-page-model";

const checkMarkPath = "M20 6 9 17l-5-5";

test.describe("sharing a lesson from its pages", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test.afterEach(async () => {
    await closeStudents();
  });

  test("opens a dialog with the join link of the lesson: the page origin, the class, the lesson and a key", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createActionsSetup(request, apiURL);
    const lesson = setup.lessons[0];
    await openLessonPage(page, baseURL!, lesson);
    await expect(shareModal(page)).toHaveCount(0);
    await openMenu(page, lesson.sessionId);

    await copyItem(page).click();

    await expect(shareModal(page)).toBeVisible();
    await expect(shareModal(page).getByText("Invite Student")).toBeVisible();
    await expect(shareModal(page).getByText("Share Link")).toBeVisible();
    await expect(linkInput(page)).toHaveValue(
      joinLink(new URL(baseURL!).origin, lesson),
    );
    await expect(linkInput(page)).toHaveAttribute("readonly", "");
    // the menu is closed and stays on the page
    await expect(copyItem(page)).toHaveCount(0);
    expect(new URL(page.url()).pathname).toBe(pagePath(lesson, "detail"));
    await expect(modal(page)).toHaveCount(0);
  });

  test("gives the same link as the share button of the lesson list", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createActionsSetup(request, apiURL);
    const lesson = setup.lessons[0];
    await page.goto(`${baseURL}/class/${setup.classId}/session`);
    const list = await SessionListPageModel.create(page);
    const listLink = await list.getSessionLink(lesson.sessionId);
    await openLessonPage(page, baseURL!, lesson);

    await openShare(page, lesson.sessionId);

    expect(listLink).toMatch(joinLink(new URL(baseURL!).origin, lesson));
    await expect(linkInput(page)).toHaveValue(listLink);
  });

  test("tells students of an anonymous lesson that anyone with the link can join", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createActionsSetup(request, apiURL, [
      { isAnonymous: true },
    ]);
    const lesson = setup.lessons[0];
    await openLessonPage(page, baseURL!, lesson);

    await openShare(page, lesson.sessionId);

    await expect(shareModal(page).getByText(anonymousInfo)).toBeVisible();
    await expect(shareModal(page).getByText(privateInfo)).toHaveCount(0);
  });

  test("tells students of a private lesson that they will need to log in", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createActionsSetup(request, apiURL, [
      { isAnonymous: false },
    ]);
    const lesson = setup.lessons[0];
    await openLessonPage(page, baseURL!, lesson);

    await openShare(page, lesson.sessionId);

    await expect(shareModal(page).getByText(privateInfo)).toBeVisible();
    await expect(shareModal(page).getByText(anonymousInfo)).toHaveCount(0);
  });

  test("shows no link to the lesson details in the text although the page prepares one (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createActionsSetup(request, apiURL, [
      { isAnonymous: false },
    ]);
    const lesson = setup.lessons[0];
    await openLessonPage(page, baseURL!, lesson);

    await openShare(page, lesson.sessionId);

    await expect(shareModal(page).getByText(privateInfo)).toBeVisible();
    await expect(shareModal(page).getByRole("link")).toHaveCount(0);
    await expect(
      shareModal(page).locator(`a[href$="${pagePath(lesson, "detail")}"]`),
    ).toHaveCount(0);
  });

  // the detail page is covered by the first test
  for (const which of lessonPages.filter((name) => name !== "detail")) {
    test(`opens the same dialog with the link of the lesson on the ${which} page`, async ({
      page,
      baseURL,
      request,
      apiURL,
    }) => {
      const setup = await createActionsSetup(request, apiURL);
      const lesson = setup.lessons[0];
      await openLessonPage(page, baseURL!, lesson, which);

      await openShare(page, lesson.sessionId);

      await expect(shareModal(page).getByText("Invite Student")).toBeVisible();
      await expect(shareModal(page).getByText("Share Link")).toBeVisible();
      await expect(linkInput(page)).toHaveValue(
        joinLink(new URL(baseURL!).origin, lesson),
      );
    });
  }

  test("puts the link on the clipboard with the copy button", async ({
    page,
    baseURL,
    context,
    request,
    apiURL,
  }) => {
    const setup = await createActionsSetup(request, apiURL);
    const lesson = setup.lessons[0];
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await openLessonPage(page, baseURL!, lesson);
    await openShare(page, lesson.sessionId);
    const link = await linkInput(page).inputValue();
    await page.evaluate(() => navigator.clipboard.writeText("before"));
    await expect(
      shareModal(page).getByTestId("copy-button").locator("path").first(),
    ).not.toHaveAttribute("d", checkMarkPath);

    await shareModal(page).getByTestId("copy-button").click();

    await expect
      .poll(() => page.evaluate(() => navigator.clipboard.readText()))
      .toBe(link);
    // the icon of the button turns into a check mark
    await expect(
      shareModal(page).getByTestId("copy-button").locator("path"),
    ).toHaveAttribute("d", checkMarkPath);
  });

  test("closes with its close button and with Escape, and shows the link again when it is opened again", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createActionsSetup(request, apiURL);
    const lesson = setup.lessons[0];
    await openLessonPage(page, baseURL!, lesson);
    await openShare(page, lesson.sessionId);
    const link = await linkInput(page).inputValue();

    await shareClose(page).click();
    await expect(shareModal(page)).toBeHidden();
    await expect(trigger(page, lesson.sessionId)).toBeVisible();

    await openShare(page, lesson.sessionId);
    await expect(linkInput(page)).toHaveValue(link);
    await page.keyboard.press("Escape");
    await expect(shareModal(page)).toBeHidden();

    await openShare(page, lesson.sessionId);
    await expect(linkInput(page)).toHaveValue(link);
    expect(new URL(page.url()).pathname).toBe(pagePath(lesson, "detail"));
    // the delete question is still reachable afterwards
    await page.keyboard.press("Escape");
    await expect(shareModal(page)).toBeHidden();
    await askToDelete(page, lesson.sessionId);
  });

  test("lets an anonymous student who opens the link join the lesson", async ({
    browser,
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createActionsSetup(request, apiURL, [
      { isAnonymous: true },
    ]);
    const lesson = setup.lessons[0];
    await openLessonPage(page, baseURL!, lesson);
    await openShare(page, lesson.sessionId);
    const link = await linkInput(page).inputValue();

    const student = await joinAsStudent(
      browser,
      {
        classId: lesson.classId,
        sessionId: lesson.sessionId,
        taskIds: lesson.taskIds,
        link,
      },
      { stub: true, waitForApp: false },
    );

    expect(new URL(student.url()).pathname).toMatch(
      new RegExp(
        `^/class/${lesson.classId}/session/${lesson.sessionId}/task/${lesson.taskIds[0]}/solve`,
      ),
    );
  });

  test("leads a student who is not signed in and opens the link of a private lesson to the student login with the same key", async ({
    browser,
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createActionsSetup(request, apiURL, [
      { isAnonymous: false },
    ]);
    const lesson = setup.lessons[0];
    await openLessonPage(page, baseURL!, lesson);
    await openShare(page, lesson.sessionId);
    const link = await linkInput(page).inputValue();
    const key = new URL(link).searchParams.get("key");
    const context = await browser.newContext();

    try {
      const student = await context.newPage();
      await student.goto(link);

      await student.waitForURL((url) => url.pathname.startsWith("/login"));
      const url = new URL(student.url());
      expect(url.pathname).toBe("/login/student");
      expect(url.searchParams.get("classId")).toBe(String(lesson.classId));
      expect(url.searchParams.get("sessionId")).toBe(String(lesson.sessionId));
      expect(url.searchParams.get("key")).toBe(key);
    } finally {
      await context.close();
    }
  });
});
