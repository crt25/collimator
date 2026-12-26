import { expect, test } from "../../helpers";
import {
  damaged,
  fingerprintOfPoint,
  firstSignIn,
  sentKey,
  storedKeys,
  unwrap,
} from "./teacher-key-crypto-helpers";
import {
  landingPath,
  openCard,
  passwords,
  stored,
  texts,
} from "./teacher-key-setup-helpers";

test.describe("the key a first sign-in makes", () => {
  test("is a P-521 public key without a private part", async ({
    page,
    baseURL,
    apiURL,
  }) => {
    const { upload } = await firstSignIn(page, baseURL!, apiURL);

    const { publicKey } = sentKey(upload);
    expect(publicKey.kty).toBe("EC");
    expect(publicKey.crv).toBe("P-521");
    expect(typeof publicKey.x).toBe("string");
    expect(typeof publicKey.y).toBe("string");
    expect(publicKey).not.toHaveProperty("d");
  });

  test("is sent with the fingerprint of that public key, SHA-512 over x@y", async ({
    page,
    baseURL,
    apiURL,
  }) => {
    const { upload } = await firstSignIn(page, baseURL!, apiURL);

    const { key, publicKey } = sentKey(upload);
    expect(key.publicKeyFingerprint).toBe(await fingerprintOfPoint(publicKey));
    expect(key.publicKeyFingerprint).toMatch(/^[A-Za-z0-9_-]{86}$/);
  });

  test("is sent with a second public key as salt, which differs from the first", async ({
    page,
    baseURL,
    apiURL,
  }) => {
    const { upload } = await firstSignIn(page, baseURL!, apiURL);

    const { publicKey, saltPublicKey } = sentKey(upload);
    expect(saltPublicKey.kty).toBe("EC");
    expect(saltPublicKey.crv).toBe("P-521");
    expect(saltPublicKey).not.toHaveProperty("d");
    expect(saltPublicKey.x).not.toBe(publicKey.x);
    expect(saltPublicKey.y).not.toBe(publicKey.y);
  });

  test("is sent with two private keys, each with its own random 16 byte salt", async ({
    page,
    baseURL,
    apiURL,
  }) => {
    const { upload } = await firstSignIn(page, baseURL!, apiURL);

    const { entries } = sentKey(upload);
    expect(entries).toHaveLength(2);
    expect(Buffer.from(entries[0].salt, "base64")).toHaveLength(16);
    expect(Buffer.from(entries[1].salt, "base64")).toHaveLength(16);
    expect(entries[0].salt).not.toBe(entries[1].salt);
  });

  test("holds the private key as a JWK that the first password opens with PBKDF2-SHA-512, 250000 rounds and AES-GCM", async ({
    page,
    baseURL,
    apiURL,
  }) => {
    const { upload } = await firstSignIn(page, baseURL!, apiURL);

    const { publicKey, entries } = sentKey(upload);
    const privateKey = await unwrap(passwords.first, entries[0]);
    expect(privateKey.kty).toBe("EC");
    expect(privateKey.crv).toBe("P-521");
    expect(typeof privateKey.d).toBe("string");
    expect(privateKey.x).toBe(publicKey.x);
    expect(privateKey.y).toBe(publicKey.y);
  });

  test("holds the same private key a second time, which only the backup password opens", async ({
    page,
    baseURL,
    apiURL,
  }) => {
    const { upload } = await firstSignIn(page, baseURL!, apiURL);

    const { entries } = sentKey(upload);
    const first = await unwrap(passwords.first, entries[0]);
    const second = await unwrap(passwords.second, entries[1]);
    expect(second.d).toBe(first.d);
    await expect(unwrap(passwords.first, entries[1])).rejects.toThrow();
  });

  test("cannot be opened with the wrong password, nor when a byte of the data is changed", async ({
    page,
    baseURL,
    apiURL,
  }) => {
    const { upload } = await firstSignIn(page, baseURL!, apiURL);

    const { entries } = sentKey(upload);
    await expect(unwrap(passwords.second, entries[0])).rejects.toThrow();
    await expect(
      unwrap(passwords.first, damaged(entries[0])),
    ).rejects.toThrow();
    await expect(unwrap(passwords.first, entries[0])).resolves.toBeTruthy();
  });

  test("is accepted when both passwords are the same (known quirk)", async ({
    page,
    baseURL,
    apiURL,
  }) => {
    const { upload } = await firstSignIn(page, baseURL!, apiURL, {
      first: passwords.first,
      second: passwords.first,
    });

    const { entries } = sentKey(upload);
    expect(entries).toHaveLength(2);
    const one = await unwrap(passwords.first, entries[0]);
    const two = await unwrap(passwords.first, entries[1]);
    expect(two.d).toBe(one.d);
    expect(entries[0].salt).not.toBe(entries[1].salt);
  });

  test("is a different key each time the same user signs in for the first time", async ({
    browser,
    baseURL,
    apiURL,
  }) => {
    const sent = [];
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const context = await browser.newContext({ baseURL });
      try {
        const page = await context.newPage();
        const { upload } = await firstSignIn(page, baseURL!, apiURL);
        sent.push(sentKey(upload));
      } finally {
        await context.close();
      }
    }

    expect(sent[0].publicKey.x).not.toBe(sent[1].publicKey.x);
    expect(sent[0].key.publicKeyFingerprint).not.toBe(
      sent[1].key.publicKeyFingerprint,
    );
    expect(sent[0].saltPublicKey.x).not.toBe(sent[1].saltPublicKey.x);
    expect(sent[0].entries[0].salt).not.toBe(sent[1].entries[0].salt);
  });
});

test.describe("the sign-in a first sign-in stores", () => {
  test("holds the key pair which was uploaded: both halves and the salt key", async ({
    page,
    baseURL,
    apiURL,
  }) => {
    const { upload } = await firstSignIn(page, baseURL!, apiURL, passwords, {
      redirectPath: landingPath,
    });
    await page.waitForURL(`${baseURL}${landingPath}`);

    const keys = await storedKeys(page);

    const sent = sentKey(upload);
    expect(keys.publicKey.x).toBe(sent.publicKey.x);
    expect(keys.publicKey.y).toBe(sent.publicKey.y);
    expect(keys.publicKey).not.toHaveProperty("d");
    expect(keys.privateKey.key_ops).toEqual(["deriveKey"]);
    expect(keys.privateKey.d).toBe(
      (await unwrap(passwords.first, sent.entries[0])).d,
    );
    expect(keys.saltPublicKey.x).toBe(sent.saltPublicKey.x);
    expect(keys.saltPublicKey.y).toBe(sent.saltPublicKey.y);
  });
});

test.describe("a first sign-in whose key is refused by the server", () => {
  test("leaves the form with the unknown error and stores no sign-in", async ({
    page,
    baseURL,
    apiURL,
  }) => {
    const { model, uploads } = await openCard(page, baseURL!, apiURL, {
      upload: { status: 500 },
    });

    await model.signIn(passwords.first, passwords.second);

    await expect(model.field("password")).toContainText(texts.unknownError);
    expect(uploads.uploads()).toHaveLength(1);
    expect(await stored(page)).toBeNull();
    await expect(model.form).toBeVisible();
  });
});
