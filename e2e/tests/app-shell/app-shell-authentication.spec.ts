import { Page } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { expectKnownDefect } from "../task/task-form-fields-helpers";
import {
  authenticationKey,
  classManagerHeading,
  seedOnce,
  signInButton,
  storedText,
  storedValue,
  userMenu,
  watchReports,
  watchSockets,
} from "./app-shell-helpers";

const loginAddress = (baseURL: string, redirect?: string): string =>
  redirect ? `${baseURL}/login?redirectUri=${redirect}` : `${baseURL}/login`;

test.describe("the stored sign-in state at start", () => {
  test("is restored before the page is decided on: a signed-in user stays on the page and never sees the login page", async ({
    page,
    context,
    baseURL,
  }) => {
    await useAdminUser(context);
    const visited: string[] = [];
    page.on("framenavigated", (frame) => {
      if (frame === page.mainFrame()) {
        visited.push(frame.url());
      }
    });

    await page.goto(`${baseURL}/class`);

    await expect(classManagerHeading(page)).toBeVisible();
    expect(new Set(visited)).toEqual(new Set([`${baseURL}/class`]));
  });

  test("is empty for a visitor: a protected page sends them to the login page and keeps where they wanted to go", async ({
    page,
    baseURL,
  }) => {
    await page.goto(`${baseURL}/class`);

    await page.waitForURL(loginAddress(baseURL!, "/class"));
    await expect(page.getByTestId("signin-button")).toBeVisible();
    await expect(classManagerHeading(page)).toHaveCount(0);
  });

  test("is not JSON: leaves a protected page empty, without a redirect and without a message (known quirk?)", async ({
    page,
    baseURL,
  }) => {
    await seedOnce(page, { [authenticationKey]: "{broken" });
    const failure = page.waitForEvent("pageerror");

    await page.goto(`${baseURL}/class`);

    expect(String(await failure)).toContain("SyntaxError");
    await expect(page.locator("#__next")).toBeEmpty();
    await expect(classManagerHeading(page)).toHaveCount(0);
    await expect(page.getByTestId("signin-button")).toHaveCount(0);
    expect(page.url()).toBe(`${baseURL}/class`);
  });

  test("is not JSON: leaves a page for everybody working, with the failure left unhandled", async ({
    page,
    baseURL,
  }) => {
    await seedOnce(page, { [authenticationKey]: "{broken" });
    const failure = page.waitForEvent("pageerror");

    await page.goto(`${baseURL}/login`);

    expect(String(await failure)).toContain("SyntaxError");
    await expect(page.getByTestId("signin-button")).toBeVisible();
  });
});

test.describe("a change of the stored sign-in state in another tab", () => {
  test("signs this tab out when the stored state is removed", async ({
    page,
    context,
    baseURL,
  }) => {
    await useAdminUser(context);
    await page.goto(`${baseURL}/class`);
    await expect(classManagerHeading(page)).toBeVisible();
    const other = await context.newPage();
    await other.goto(`${baseURL}/impressum`);

    await other.evaluate(
      (key) => window.localStorage.removeItem(key),
      authenticationKey,
    );

    await page.waitForURL(loginAddress(baseURL!, "/class"));
    await expect(classManagerHeading(page)).toHaveCount(0);
  });

  test("signs this tab out when the other tab logs out", async ({
    page,
    context,
    baseURL,
  }) => {
    await useAdminUser(context);
    await page.goto(`${baseURL}/class`);
    await expect(classManagerHeading(page)).toBeVisible();
    const other = await context.newPage();

    await other.goto(`${baseURL}/logout`);

    await page.waitForURL(loginAddress(baseURL!, "/class"));
  });

  test("signs in a tab which shows a page for everybody, without a reload", async ({
    page,
    context,
    browser,
    baseURL,
  }) => {
    // the stored sign-in of the admin is read from a second browser context
    // which has it, so that the test never opens the file itself
    const signedIn = await browser.newContext({ baseURL });
    await useAdminUser(signedIn);
    const adminPage = await signedIn.newPage();
    await adminPage.goto(`${baseURL}/impressum`);
    await expect(userMenu(adminPage)).toBeVisible();
    const state = await storedText(adminPage, authenticationKey);
    await signedIn.close();
    await page.goto(`${baseURL}/impressum`);
    await expect(signInButton(page)).toBeVisible();
    const other = await context.newPage();
    await other.goto(`${baseURL}/impressum`);

    await other.evaluate(
      ({ key, value }) => window.localStorage.setItem(key, value!),
      { key: authenticationKey, value: state },
    );

    await expect(userMenu(page)).toBeVisible();
    await expect(signInButton(page)).toHaveCount(0);
  });

  test("is only followed for the sign-in key: another key changing replaces nothing, the sign-in key changing replaces the connection of the tab", async ({
    page,
    context,
    baseURL,
  }) => {
    await useAdminUser(context);
    const sockets = watchSockets(page);
    await page.goto(`${baseURL}/class`);
    await expect(classManagerHeading(page)).toBeVisible();
    await expect.poll(() => sockets.all.length).toBe(1);
    const other = await context.newPage();
    await other.goto(`${baseURL}/impressum`);

    await other.evaluate(() => window.localStorage.setItem("other", "x"));
    await other.evaluate((key) => {
      const state = JSON.parse(window.localStorage.getItem(key)!);
      state.name = "Someone Else";
      window.localStorage.setItem(key, JSON.stringify(state));
    }, authenticationKey);

    await expect.poll(() => sockets.all.length).toBe(2);
    expect(sockets.all.map((socket) => socket.closed)).toEqual([true, false]);
  });
});

