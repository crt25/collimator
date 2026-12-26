import { expect, test } from "../../helpers";
import { damaged, ownKey, storedKeys } from "./teacher-key-crypto-helpers";
import {
  callbackPath,
  landingPath,
  openCard,
  passwords,
  stored,
  texts,
} from "./teacher-key-setup-helpers";

test.describe("unlocking a stored key", () => {
  test("opens a key made outside the app with the first password: same keys, no upload, no backup field", async ({
    page,
    baseURL,
    apiURL,
  }) => {
    const own = await ownKey([passwords.first, passwords.second]);
    const { model, uploads } = await openCard(page, baseURL!, apiURL, {
      login: { keyPair: own.dto },
      redirectPath: landingPath,
    });
    await expect(model.backupPassword).toHaveCount(0);

    await model.signIn(passwords.first);

    await page.waitForURL(`${baseURL}${landingPath}`);
    const keys = await storedKeys(page);
    expect(keys.publicKey.x).toBe(own.publicKey.x);
    expect(keys.publicKey.y).toBe(own.publicKey.y);
    expect(keys.privateKey.d).toBe(own.privateKey.d);
    expect(keys.saltPublicKey.x).toBe(own.saltPublicKey.x);
    expect(uploads.uploads()).toHaveLength(0);
  });

  test("opens it with the backup password the same way", async ({
    page,
    baseURL,
    apiURL,
  }) => {
    const own = await ownKey([passwords.first, passwords.second]);
    const { model, uploads } = await openCard(page, baseURL!, apiURL, {
      login: { keyPair: own.dto },
      redirectPath: landingPath,
    });

    await model.signIn(passwords.second);

    await page.waitForURL(`${baseURL}${landingPath}`);
    const keys = await storedKeys(page);
    expect(keys.publicKey.x).toBe(own.publicKey.x);
    expect(keys.privateKey.d).toBe(own.privateKey.d);
    expect(uploads.uploads()).toHaveLength(0);
  });

  test("tells a wrong password so and stores nothing, then opens with the right one", async ({
    page,
    baseURL,
    apiURL,
  }) => {
    const own = await ownKey([passwords.first, passwords.second]);
    const { model } = await openCard(page, baseURL!, apiURL, {
      login: { keyPair: own.dto },
      redirectPath: landingPath,
    });

    await model.signIn("not-the-password");

    await expect(model.field("password")).toContainText(texts.decryptionFailed);
    expect(page.url()).toContain(callbackPath);
    expect(await stored(page)).toBeNull();
    await model.signIn(passwords.first);
    await page.waitForURL(`${baseURL}${landingPath}`);
    expect((await storedKeys(page)).privateKey.d).toBe(own.privateKey.d);
  });

  test("skips a damaged first entry and opens with the second", async ({
    page,
    baseURL,
    apiURL,
  }) => {
    const own = await ownKey([passwords.first, passwords.second]);
    const dto = {
      ...own.dto,
      privateKeys: [damaged(own.entries[0]), own.entries[1]],
    };
    const { model } = await openCard(page, baseURL!, apiURL, {
      login: { keyPair: dto },
      redirectPath: landingPath,
    });

    await model.signIn(passwords.second);

    await page.waitForURL(`${baseURL}${landingPath}`);
    expect((await storedKeys(page)).privateKey.d).toBe(own.privateKey.d);
  });

  test("cannot sign in when the stored key holds no private key", async ({
    page,
    baseURL,
    apiURL,
  }) => {
    const own = await ownKey([]);
    const { model } = await openCard(page, baseURL!, apiURL, {
      login: { keyPair: own.dto },
    });

    await model.signIn(passwords.first);

    await expect(model.field("password")).toContainText(texts.decryptionFailed);
    expect(await stored(page)).toBeNull();
  });
});

test.describe("unlocking a stored key that is damaged", () => {
  test("fails with the unknown error when one entry has a salt shorter than 16 bytes, although the password opens another entry (known quirk)", async ({
    page,
    baseURL,
    apiURL,
  }) => {
    const own = await ownKey([passwords.first, passwords.second], {
      saltBytes: [8, 16],
    });
    const { model, errors } = await openCard(page, baseURL!, apiURL, {
      login: { keyPair: own.dto },
    });

    await model.signIn(passwords.second);

    await expect(model.field("password")).toContainText(texts.unknownError);
    await expect
      .poll(() =>
        errors.texts().some((text) => text.startsWith(texts.consoleError)),
      )
      .toBe(true);
    expect(await stored(page)).toBeNull();
  });

  test("fails with the unknown error when the stored public key is not JSON", async ({
    page,
    baseURL,
    apiURL,
  }) => {
    const own = await ownKey([passwords.first]);
    const { model } = await openCard(page, baseURL!, apiURL, {
      login: { keyPair: { ...own.dto, publicKey: "not json" } },
    });

    await model.signIn(passwords.first);

    await expect(model.field("password")).toContainText(texts.unknownError);
    expect(await stored(page)).toBeNull();
  });

  test("reports a stored public key that is not a point of the curve as a wrong password (known quirk)", async ({
    page,
    baseURL,
    apiURL,
  }) => {
    const own = await ownKey([passwords.first]);
    const moved = {
      ...own.publicKey,
      x: own.publicKey.x!.slice(0, -4) + "AAAA",
    };
    const { model } = await openCard(page, baseURL!, apiURL, {
      login: { keyPair: { ...own.dto, publicKey: JSON.stringify(moved) } },
    });

    await model.signIn(passwords.first);

    await expect(model.field("password")).toContainText(texts.decryptionFailed);
    expect(await stored(page)).toBeNull();
  });
});
