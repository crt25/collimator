import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  authenticationKey,
  chooseFrench,
  languageItems,
  languageTrigger,
  localizationKey,
  openPage,
  signOutItem,
  storedValue,
  userMenu,
} from "./header-and-language-helpers";

test.describe("the language chooser", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("names English in a browser of English, with the English texts", async ({
    page,
    baseURL,
  }) => {
    await openPage(page, baseURL!, "/");

    await expect(page).toHaveTitle("ClassMosaic - Admin Dashboard");
    await userMenu(page).click();
    await expect(signOutItem(page)).toBeVisible();
  });

  test("offers only the other language", async ({ page, baseURL }) => {
    await openPage(page, baseURL!, "/");

    await languageTrigger(page, "English").click();

    await expect(languageItems(page)).toHaveText(["Français"]);
  });

  test("switches the header and the title at once when French is chosen", async ({
    page,
    baseURL,
  }) => {
    await openPage(page, baseURL!, "/");

    await chooseFrench(page);

    await expect(page).toHaveTitle(
      "ClassMosaic - Tableau de bord administrateur",
    );
    await userMenu(page).click();
    await expect(signOutItem(page, "Se déconnecter")).toBeVisible();
  });

  test("offers English after French, and switches back when it is chosen", async ({
    page,
    baseURL,
  }) => {
    await openPage(page, baseURL!, "/");
    await chooseFrench(page);

    await languageTrigger(page, "Français").click();
    await expect(languageItems(page)).toHaveText(["English"]);
    await page.getByRole("menuitem", { name: "English" }).click();

    await expect(languageTrigger(page, "English")).toBeVisible();
    await expect(page).toHaveTitle("ClassMosaic - Admin Dashboard");
  });

  test("stores the choice, which is still there after a reload", async ({
    page,
    baseURL,
  }) => {
    await openPage(page, baseURL!, "/");
    await chooseFrench(page);
    expect(await storedValue(page, localizationKey)).toEqual({ locale: "fr" });

    await page.reload();

    await expect(languageTrigger(page, "Français")).toBeVisible();
    await expect(page).toHaveTitle(
      "ClassMosaic - Tableau de bord administrateur",
    );
  });

  test("keeps the choice on the next page of the app", async ({
    page,
    baseURL,
  }) => {
    await openPage(page, baseURL!, "/");
    await chooseFrench(page);

    await page.goto(`${baseURL}/class`);

    await expect(languageTrigger(page, "Français")).toBeVisible();
    await expect(page).toHaveTitle("ClassMosaic - Gestion des classes");
  });

  test("changes neither the page nor the stored login", async ({
    page,
    baseURL,
  }) => {
    await openPage(page, baseURL!, "/class");
    const stored = await storedValue(page, authenticationKey);

    await chooseFrench(page);

    await expect(page).toHaveURL(`${baseURL}/class`);
    await expect(userMenu(page)).toBeVisible();
    expect(await storedValue(page, authenticationKey)).toEqual(stored);
  });

  test("reaches a second page of the same browser without a reload", async ({
    page,
    context,
    baseURL,
  }) => {
    await openPage(page, baseURL!, "/");
    const second = await context.newPage();
    await openPage(second, baseURL!, "/class");

    await chooseFrench(page);

    await expect(languageTrigger(second, "Français")).toBeVisible();
    await expect(second).toHaveTitle("ClassMosaic - Gestion des classes");
  });
});