test.describe("logging out through the user menu", () => {
  test.beforeEach(async ({ context, page, baseURL }) => {
    await useAdminUser(context);
    await page.goto(`${baseURL}/class`);
    await expect(classManagerHeading(page)).toBeVisible();
  });

  const signOut = async (page: Page): Promise<void> => {
    await userMenu(page).click();
    await page.getByRole("menuitem", { name: "Sign Out" }).click();
  };

  test("stores the empty state and shows the login page", async ({
    page,
    baseURL,
  }) => {
    await signOut(page);

    await page.waitForURL(loginAddress(baseURL!));
    await expect(page.getByTestId("signin-button")).toBeVisible();
    await expect
      .poll(() => storedValue(page, authenticationKey))
      .toEqual({ version: "2" });
  });

  test("reports it on the console when the storage refuses the empty state, goes on to the login page and leaves the old state stored (known quirk?)", async ({
    page,
    baseURL,
  }) => {
    const reports = watchReports(page);
    await page.evaluate((key) => {
      const original = Storage.prototype.setItem;
      Storage.prototype.setItem = function (name: string, value: string): void {
        if (name === key) {
          throw new Error("refused by the test");
        }

        return original.call(this, name, value);
      };
    }, authenticationKey);

    await signOut(page);

    await page.waitForURL(loginAddress(baseURL!));
    await expect(page.getByTestId("signin-button")).toBeVisible();
    await expect
      .poll(() =>
        reports.consoleErrors.some((text) =>
          text.includes(
            "[App] Failed to store serialized authentication state",
          ),
        ),
      )
      .toBe(true);
    const stored = (await storedValue(page, authenticationKey)) as Record<
      string,
      unknown
    >;
    expect(Object.keys(stored)).toContain("authenticationToken");
  });
});

test.describe("the logout page opened by its address", () => {
  test("shows the login page", async ({ page, context, baseURL }) => {
    await useAdminUser(context);

    await page.goto(`${baseURL}/logout`);

    await page.waitForURL(loginAddress(baseURL!));
    await expect(page.getByTestId("signin-button")).toBeVisible();
  });

  test("does not store the empty state: the stored login stays, though the page tells that the user is logged out (known defect)", async ({
    page,
    context,
    baseURL,
  }) => {
    await useAdminUser(context);

    await page.goto(`${baseURL}/logout`);

    await page.waitForURL(loginAddress(baseURL!));
    await expect(page.getByTestId("signin-button")).toBeVisible();
    // the same page reached through the user menu stores the empty state
    // (see "logging out through the user menu"): a document to wait for
    // does not exist, so the poll runs long enough for both writes
    await expectKnownDefect(
      expect
        .poll(() => storedValue(page, authenticationKey), { timeout: 3000 })
        .toEqual({ version: "2" }),
    );
  });
});
