import { Page } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  chooseFrench,
  crashPage,
  languageButton,
  loginHeadingText,
  localizationKey,
  openLogin,
  reportLanguages,
  seedOnce,
  storedValue,
  watchDocumentLoads,
  watchReports,
} from "./app-shell-helpers";

test.describe("the language at start", () => {
  test.describe("of a browser in French", () => {
    test.use({ locale: "fr-FR" });

    test("is French", async ({ page, baseURL }) => {
      await openLogin(page, baseURL!);

      await expect(languageButton(page, "Français")).toBeVisible();
      await expect(loginHeadingText(page, "fr")).toBeVisible();
      await expect(loginHeadingText(page, "en")).toHaveCount(0);
    });

    test("is the stored choice, when there is one", async ({
      page,
      baseURL,
    }) => {
      await seedOnce(page, { [localizationKey]: '{"locale":"en"}' });
      await openLogin(page, baseURL!);

      await expect(languageButton(page, "English")).toBeVisible();
      await expect(loginHeadingText(page, "en")).toBeVisible();
    });
  });

  test.describe("of a browser in German", () => {
    test.use({ locale: "de-DE" });

    test("is English", async ({ page, baseURL }) => {
      await openLogin(page, baseURL!);

      await expect(languageButton(page, "English")).toBeVisible();
      await expect(loginHeadingText(page, "en")).toBeVisible();
    });
  });

  test("is the first language of the list which the app has, not the first of the list", async ({
    page,
    baseURL,
  }) => {
    await reportLanguages(page, ["de-DE", "fr-CA", "en-US"]);
    await openLogin(page, baseURL!);

    await expect(languageButton(page, "Français")).toBeVisible();
    await expect(loginHeadingText(page, "fr")).toBeVisible();
  });
});

test.describe("choosing a language", () => {
  test("changes the texts at once, without loading the page again, and stores the choice", async ({
    page,
    baseURL,
  }) => {
    await openLogin(page, baseURL!);
    const loads = watchDocumentLoads(page);
    const address = page.url();

    await chooseFrench(page);

    await expect(loginHeadingText(page, "fr")).toBeVisible();
    await expect(loginHeadingText(page, "en")).toHaveCount(0);
    expect(page.url()).toBe(address);
    expect(loads.count()).toBe(0);
    expect(await storedValue(page, localizationKey)).toEqual({ locale: "fr" });
  });

  test("is kept after the page is loaded again", async ({ page, baseURL }) => {
    await openLogin(page, baseURL!);
    await chooseFrench(page);

    await page.reload();

    await expect(languageButton(page, "Français")).toBeVisible();
    await expect(loginHeadingText(page, "fr")).toBeVisible();
  });

  test("is kept on the next page of a signed-in user", async ({
    page,
    context,
    baseURL,
  }) => {
    await useAdminUser(context);
    await page.goto(`${baseURL}/class`);
    await chooseFrench(page);

    await page.getByRole("link", { name: "Accueil", exact: true }).click();

    await page.waitForURL(`${baseURL}/`);
    await expect(languageButton(page, "Français")).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Gestion des classes" }),
    ).toHaveCount(0);
  });

  test("reaches a second tab which is open, without loading it again", async ({
    page,
    context,
    baseURL,
  }) => {
    await openLogin(page, baseURL!);
    const second = await context.newPage();
    await openLogin(second, baseURL!);

    await chooseFrench(page);

    await expect(languageButton(second, "Français")).toBeVisible();
    await expect(loginHeadingText(second, "fr")).toBeVisible();
  });
});

test.describe("the language of the document", () => {
  test("is not set on the page element, in English or in French (known quirk?)", async ({
    page,
    baseURL,
  }) => {
    const language = (): Promise<string | null> =>
      page.evaluate(() => document.documentElement.getAttribute("lang"));
    await openLogin(page, baseURL!);
    expect(await language(), "English").toBeNull();

    await chooseFrench(page);

    expect(await language(), "French").toBeNull();
  });
});

test.describe("a language state in storage which the app cannot use", () => {
  const expectCrash = async (page: Page, baseURL: string): Promise<void> => {
    await page.goto(`${baseURL}/login`);

    await expect(crashPage(page)).toBeVisible();
    await expect(page.getByTestId("signin-button")).toHaveCount(0);
  };

  test("is not JSON: shows the error text of the browser app instead of the login page, with a syntax error reported (known quirk?)", async ({
    page,
    baseURL,
  }) => {
    const reports = watchReports(page);
    await seedOnce(page, { [localizationKey]: "{broken" });

    await expectCrash(page, baseURL!);

    expect(reports.consoleErrors.join("\n")).toContain("SyntaxError");
  });

  test("keeps every page of the app down until the stored value is removed by hand (known quirk?)", async ({
    page,
    baseURL,
  }) => {
    await seedOnce(page, { [localizationKey]: "{broken" });
    await expectCrash(page, baseURL!);

    await page.goto(`${baseURL}/impressum`);
    await expect(crashPage(page)).toBeVisible();
    await page.evaluate(
      (key) => window.localStorage.removeItem(key),
      localizationKey,
    );
    await page.goto(`${baseURL}/login`);

    await expect(page.getByTestId("signin-button")).toBeVisible();
    await expect(crashPage(page)).toHaveCount(0);
  });

  test("is a language the app does not offer: shows the error text instead of the login page (known quirk?)", async ({
    page,
    baseURL,
  }) => {
    await seedOnce(page, { [localizationKey]: '{"locale":"de"}' });

    await expectCrash(page, baseURL!);
  });

  test("is the value null: shows the error text instead of the login page (known quirk?)", async ({
    page,
    baseURL,
  }) => {
    const reports = watchReports(page);
    await seedOnce(page, { [localizationKey]: "null" });

    await expectCrash(page, baseURL!);

    expect(reports.consoleErrors.join("\n")).toContain("TypeError");
  });
});
