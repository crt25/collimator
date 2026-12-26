import { expect, test } from "../../helpers";
import { adminUser } from "../../setup/seeding/user";
import { createClass } from "../classes/class-management";
import { storedAdminState } from "./auth-state-helpers";
import {
  authenticationKey,
  expectLoginRedirect,
  heading,
  pageHeadings,
  seedAdminOnce,
  signOutThroughMenu,
  storedValue,
  userMenu,
  watchNavigations,
} from "./access-control-helpers";

const loggingOut = "You are being logged out...";

test.describe("signing out through the user menu", () => {
  test.beforeEach(async ({ context }) => {
    await seedAdminOnce(context);
  });

  test("ends on the login page, shows the sign-in link, and a protected page afterwards leads to the login page", async ({
    page,
    baseURL,
  }) => {
    await page.goto(`${baseURL}/class`);
    await expect(heading(page, pageHeadings["/class"])).toBeVisible();

    await signOutThroughMenu(page);

    await page.waitForURL(`${baseURL}/login`);
    await expect(page.getByTestId("signin-button")).toBeVisible();
    await expect(userMenu(page)).toHaveCount(0);
    await expect
      .poll(() => storedValue(page, authenticationKey))
      .toEqual({ version: "2" });
    // a page of the app opened from inside the app (the address would load the
    // document again, which stores the sign-in again, see the logout page tests)
    await page.evaluate(() => {
      (
        window as unknown as {
          next: { router: { push: (url: string) => void } };
        }
      ).next.router.push("/class");
    });
    await expectLoginRedirect(page, baseURL!, "/class");
  });

  test("shows that it is logging out until the login page is there", async ({
    page,
    baseURL,
  }) => {
    await page.goto(`${baseURL}/`);
    await expect(userMenu(page)).toBeVisible();
    // the chunk of the login page is held, so the logout page stays on screen
    let release = (): void => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(/\/_next\/static\/chunks\/pages\/login/, async (route) => {
      await held;
      await route.fallback();
    });

    await signOutThroughMenu(page);

    await expect(page.getByText(loggingOut, { exact: true })).toBeVisible();
    expect(new URL(page.url()).pathname).toBe("/logout");
    release();
    await page.waitForURL(`${baseURL}/login`);
    await expect(page.getByTestId("signin-button")).toBeVisible();
    await expect(page.getByText(loggingOut)).toHaveCount(0);
  });

  test("signs out another open tab on a protected page, which goes to the login page with its own page as the address to come back to", async ({
    context,
    page,
    baseURL,
  }) => {
    await page.goto(`${baseURL}/class`);
    await expect(heading(page, pageHeadings["/class"])).toBeVisible();
    const second = await context.newPage();
    await second.goto(`${baseURL}/`);
    await expect(userMenu(second)).toBeVisible();

    await signOutThroughMenu(second);

    await expectLoginRedirect(page, baseURL!, "/class");
    await expect(heading(page, pageHeadings["/class"])).toHaveCount(0);
  });

  test("keeps the data of the lists out of the next sign-in, or shows what was cached before the sign-out first (known quirk?)", async ({
    context,
    page,
    baseURL,
  }) => {
    await createClass(baseURL!, page, {
      name: `access class ${Date.now()}`,
      teacherId: adminUser.id,
    });
    let requests = 0;
    await page.route(
      (url) => url.pathname === "/api/v0/classes",
      async (route) => {
        if (route.request().method() !== "GET") {
          return route.fallback();
        }
        requests++;
        const response = await route.fetch();
        const body: { id: number; name: string }[] = await response.json();
        await route.fulfill({
          response,
          json: body.slice(0, 1).map((item) => ({
            ...item,
            name: `Round ${requests}`,
          })),
        });
      },
    );
    await page.goto(`${baseURL}/class`);
    await expect(page.getByText("Round 1", { exact: true })).toBeVisible();
    await signOutThroughMenu(page);
    await page.waitForURL(`${baseURL}/login`);
    const stored = await storedValue(page, authenticationKey);
    expect(stored).toEqual({ version: "2" });
    // sign in again without loading the document: the cache of the page stays
    await page.evaluate(() => {
      const target = window as unknown as { shownNames: string[] };
      target.shownNames = [];
      new MutationObserver(() => {
        for (const name of document.body.innerText.match(/Round \d+/g) ?? []) {
          if (!target.shownNames.includes(name)) {
            target.shownNames.push(name);
          }
        }
      }).observe(document.body, {
        subtree: true,
        childList: true,
        characterData: true,
      });
    });
    // another tab signs the admin in again: this tab keeps its cache
    const second = await context.newPage();
    await second.goto(`${baseURL}/impressum`);
    await second.evaluate(
      ({ key, value }) => window.localStorage.setItem(key, value),
      { key: authenticationKey, value: storedAdminState() },
    );
    await expect
      .poll(() => storedValue(page, authenticationKey))
      .toHaveProperty("authenticationToken");
    await page.evaluate(() => {
      (
        window as unknown as {
          next: { router: { push: (url: string) => void } };
        }
      ).next.router.push("/class");
    });

    await expect(page.getByText("Round 2", { exact: true })).toBeVisible();
    const shown = await page.evaluate(
      () => (window as unknown as { shownNames: string[] }).shownNames,
    );
    expect(shown).toEqual(["Round 1", "Round 2"]);
  });

  test("leaves the login page when the back button is used: the logout page signs out again and goes forward to the login page (known quirk?)", async ({
    page,
    baseURL,
  }) => {
    await page.goto(`${baseURL}/`);
    await page
      .getByRole("link", { name: /Classes/ })
      .first()
      .click();
    await page.waitForURL(`${baseURL}/class`);
    await expect(heading(page, pageHeadings["/class"])).toBeVisible();
    await signOutThroughMenu(page);
    await page.waitForURL(`${baseURL}/login`);
    const navigations = watchNavigations(page);

    await page.goBack();

    // the history holds /logout before /login: back goes to /logout, which
    // signs out again and pushes /login
    await page.waitForURL(`${baseURL}/login`);
    await expect(page.getByTestId("signin-button")).toBeVisible();
    expect(navigations.urls().some((url) => url.endsWith("/logout"))).toBe(
      true,
    );
  });
});

test.describe("the logout page", () => {
  test("opened by a visitor who is signed out ends on the login page, without an error", async ({
    page,
    baseURL,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(String(error)));

    await page.goto(`${baseURL}/logout`);

    await page.waitForURL(`${baseURL}/login`);
    await expect(page.getByTestId("signin-button")).toBeVisible();
    await expect(page.getByText(loggingOut)).toHaveCount(0);
    expect(errors).toEqual([]);
  });
});
