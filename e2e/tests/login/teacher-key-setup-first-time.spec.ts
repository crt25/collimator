import { Browser } from "@playwright/test";
import { expect, test } from "../../helpers";
import {
  byteLengthOfBase64,
  decodeJsonOfBase64,
  fingerprintOf,
  keyFromUpload,
  landingPath,
  openCard,
  passwords,
  stored,
  Stored,
  storedText,
  texts,
  waitForStored,
  watchNavigations,
} from "./teacher-key-setup-helpers";

/** Signs in as a returning teacher in a fresh browser with the given key. */
const signInAgain = async (
  browser: Browser,
  baseURL: string,
  apiURL: string,
  key: ReturnType<typeof keyFromUpload>,
  password: string,
): Promise<Stored> => {
  const context = await browser.newContext({ baseURL });
  try {
    const page = await context.newPage();
    const { model } = await openCard(page, baseURL, apiURL, {
      login: { keyPair: key },
      redirectPath: landingPath,
    });
    await model.signIn(password);
    await page.waitForURL(`${baseURL}${landingPath}`);

    return await waitForStored(page);
  } finally {
    await context.close();
  }
};

test.describe("the first sign-in of a teacher", () => {
  test("uploads the key for the user of the login with the token of the login", async ({
    page,
    baseURL,
    apiURL,
  }) => {
    const { model, uploads } = await openCard(page, baseURL!, apiURL, {
      login: { id: 5, authenticationToken: "token-of-the-test" },
    });

    await model.signIn(passwords.first, passwords.second);

    await expect.poll(() => uploads.uploads().length).toBe(1);
    expect(uploads.uploads()).toHaveLength(1);
    expect(uploads.uploads()[0].authorization).toBe("Bearer token-of-the-test");
  });

  test("uploads a complete key: public key, matching fingerprint, salt and two private keys", async ({
    page,
    baseURL,
    apiURL,
  }) => {
    const { model, uploads } = await openCard(page, baseURL!, apiURL);

    await model.signIn(passwords.first, passwords.second);

    await expect.poll(() => uploads.uploads().length).toBe(1);
    const key = uploads.uploads()[0].body.key;
    const publicKey = JSON.parse(key.publicKey) as Record<string, string>;
    expect(publicKey).toMatchObject({ kty: "EC", crv: "P-521" });
    expect(key.publicKeyFingerprint).toBe(await fingerprintOf(publicKey));
    expect(decodeJsonOfBase64(key.salt)).toMatchObject({
      kty: "EC",
      crv: "P-521",
    });
    expect(key.privateKeys).toHaveLength(2);
    const [one, two] = key.privateKeys;
    expect(byteLengthOfBase64(one.salt)).toBe(16);
    expect(byteLengthOfBase64(two.salt)).toBe(16);
    expect(one.salt).not.toBe(two.salt);
    expect(one.encryptedPrivateKey).not.toBe(two.encryptedPrivateKey);
  });

  test("wraps the private key with each password: either one unlocks it later", async ({
    page,
    browser,
    baseURL,
    apiURL,
  }) => {
    const { model, uploads } = await openCard(page, baseURL!, apiURL, {
      upload: { keyPairId: 77 },
    });
    await model.signIn(passwords.first, passwords.second);
    await expect.poll(() => uploads.uploads().length).toBe(1);
    const key = keyFromUpload(uploads.uploads()[0], 77);

    const withFirst = await signInAgain(
      browser,
      baseURL!,
      apiURL,
      key,
      passwords.first,
    );
    const withSecond = await signInAgain(
      browser,
      baseURL!,
      apiURL,
      key,
      passwords.second,
    );

    expect(withFirst.keyPairId).toBe(77);
    expect(withSecond.keyPairId).toBe(77);
    expect(withFirst.publicKeyX).toBe(withSecond.publicKeyX);
  });

  test("stores the sign-in with the key pair id of the answer to the upload", async ({
    page,
    baseURL,
    apiURL,
  }) => {
    const { model } = await openCard(page, baseURL!, apiURL, {
      login: {
        id: 5,
        authenticationToken: "token-of-the-test",
        email: "ada@example.test",
        name: "Ada",
      },
      redirectPath: landingPath,
      upload: { keyPairId: 77 },
    });

    await model.signIn(passwords.first, passwords.second);

    await page.waitForURL(`${baseURL}${landingPath}`);
    expect(await waitForStored(page)).toMatchObject({
      version: "2",
      userId: 5,
      authenticationToken: "token-of-the-test",
      hasIdToken: true,
      email: "ada@example.test",
      keyPairId: 77,
      hasPrivateKey: true,
    });
    await expect(page.getByTestId("user-menu")).toBeVisible();
  });

  test("keeps the key of the upload as the stored key", async ({
    page,
    baseURL,
    apiURL,
  }) => {
    const { model, uploads } = await openCard(page, baseURL!, apiURL, {
      redirectPath: landingPath,
    });

    await model.signIn(passwords.first, passwords.second);

    await page.waitForURL(`${baseURL}${landingPath}`);
    const sent = JSON.parse(uploads.uploads()[0].body.key.publicKey) as Record<
      string,
      string
    >;
    const state = await waitForStored(page);
    expect(state.publicKeyX).toBe(sent.x);
    expect(state.publicKeyY).toBe(sent.y);
  });

  test("goes to the home page when no page was requested", async ({
    page,
    baseURL,
    apiURL,
  }) => {
    const navigations = watchNavigations(page);
    const { model } = await openCard(page, baseURL!, apiURL);

    await model.signIn(passwords.first, passwords.second);

    await expect.poll(() => navigations.urls().length).toBeGreaterThan(1);
    expect(navigations.urls()[1]).toBe(`${baseURL}/`);
    await waitForStored(page);
  });

  for (const [type, role] of [
    ["ADMIN", "ADMIN"],
    ["TEACHER", "TEACHER"],
  ] as const) {
    test(`stores the role ${role} for the account type ${type}`, async ({
      page,
      baseURL,
      apiURL,
    }) => {
      const { model } = await openCard(page, baseURL!, apiURL, {
        login: { type },
        redirectPath: landingPath,
      });

      await model.signIn(passwords.first, passwords.second);

      await page.waitForURL(`${baseURL}${landingPath}`);
      expect((await waitForStored(page)).role).toBe(role);
    });
  }

  test("shows the name of the login in the user menu", async ({
    page,
    baseURL,
    apiURL,
  }) => {
    const { model } = await openCard(page, baseURL!, apiURL, {
      login: { name: "Ada Teacher", email: "ada@example.test" },
      redirectPath: landingPath,
    });

    await model.signIn(passwords.first, passwords.second);

    await page.waitForURL(`${baseURL}${landingPath}`);
    expect((await waitForStored(page)).name).toBe("Ada Teacher");
    await page.getByTestId("user-menu").click();
    await expect(page.getByTestId("current-username")).toHaveText(
      "Ada Teacher",
    );
  });

  test("shows the email in the user menu when the login has no name", async ({
    page,
    baseURL,
    apiURL,
  }) => {
    const { model } = await openCard(page, baseURL!, apiURL, {
      login: {
        name: null as unknown as string,
        email: "ada@example.test",
      },
      redirectPath: landingPath,
    });

    await model.signIn(passwords.first, passwords.second);

    await page.waitForURL(`${baseURL}${landingPath}`);
    expect((await waitForStored(page)).name).toBe("ada@example.test");
    await page.getByTestId("user-menu").click();
    await expect(page.getByTestId("current-username")).toHaveText(
      "ada@example.test",
    );
  });

  test("accepts a password of only spaces (known quirk)", async ({
    page,
    baseURL,
    apiURL,
  }) => {
    const { model, uploads } = await openCard(page, baseURL!, apiURL, {
      redirectPath: landingPath,
    });

    await model.signIn("   ", passwords.second);

    await page.waitForURL(`${baseURL}${landingPath}`);
    expect(uploads.uploads()).toHaveLength(1);
    expect(await stored(page)).not.toBeNull();
  });

  test("accepts the same text for both passwords and wraps each with its own salt", async ({
    page,
    baseURL,
    apiURL,
  }) => {
    const { model, uploads } = await openCard(page, baseURL!, apiURL, {
      redirectPath: landingPath,
    });

    await model.signIn(passwords.first, passwords.first);

    await page.waitForURL(`${baseURL}${landingPath}`);
    const [one, two] = uploads.uploads()[0].body.key.privateKeys;
    expect(one.salt).not.toBe(two.salt);
    expect(one.encryptedPrivateKey).not.toBe(two.encryptedPrivateKey);
  });

  test("refuses a first sign-in without a backup password and uploads nothing", async ({
    page,
    baseURL,
    apiURL,
  }) => {
    const { model, uploads } = await openCard(page, baseURL!, apiURL);

    await model.signIn(passwords.first);

    await expect(model.field("backupPassword")).toContainText(
      texts.backupRequired,
    );
    await expect(model.field("password")).not.toContainText(
      texts.backupRequired,
    );
    expect(uploads.uploads()).toHaveLength(0);
    expect(page.url()).toContain("/login/oidc-redirect");
    expect(await storedText(page)).not.toContain('"role"');
  });

  test("sends a second key when the button is pressed again while the first upload is open (known quirk)", async ({
    page,
    baseURL,
    apiURL,
  }) => {
    const { model, uploads } = await openCard(page, baseURL!, apiURL, {
      redirectPath: landingPath,
      upload: { hold: true },
    });

    await model.password.fill(passwords.first);
    await model.backupPassword.fill(passwords.second);
    await model.submit.click();
    await expect.poll(() => uploads.uploads().length).toBe(1);
    await model.submit.click();
    await expect.poll(() => uploads.uploads().length).toBe(2);
    uploads.release();

    await page.waitForURL(`${baseURL}${landingPath}`);
    const sent = uploads
      .uploads()
      .map(
        (upload) => (JSON.parse(upload.body.key.publicKey) as { x: string }).x,
      );
    expect(sent[0]).not.toBe(sent[1]);
    expect(sent).toContain((await waitForStored(page)).publicKeyX);
  });
});
