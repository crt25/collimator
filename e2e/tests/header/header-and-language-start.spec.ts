import { expect, test } from "../../helpers";
import {
  imprintPath,
  localizationKey,
  openPage,
  reportLanguages,
  seedOnce,
  signInButton,
  watchReports,
} from "./header-and-language-helpers";

test.describe("the language at start", () => {
  test.describe("of a browser in French", () => {
    test.use({ locale: "fr-CH" });

    test("is French", async ({ page, baseURL }) => {
      await openPage(page, baseURL!, imprintPath, "Français");

      await expect(signInButton(page)).toHaveText("Se connecter");
    });

    test("is the stored choice, when there is one", async ({
      page,
      baseURL,
    }) => {
      await seedOnce(page, { [localizationKey]: '{"locale":"en"}' });

      await openPage(page, baseURL!, imprintPath, "English");

      await expect(signInButton(page)).toHaveText("Sign In");
    });
  });

  test.describe("of a browser in German", () => {
    test.use({ locale: "de-DE" });

    test("is English", async ({ page, baseURL }) => {
      await openPage(page, baseURL!, imprintPath, "English");

      await expect(signInButton(page)).toHaveText("Sign In");
    });
  });

  test("is the first language of the list which the app has", async ({
    page,
    baseURL,
  }) => {
    await reportLanguages(page, ["de-DE", "fr-FR", "en-US"]);

    await openPage(page, baseURL!, imprintPath, "Français");

    await expect(signInButton(page)).toHaveText("Se connecter");
  });

  test("is English when English comes before French in the list", async ({
    page,
    baseURL,
  }) => {
    await reportLanguages(page, ["en-GB", "fr"]);

    await openPage(page, baseURL!, imprintPath, "English");

    await expect(signInButton(page)).toHaveText("Sign In");
  });
});

test.describe("a stored language which the app cannot use", () => {
  test("is a language it does not offer: shows the error text instead of the page (known quirk?)", async ({
    page,
    baseURL,
  }) => {
    await seedOnce(page, { [localizationKey]: '{"locale":"de"}' });

    await page.goto(`${baseURL}${imprintPath}`);

    await expect(
      page.getByText("Application error: a client-side exception has occurred"),
    ).toBeVisible();
    await expect(signInButton(page)).toHaveCount(0);
  });

  test("is not JSON: shows the error text instead of the page (known quirk?)", async ({
    page,
    baseURL,
  }) => {
    await seedOnce(page, { [localizationKey]: "{" });

    await page.goto(`${baseURL}${imprintPath}`);

    await expect(
      page.getByText("Application error: a client-side exception has occurred"),
    ).toBeVisible();
    await expect(signInButton(page)).toHaveCount(0);
  });
});

test.describe("a stored French on a page which the server draws", () => {
  test("ends in French, with a hydration error reported (known quirk?)", async ({
    page,
    baseURL,
  }) => {
    const reports = watchReports(page);
    await seedOnce(page, { [localizationKey]: '{"locale":"fr"}' });

    await openPage(page, baseURL!, imprintPath, "Français");

    await expect(signInButton(page)).toHaveText("Se connecter");
    expect(reports.pageErrors.join("\n")).toContain(
      "Minified React error #418",
    );
  });
});
