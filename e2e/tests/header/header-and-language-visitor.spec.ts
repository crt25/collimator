import { expect, test } from "../../helpers";
import {
  imprintPath,
  languageTrigger,
  openPage,
  signInButton,
  userMenu,
} from "./header-and-language-helpers";

test.describe("the header of a visitor who is not signed in", () => {
  test("shows a sign-in link and no user menu", async ({ page, baseURL }) => {
    await openPage(page, baseURL!, imprintPath);

    await expect(signInButton(page)).toBeVisible();
    await expect(signInButton(page)).toHaveText("Sign In");
    await expect(userMenu(page)).toHaveCount(0);
  });

  test("leads from the sign-in link to the login page", async ({
    page,
    baseURL,
  }) => {
    await openPage(page, baseURL!, imprintPath);

    await signInButton(page).click();

    await page.waitForURL(`${baseURL}/login`);
    await expect(page.getByTestId("signin-button")).toBeVisible();
  });

  test("leaves out the sign-in link on the login page but keeps the language chooser", async ({
    page,
    baseURL,
  }) => {
    await page.goto(`${baseURL}/login`);

    await expect(page.getByTestId("signin-button")).toBeVisible();
    await expect(languageTrigger(page, "English")).toBeVisible();
    await expect(signInButton(page)).toHaveCount(0);
    await expect(userMenu(page)).toHaveCount(0);
  });
});
