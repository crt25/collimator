import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { ADMIN_USER_NAME } from "../../setup/seeding/user";
import {
  authenticationKey,
  currentUsername,
  openPage,
  pageHeader,
  signInButton,
  signOutItem,
  storedValue,
  userMenu,
} from "./header-and-language-helpers";

test.describe("the header of a signed-in user", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("shows the logo and the user menu, and no sign-in link", async ({
    page,
    baseURL,
  }) => {
    await openPage(page, baseURL!, "/");

    await expect(userMenu(page)).toBeVisible();
    await expect(signInButton(page)).toHaveCount(0);
    await expect(pageHeader(page).getByText("ClassMosaic")).toBeVisible();
  });

  test("keeps the user menu closed until it is clicked, then shows the name and Sign Out", async ({
    page,
    baseURL,
  }) => {
    await openPage(page, baseURL!, "/");
    await expect(userMenu(page)).toBeVisible();
    await expect(currentUsername(page)).toBeHidden();

    await userMenu(page).click();

    await expect(currentUsername(page)).toBeVisible();
    await expect(currentUsername(page)).toHaveText(ADMIN_USER_NAME);
    await expect(signOutItem(page)).toBeVisible();
    await expect(signOutItem(page)).toHaveAttribute("href", "/logout");
  });

  test("goes to the dashboard and closes the menu when the name is clicked", async ({
    page,
    baseURL,
  }) => {
    await openPage(page, baseURL!, "/class");
    await expect(page).toHaveURL(`${baseURL}/class`);
    await userMenu(page).click();

    await currentUsername(page).click();

    await page.waitForURL(`${baseURL}/`);
    await expect(currentUsername(page)).toBeHidden();
    await expect(page).toHaveTitle("ClassMosaic - Admin Dashboard");
  });

  test("signs the user out and shows the login page when Sign Out is clicked", async ({
    page,
    baseURL,
  }) => {
    await openPage(page, baseURL!, "/");
    await userMenu(page).click();

    await signOutItem(page).click();

    await page.waitForURL(`${baseURL}/login`);
    await expect(signInButton(page)).toHaveCount(0);
    await expect(userMenu(page)).toHaveCount(0);
    await expect
      .poll(() => storedValue(page, authenticationKey))
      .toEqual({ version: "2" });
  });

  test("leads to the login page, with the address to come back to, when a page is opened in the app after Sign Out", async ({
    page,
    baseURL,
  }) => {
    await openPage(page, baseURL!, "/");
    await userMenu(page).click();
    await signOutItem(page).click();
    await page.waitForURL(`${baseURL}/login`);
    await expect
      .poll(() => storedValue(page, authenticationKey))
      .toEqual({ version: "2" });

    // an address typed in would load the document again, which signs in again
    await page.evaluate(() => {
      (
        window as unknown as {
          next: { router: { push: (url: string) => void } };
        }
      ).next.router.push("/class");
    });

    await page.waitForURL(
      (url) =>
        url.pathname === "/login" &&
        url.searchParams.get("redirectUri") !== null,
    );
    expect(new URL(page.url()).searchParams.get("redirectUri")).toContain(
      "/class",
    );
  });

  test("is signed out too by the address /logout", async ({
    page,
    baseURL,
  }) => {
    await page.goto(`${baseURL}/logout`);

    await page.waitForURL(`${baseURL}/login`);
    await expect(page.getByTestId("signin-button")).toBeVisible();
    await expect(userMenu(page)).toHaveCount(0);
  });
});
