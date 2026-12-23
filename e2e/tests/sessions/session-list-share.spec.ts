import { Locator, Page } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  actAsOtherTeacher,
  anonymousInfo,
  cannotShareTitle,
  createListSetup,
  detailPath,
  listPath,
  openList,
  privateInfo,
  rowOf,
  shareButton,
  shareModal,
  titleCells,
  unique,
} from "./session-list-helpers";

const linkInput = (page: Page): Locator => shareModal(page).locator("input");

const escapePattern = (text: string): string =>
  text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

test.describe("/class/{id}/session share dialog", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("opens a dialog with the join link of the lesson: the page origin, the class, the lesson and a key", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createListSetup(request, apiURL, [
      { title: unique("share lesson") },
    ]);
    const lesson = setup.lessons[0];
    await openList(page, baseURL!, setup.classId);
    await expect(shareModal(page)).toHaveCount(0);

    await shareButton(page, lesson.sessionId).click();

    await expect(shareModal(page)).toBeVisible();
    await expect(shareModal(page).getByText("Invite Student")).toBeVisible();
    await expect(shareModal(page).getByText("Share Link")).toBeVisible();
    await expect(linkInput(page)).toHaveValue(
      new RegExp(
        `^${escapePattern(new URL(baseURL!).origin)}/class/${setup.classId}/session/${lesson.sessionId}/join\\?key=[^&\\s]+$`,
      ),
    );
  });

  test("tells students of a private lesson to log in and of an anonymous lesson that anyone with the link can join", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createListSetup(request, apiURL, [
      { title: unique("private share lesson"), isAnonymous: false },
      { title: unique("anonymous share lesson"), isAnonymous: true },
    ]);
    const [privateLesson, anonymousLesson] = setup.lessons;
    await openList(page, baseURL!, setup.classId);

    await shareButton(page, privateLesson.sessionId).click();
    await expect(shareModal(page).getByText(privateInfo)).toBeVisible();
    await expect(shareModal(page).getByText(anonymousInfo)).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(shareModal(page)).toBeHidden();

    await shareButton(page, anonymousLesson.sessionId).click();
    await expect(shareModal(page).getByText(anonymousInfo)).toBeVisible();
    await expect(shareModal(page).getByText(privateInfo)).toHaveCount(0);
  });

  test("shows no link to the lesson in the dialog although the page prepares one (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createListSetup(request, apiURL, [
      { title: unique("no link lesson"), isAnonymous: false },
    ]);
    const lesson = setup.lessons[0];
    await openList(page, baseURL!, setup.classId);

    await shareButton(page, lesson.sessionId).click();

    // the texts of the dialog carry no marker for the link which the page
    // passes in for the word "Lesson", so the text shows plain
    await expect(shareModal(page).getByText(privateInfo)).toBeVisible();
    await expect(shareModal(page).getByRole("link")).toHaveCount(0);
    await expect(
      shareModal(page).locator(
        `a[href$="${detailPath(setup.classId, lesson.sessionId)}"]`,
      ),
    ).toHaveCount(0);
  });

  test("stays on the list when Share is clicked", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createListSetup(request, apiURL, [
      { title: unique("stay lesson") },
    ]);
    const lesson = setup.lessons[0];
    await openList(page, baseURL!, setup.classId);

    await shareButton(page, lesson.sessionId).click();

    await expect(shareModal(page)).toBeVisible();
    expect(new URL(page.url()).pathname).toBe(listPath(setup.classId));
    await page.keyboard.press("Escape");
    await expect(shareModal(page)).toBeHidden();
    expect(new URL(page.url()).pathname).toBe(listPath(setup.classId));
    await expect(titleCells(page)).toHaveText([lesson.title]);
  });

  test("shows the link and the text of the second lesson, not of the first, when Share is clicked on another row", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createListSetup(request, apiURL, [
      { title: unique("first share lesson"), isAnonymous: false },
      { title: unique("second share lesson"), isAnonymous: true },
    ]);
    const [first, second] = setup.lessons;
    await openList(page, baseURL!, setup.classId);

    await shareButton(page, first.sessionId).click();
    await expect(linkInput(page)).toHaveValue(
      new RegExp(`/session/${first.sessionId}/join\\?key=`),
    );
    await page.keyboard.press("Escape");
    await expect(shareModal(page)).toBeHidden();

    await shareButton(page, second.sessionId).click();

    await expect(linkInput(page)).toHaveValue(
      new RegExp(`/session/${second.sessionId}/join\\?key=`),
    );
    await expect(shareModal(page).getByText(anonymousInfo)).toBeVisible();
    await expect(shareModal(page).getByText(privateInfo)).toHaveCount(0);
  });

  test("puts the link on the clipboard with the copy button", async ({
    page,
    baseURL,
    context,
    request,
    apiURL,
  }) => {
    const setup = await createListSetup(request, apiURL, [
      { title: unique("clipboard lesson") },
    ]);
    const lesson = setup.lessons[0];
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await openList(page, baseURL!, setup.classId);
    await shareButton(page, lesson.sessionId).click();
    await expect(linkInput(page)).toHaveValue(/\/join\?key=/);
    const link = await linkInput(page).inputValue();

    await shareModal(page).getByTestId("copy-button").click();

    await expect
      .poll(() => page.evaluate(() => navigator.clipboard.readText()))
      .toBe(link);
  });

  test("closes with its close button and with Escape and leaves the list as it was", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createListSetup(request, apiURL, [
      { title: unique("closing lesson a") },
      { title: unique("closing lesson b") },
    ]);
    const titles = setup.lessons.map((lesson) => lesson.title);
    await openList(page, baseURL!, setup.classId);
    await expect(titleCells(page)).toHaveText(titles);

    await shareButton(page, setup.lessons[0].sessionId).click();
    await expect(shareModal(page)).toBeVisible();
    await shareModal(page).locator('[data-part="close-trigger"]').click();
    await expect(shareModal(page)).toBeHidden();
    await expect(titleCells(page)).toHaveText(titles);

    await shareButton(page, setup.lessons[0].sessionId).click();
    await expect(shareModal(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(shareModal(page)).toBeHidden();
    await expect(titleCells(page)).toHaveText(titles);
    expect(new URL(page.url()).pathname).toBe(listPath(setup.classId));
  });

  test("puts the same key in the link of every row and after loading the page again", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createListSetup(request, apiURL, [
      { title: unique("key lesson a") },
      { title: unique("key lesson b") },
    ]);
    const keyOf = async (sessionId: number): Promise<string> => {
      await shareButton(page, sessionId).click();
      await expect(linkInput(page)).toHaveValue(
        new RegExp(`/session/${sessionId}/join\\?key=`),
      );
      const key = new URL(await linkInput(page).inputValue()).searchParams.get(
        "key",
      );
      await page.keyboard.press("Escape");
      await expect(shareModal(page)).toBeHidden();

      return key ?? "";
    };
    await openList(page, baseURL!, setup.classId);

    const first = await keyOf(setup.lessons[0].sessionId);
    const second = await keyOf(setup.lessons[1].sessionId);
    await openList(page, baseURL!, setup.classId);
    const again = await keyOf(setup.lessons[0].sessionId);

    expect(first).not.toBe("");
    expect(second).toBe(first);
    expect(again).toBe(first);
  });

  test("disables Share with an explanation for a teacher who does not teach the class", async ({
    context,
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createListSetup(request, apiURL, [
      { title: unique("other teacher lesson") },
    ]);
    const lesson = setup.lessons[0];
    await actAsOtherTeacher(context);
    await openList(page, baseURL!, setup.classId);

    const share = rowOf(page, lesson.sessionId).getByRole("button", {
      name: "Share",
    });

    await expect(share).toBeDisabled();
    await expect(share).toHaveAttribute("title", cannotShareTitle);
    await expect(shareButton(page, lesson.sessionId)).toHaveCount(0);
    await expect(shareModal(page)).toHaveCount(0);
  });
});
