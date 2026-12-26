import { expect, test } from "../../helpers";
import { JoinAnonymousSessionPageModel } from "../sessions/join-anonymous-session-page-model";
import {
  closeStudents,
  getLesson,
  joinAsStudent,
} from "../task/solve-submit-helpers";
import {
  chooseFrench,
  languageTrigger,
  signInButton,
  userMenu,
} from "./header-and-language-helpers";

test.describe("the header of an anonymous student", () => {
  test.afterEach(closeStudents);

  test("on the join page shows the language chooser and neither a sign-in link nor a user menu", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const context = await browser.newContext();
    const page = await context.newPage();
    try {
      await page.goto(lesson.link);
      await JoinAnonymousSessionPageModel.create(page);

      await expect(languageTrigger(page, "English")).toBeVisible();
      await expect(signInButton(page)).toHaveCount(0);
      await expect(userMenu(page)).toHaveCount(0);
    } finally {
      await context.close();
    }
  });

  test("on the solve page has the same header menu, and the student label follows the language", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinAsStudent(browser, lesson, { waitForApp: false });
    await expect(page.getByText(/^Student: /)).toBeVisible();
    await expect(signInButton(page)).toHaveCount(0);
    await expect(userMenu(page)).toHaveCount(0);

    await chooseFrench(page);

    await expect(page.getByText(/^Élève : /)).toBeVisible();
    await expect(page.getByText(/^Student: /)).toHaveCount(0);
    await expect(languageTrigger(page, "Français")).toBeVisible();
    await expect(signInButton(page)).toHaveCount(0);
    await expect(userMenu(page)).toHaveCount(0);
  });
});
