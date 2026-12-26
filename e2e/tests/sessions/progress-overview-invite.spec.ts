import { Page } from "@playwright/test";
import { test } from "../../helpers";
import { useAdminUser } from "../../authentication-helpers";
import { expectKnownDefect } from "../task/task-form-fields-helpers";
import { adminUser } from "../../setup/seeding/user";
import { seedStateOnce, storedStateWith } from "../auth/access-control-helpers";
import {
  anonymousInfo,
  linkInput,
  privateInfo,
  shareClose,
  shareModal,
} from "./session-actions-helpers";
import {
  chooseFrench,
  expect,
  freshLesson,
  inviteButton,
  makeLesson,
  openProgress,
  progressList,
} from "./progress-overview-helpers";

/**
 * Clicks the button until the dialog shows: a click which comes right after the
 * dialog was closed is sometimes taken for nothing (seen, not reliably repeatable).
 */
const reopen = (page: Page): Promise<void> =>
  expect(async () => {
    if ((await shareModal(page).count()) === 0) {
      await inviteButton(page).click();
    }
    await expect(shareModal(page)).toBeVisible({ timeout: 1500 });
  }).toPass();

const disabledTitle = "You can only share lessons belonging to your classes.";

test.describe("/class/{id}/session/{id}/progress: inviting students", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("opens a dialog with the join link of an anonymous lesson", async ({
    browser,
    baseURL,
    page,
    request,
    apiURL,
  }) => {
    const lesson = await freshLesson(browser, baseURL!, request, apiURL);
    await openProgress(page, baseURL!, lesson);
    await expect(shareModal(page)).toHaveCount(0);

    await inviteButton(page).click();

    await expect(shareModal(page)).toBeVisible();
    await expect(shareModal(page).getByText("Invite Student")).toBeVisible();
    await expect(shareModal(page).getByText("Share Link")).toBeVisible();
    await expect(linkInput(page)).toHaveValue(lesson.link);
    await expect(linkInput(page)).toHaveAttribute("readonly", "");
    await expect(shareModal(page).getByText(anonymousInfo)).toBeVisible();
    await expect(shareModal(page).getByText(privateInfo)).toHaveCount(0);
  });

  test("opens a dialog with the join link of a lesson which is not anonymous, and says that students log in", async ({
    browser,
    baseURL,
    page,
    request,
    apiURL,
  }) => {
    const lesson = await freshLesson(browser, baseURL!, request, apiURL, {
      isAnonymous: false,
    });
    await openProgress(page, baseURL!, lesson);

    await inviteButton(page).click();

    await expect(shareModal(page)).toBeVisible();
    await expect(linkInput(page)).toHaveValue(lesson.link);
    await expect(shareModal(page).getByText(privateInfo)).toBeVisible();
    await expect(shareModal(page).getByText(anonymousInfo)).toHaveCount(0);
  });

  test("closes with its close button and with Escape, and shows the same link when opened again", async ({
    browser,
    baseURL,
    page,
    request,
    apiURL,
  }) => {
    const lesson = await freshLesson(browser, baseURL!, request, apiURL);
    await openProgress(page, baseURL!, lesson);
    await inviteButton(page).click();
    await expect(linkInput(page)).toHaveValue(lesson.link);

    await shareClose(page).click();
    await expect(shareModal(page)).toBeHidden();

    await reopen(page);
    await expect(linkInput(page)).toHaveValue(lesson.link);

    await page.keyboard.press("Escape");
    await expect(shareModal(page)).toBeHidden();

    await reopen(page);
    await expect(linkInput(page)).toHaveValue(lesson.link);
  });

  test("puts the link on the clipboard with the copy button", async ({
    browser,
    baseURL,
    context,
    page,
    request,
    apiURL,
  }) => {
    const lesson = await freshLesson(browser, baseURL!, request, apiURL);
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await openProgress(page, baseURL!, lesson);
    await inviteButton(page).click();
    await expect(linkInput(page)).toHaveValue(lesson.link);
    await page.evaluate(() => navigator.clipboard.writeText("before"));

    await shareModal(page).getByTestId("copy-button").click();

    await expect
      .poll(() => page.evaluate(() => navigator.clipboard.readText()))
      .toBe(lesson.link);
  });
});

test.describe("/class/{id}/session/{id}/progress: inviting students as a teacher", () => {
  test("disables the invite button, with a title which says why, for a teacher who does not own the class", async ({
    context,
    baseURL,
    page,
    request,
    apiURL,
  }) => {
    await seedStateOnce(
      context,
      storedStateWith({ role: "TEACHER", userId: adminUser.id + 1000 }),
    );
    const lesson = await makeLesson(request, apiURL, { isAnonymous: true });

    await page.goto(
      `${baseURL}/class/${lesson.classId}/session/${lesson.sessionId}/progress`,
    );

    await expect(progressList(page)).toBeVisible();
    await expect(inviteButton(page)).toBeDisabled();
    await expect(inviteButton(page)).toHaveAttribute("title", disabledTitle);
    await expect(shareModal(page)).toHaveCount(0);
  });

  test("lets a teacher who owns the class invite students", async ({
    browser,
    context,
    baseURL,
    page,
    request,
    apiURL,
  }) => {
    const lesson = await freshLesson(browser, baseURL!, request, apiURL);
    await seedStateOnce(context, storedStateWith({ role: "TEACHER" }));
    await page.goto(
      `${baseURL}/class/${lesson.classId}/session/${lesson.sessionId}/progress`,
    );
    await expect(progressList(page)).toBeVisible();

    await expect(inviteButton(page)).toBeEnabled();
    await inviteButton(page).click();

    await expect(shareModal(page)).toBeVisible();
    await expect(linkInput(page)).toHaveValue(lesson.link);
  });

  test("shows the title of the disabled button in French as English, because the compiled French messages hold the English text (known defect)", async ({
    context,
    baseURL,
    page,
    request,
    apiURL,
  }) => {
    await seedStateOnce(
      context,
      storedStateWith({ role: "TEACHER", userId: adminUser.id + 1000 }),
    );
    const lesson = await makeLesson(request, apiURL, { isAnonymous: true });
    await page.goto(
      `${baseURL}/class/${lesson.classId}/session/${lesson.sessionId}/progress`,
    );
    await expect(progressList(page)).toBeVisible();

    await chooseFrench(page);

    await expect(
      page.getByRole("button", { name: "Invite Student" }),
    ).toBeDisabled();
    await expect(inviteButton(page)).toHaveAttribute("title", disabledTitle);
    await expectKnownDefect(
      expect(inviteButton(page)).toHaveAttribute(
        "title",
        "Vous ne pouvez partager que les leçons appartenant à vos classes.",
        { timeout: 1000 },
      ),
    );
  });
});
