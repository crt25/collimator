import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  allowClipboard,
  anyToast,
  chooseLink,
  collectPageErrors,
  copiedText,
  countRequests,
  createStoredAccount,
  expectKnownDefect,
  expectNotShown,
  failRequests,
  modal,
  openUserPage,
  readClipboard,
  registrationPath,
  requestLink,
  toasts,
  writeClipboard,
} from "./user-actions-helpers";
import type { StoredAccount } from "./user-actions-helpers";

const seeded = "text which was there before";

test.describe("the registration link on /user/{id}/detail", () => {
  let user: StoredAccount;

  test.beforeEach(async ({ context, page, baseURL, request, apiURL }) => {
    await useAdminUser(context);
    await allowClipboard(context);
    user = await createStoredAccount(request, apiURL);
    await openUserPage(page, baseURL!, user.id);
  });

  test("puts the link with the token of that user on the clipboard", async ({
    page,
    baseURL,
  }) => {
    const response = await requestLink(page, user.id);

    expect(response.status()).toBe(201);
    const { token } = await response.json();
    expect(token).toEqual(expect.any(String));
    const link = `${new URL(baseURL!).origin}/login?registrationToken=${token}`;
    await expect.poll(() => readClipboard(page)).toBe(link);
    await expect(modal(page)).toHaveCount(0);
    expect(page.url()).toBe(`${baseURL}/user/${user.id}/detail`);
  });

  test("copies without telling the admin that the link is on the clipboard (B21)", async ({
    page,
  }) => {
    const response = await requestLink(page, user.id);
    const { token } = await response.json();
    // control: the link is on the clipboard, so the action worked
    await expect
      .poll(() => readClipboard(page))
      .toContain(`/login?registrationToken=${token}`);

    await expectKnownDefect(
      expect(toasts(page, copiedText)).toBeVisible({ timeout: 2_000 }),
    );
    await expectNotShown(anyToast(page));
  });

  test("gives a different link when the registration link is requested again", async ({
    page,
  }) => {
    const first = await (await requestLink(page, user.id)).json();
    await expect
      .poll(() => readClipboard(page))
      .toContain(`registrationToken=${first.token}`);

    const second = await (await requestLink(page, user.id)).json();

    expect(second.token).not.toBe(first.token);
    await expect
      .poll(() => readClipboard(page))
      .toContain(`registrationToken=${second.token}`);
  });

  for (const [title, how] of [
    ["a server error", { status: 500 }],
    ["a refusal because the user has signed in meanwhile", { status: 403 }],
  ] as const) {
    test(`does nothing visible when the request is answered with ${title} (known quirk?)`, async ({
      page,
      baseURL,
    }) => {
      const errors = collectPageErrors(page);
      await failRequests(page, "POST", registrationPath(user.id), how);
      await writeClipboard(page, seeded);

      const response = await requestLink(page, user.id);

      expect(response.status()).toBe(how.status);
      // the handler has no catch: the rejection is not handled
      await expect.poll(() => errors.messages.length).toBeGreaterThan(0);
      expect(await readClipboard(page)).toBe(seeded);
      await expectNotShown(anyToast(page));
      expect(page.url()).toBe(`${baseURL}/user/${user.id}/detail`);
    });
  }

  test("does nothing visible when the network drops (known quirk?)", async ({
    page,
  }) => {
    const errors = collectPageErrors(page);
    const requests = countRequests(page, "POST", registrationPath(user.id));
    await failRequests(page, "POST", registrationPath(user.id), "abort");
    await writeClipboard(page, seeded);

    await chooseLink(page, user.id);

    await expect.poll(() => errors.messages.length).toBeGreaterThan(0);
    expect(requests.count).toBe(1);
    expect(await readClipboard(page)).toBe(seeded);
    await expectNotShown(anyToast(page));
  });

  test("signs the admin out when the login is no longer accepted", async ({
    page,
  }) => {
    await failRequests(page, "POST", registrationPath(user.id), {
      status: 401,
    });

    await chooseLink(page, user.id);

    await page.waitForURL(/\/logout/);
    await expectNotShown(anyToast(page));
  });

  test("leaves the admin without a link and without a message when the clipboard refuses the write (known quirk?)", async ({
    page,
  }) => {
    const errors = collectPageErrors(page);
    await page.evaluate(() => {
      Object.defineProperty(navigator.clipboard, "writeText", {
        configurable: true,
        value: () => Promise.reject(new Error("write refused by the test")),
      });
    });

    const response = await requestLink(page, user.id);

    expect(response.status()).toBe(201);
    await expect
      .poll(() => errors.messages.join("\n"))
      .toContain("write refused by the test");
    await expectNotShown(anyToast(page));
  });
});
