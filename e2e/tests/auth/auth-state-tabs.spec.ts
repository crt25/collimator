import { Page } from "@playwright/test";
import { expect, test } from "../../helpers";
import {
  authenticationKey,
  defaultState,
  expectSignedOut,
  seedAdminOnce,
  storedValue,
  userMenu,
  watchStorageEvents,
} from "./auth-state-helpers";

test.describe("a sign-in state which changes in another tab", () => {
  test.beforeEach(async ({ context }) => {
    await seedAdminOnce(context);
  });

  const openTwoTabs = async (
    page: Page,
    other: () => Promise<Page>,
    baseURL: string,
  ): Promise<Page> => {
    await page.goto(`${baseURL}/class`);
    await expect(userMenu(page)).toBeVisible();
    const second = await other();
    await second.goto(`${baseURL}/class`);
    await expect(userMenu(second)).toBeVisible();

    return second;
  };

  test("signs this tab out, and stores the empty state, when the other tab logs out", async ({
    page,
    context,
    baseURL,
  }) => {
    const second = await openTwoTabs(page, () => context.newPage(), baseURL!);

    // through the menu: the address of the logout page keeps the stored login
    await userMenu(page).click();
    await page.getByRole("menuitem", { name: "Sign Out" }).click();

    await expectSignedOut(second);
    await expect
      .poll(() => storedValue(second, authenticationKey))
      .toEqual(defaultState);
    await expect
      .poll(() => storedValue(page, authenticationKey))
      .toEqual(defaultState);
  });

  test("signs this tab out when the other tab removes the stored state, and the other tab with it", async ({
    page,
    context,
    baseURL,
  }) => {
    const second = await openTwoTabs(page, () => context.newPage(), baseURL!);

    await page.evaluate(
      (key) => window.localStorage.removeItem(key),
      authenticationKey,
    );

    await expectSignedOut(second);
    // the tab which signed out writes the empty state, which reaches the first
    await expectSignedOut(page);
    await expect
      .poll(() => storedValue(page, authenticationKey))
      .toEqual(defaultState);
  });

  test("does not sign this tab out when the other tab clears the whole storage, but the next load does (known quirk?)", async ({
    page,
    context,
    baseURL,
  }) => {
    const second = await openTwoTabs(page, () => context.newPage(), baseURL!);
    const events = await watchStorageEvents(second);

    await page.evaluate(() => window.localStorage.clear());

    await expect.poll(events).toEqual([null]);
    await expect(userMenu(second)).toBeVisible();
    expect(second.url()).toBe(`${baseURL}/class`);

    await second.reload();

    await expectSignedOut(second);
  });
});
