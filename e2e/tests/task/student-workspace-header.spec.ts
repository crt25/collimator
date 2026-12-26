import { Page } from "@playwright/test";
import { expect, test } from "../../helpers";
import { ADMIN_USER_NAME } from "../../setup/seeding/user";
import {
  closeStudents,
  failSubmissions,
  getLesson,
  openAsAdmin,
  pushFromApp,
} from "./solve-submit-helpers";
import { chooseFrench, joinWithStub } from "./solve-load-helpers";
import {
  chooseEnglish,
  header,
  studentLabel,
} from "./student-workspace-helpers";

const englishLabel = /^Student: (\S+)-(\d+)$/;
const frenchLabel = /^Élève : (\S+)-(\d+)$/;

const label = async (page: Page): Promise<string> => {
  await expect(studentLabel(page)).toHaveText(/\S-\d+$/);

  return (await studentLabel(page).textContent())!.trim();
};

test.describe("student header of the solve page", () => {
  test.afterEach(async () => {
    await closeStudents();
  });

  test("names an anonymous student by an animal and a number, also after a reload", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinWithStub(browser, lesson);

    const nickname = await label(page);
    expect(nickname).toMatch(englishLabel);

    await page.reload();

    expect(await label(page)).toBe(nickname);
  });

  test("shows the nickname in the language of the page, with the same number", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinWithStub(browser, lesson);
    const english = await label(page);

    await chooseFrench(page);

    await expect(studentLabel(page)).toHaveText(frenchLabel);
    const french = await label(page);
    expect(french.match(frenchLabel)![2]).toBe(english.match(englishLabel)![2]);

    await chooseEnglish(page);

    await expect(studentLabel(page)).toHaveText(english);
  });

  test("gives two students of the same lesson different nicknames", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const first = await joinWithStub(browser, lesson);
    const second = await joinWithStub(browser, lesson);

    // consecutive students, so the animal differs whatever the numbers are
    expect(await label(second)).not.toBe(await label(first));
  });

  test("offers an anonymous student the language chooser, but no sign-in and no user menu", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinWithStub(browser, lesson);

    await expect(
      header(page).getByRole("button", { name: "English" }),
    ).toBeVisible();
    await expect(page.getByTestId("sign-in-button")).toHaveCount(0);
    await expect(page.getByTestId("user-menu")).toHaveCount(0);
  });

  test("offers a signed-in student the user menu with a sign out link instead of a sign-in link", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinWithStub(browser, lesson);
    const nickname = await label(page);
    // fast mode has no identity provider: the student is signed in as far as
    // the page can tell by the kept sign-in, which no longer says anonymous
    await page.evaluate(() => {
      const state = JSON.parse(
        window.localStorage.getItem("authenticationState")!,
      );
      state.isAnonymous = false;
      window.localStorage.setItem("authenticationState", JSON.stringify(state));
    });

    await page.reload();

    await expect(page.getByTestId("user-menu")).toBeVisible();
    await expect(page.getByTestId("sign-in-button")).toHaveCount(0);
    expect(await label(page)).toBe(nickname);

    await page.getByTestId("user-menu").click();

    await expect(
      page.getByRole("menuitem", { name: "Sign Out" }),
    ).toHaveAttribute("href", "/logout");
  });

  test("switches the language of the page with the language chooser", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinWithStub(browser, lesson);
    await expect(
      page.getByRole("button", { name: "Submit Solution" }),
    ).toBeVisible();

    await chooseFrench(page);

    await expect(
      page.getByRole("button", { name: "Soumettre la solution" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Submit Solution" }),
    ).toHaveCount(0);

    await chooseEnglish(page);

    await expect(
      page.getByRole("button", { name: "Submit Solution" }),
    ).toBeVisible();
  });

  test("puts the save warning before the submit button and the language chooser in the header menu", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinWithStub(browser, lesson);
    await failSubmissions(page, lesson, 500);

    await pushFromApp(page, { method: "postTaskSolution", content: "work" });

    await expect(page.getByTestId("save-error-message").first()).toBeVisible();
    const items = await header(page)
      .locator("menu")
      .evaluate((menu) =>
        Array.from(menu.children).map(
          (item) =>
            item.getAttribute("data-testid") ??
            item.querySelector("[data-testid]")?.getAttribute("data-testid") ??
            (item.textContent?.trim() || "empty"),
        ),
      );

    expect(items.filter((item) => item !== "empty")).toEqual([
      "save-error-message",
      "submit-solution-button",
      "English",
    ]);
  });

  test("starts the header menu with an empty list item (known quirk)", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinWithStub(browser, lesson);
    await expect(page.getByTestId("submit-solution-button")).toBeVisible();

    const first = header(page).locator("menu > *").first();

    await expect(first).toHaveJSProperty("tagName", "LI");
    await expect(first).toBeEmpty();
  });
});

test.describe("student header for an admin on the solve page", () => {
  test("shows the user menu with a sign out link instead of a sign-in link", async ({
    browser,
    baseURL,
    page,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    await openAsAdmin(page, baseURL!, lesson, true);

    await expect(page.getByTestId("user-menu")).toBeVisible();
    await expect(page.getByTestId("sign-in-button")).toHaveCount(0);

    await page.getByTestId("user-menu").click();

    await expect(
      page.getByRole("menuitem", { name: "Sign Out" }),
    ).toHaveAttribute("href", "/logout");
  });

  test("shows the student label without a name to an admin (known quirk)", async ({
    browser,
    baseURL,
    page,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    await openAsAdmin(page, baseURL!, lesson, true);

    await expect(studentLabel(page)).toHaveText(/^Student:\s*$/);
  });

  test("opens the start page from the name in the user menu", async ({
    browser,
    baseURL,
    page,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    await openAsAdmin(page, baseURL!, lesson, true);

    await page.getByTestId("user-menu").click();
    await expect(page.getByTestId("current-username")).toHaveText(
      ADMIN_USER_NAME,
    );
    await page.getByTestId("current-username").click();

    await page.waitForURL((url) => url.pathname === "/");
  });
});
