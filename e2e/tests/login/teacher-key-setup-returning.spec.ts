import { expect, test } from "../../helpers";
import {
  callbackPath,
  keyFixture,
  landingPath,
  openCard,
  passwords,
  stored,
  texts,
  waitForStored,
} from "./teacher-key-setup-helpers";
import { UserType } from "@/api/collimator/generated/models";

/** The login answer can name a type the generated client does not list. */
const studentType = "STUDENT" as unknown as UserType;

test.describe("the sign-in of a returning teacher", () => {
  test("opens with the right password without uploading anything", async ({
    page,
    baseURL,
    apiURL,
  }) => {
    const key = await keyFixture([passwords.first], 7);
    const { model, uploads } = await openCard(page, baseURL!, apiURL, {
      login: { keyPair: key.dto },
      redirectPath: landingPath,
    });

    await model.signIn(passwords.first);

    await page.waitForURL(`${baseURL}${landingPath}`);
    const state = await waitForStored(page);
    expect(state.keyPairId).toBe(7);
    expect(state.publicKeyX).toBe(key.publicKey.x);
    expect(state.publicKeyY).toBe(key.publicKey.y);
    expect(state.hasPrivateKey).toBe(true);
    expect(uploads.uploads()).toHaveLength(0);
  });

  test("submits with the Enter key in the password field", async ({
    page,
    baseURL,
    apiURL,
  }) => {
    const key = await keyFixture([passwords.first], 7);
    const { model } = await openCard(page, baseURL!, apiURL, {
      login: { keyPair: key.dto },
      redirectPath: landingPath,
    });

    await model.password.fill(passwords.first);
    await model.password.press("Enter");

    await page.waitForURL(`${baseURL}${landingPath}`);
    expect((await waitForStored(page)).keyPairId).toBe(7);
  });

  test("opens with the second password of the key too", async ({
    page,
    baseURL,
    apiURL,
  }) => {
    const key = await keyFixture([passwords.first, passwords.second], 9);
    const { model } = await openCard(page, baseURL!, apiURL, {
      login: { keyPair: key.dto },
      redirectPath: landingPath,
    });

    await model.signIn(passwords.second);

    await page.waitForURL(`${baseURL}${landingPath}`);
    const state = await waitForStored(page);
    expect(state.keyPairId).toBe(9);
    expect(state.publicKeyX).toBe(key.publicKey.x);
  });

  test("tells a wrong password so, stays on the page and stores nothing", async ({
    page,
    baseURL,
    apiURL,
  }) => {
    const key = await keyFixture([passwords.first], 7);
    const { model, uploads } = await openCard(page, baseURL!, apiURL, {
      login: { keyPair: key.dto },
      redirectPath: landingPath,
    });

    await model.signIn("not-the-password");

    await expect(model.field("password")).toContainText(texts.decryptionFailed);
    expect(page.url()).toContain(callbackPath);
    expect(await stored(page)).toBeNull();
    expect(uploads.uploads()).toHaveLength(0);
  });

  test("opens with the right password on the same form after a wrong one", async ({
    page,
    baseURL,
    apiURL,
  }) => {
    const key = await keyFixture([passwords.first], 7);
    const { model } = await openCard(page, baseURL!, apiURL, {
      login: { keyPair: key.dto },
      redirectPath: landingPath,
    });
    await model.signIn("not-the-password");
    await expect(model.field("password")).toContainText(texts.decryptionFailed);

    await model.signIn(passwords.first);

    await page.waitForURL(`${baseURL}${landingPath}`);
    expect((await waitForStored(page)).keyPairId).toBe(7);
  });

  test("takes the error of a wrong password away as soon as the field is edited", async ({
    page,
    baseURL,
    apiURL,
  }) => {
    const key = await keyFixture([passwords.first], 7);
    const { model } = await openCard(page, baseURL!, apiURL, {
      login: { keyPair: key.dto },
    });
    await model.signIn("not-the-password");
    await expect(model.field("password")).toContainText(texts.decryptionFailed);

    await model.password.fill("another-try");

    await expect(model.field("password")).not.toContainText(
      texts.decryptionFailed,
    );
    expect(page.url()).toContain(callbackPath);
  });

  test("tells a wrong password for a key without private keys", async ({
    page,
    baseURL,
    apiURL,
  }) => {
    const key = await keyFixture([], 7);
    const { model } = await openCard(page, baseURL!, apiURL, {
      login: { keyPair: key.dto },
    });

    await model.signIn(passwords.first);

    await expect(model.field("password")).toContainText(texts.decryptionFailed);
    expect(await stored(page)).toBeNull();
  });

  test("shows the unknown error and logs it when the stored public key is not readable", async ({
    page,
    baseURL,
    apiURL,
  }) => {
    const key = await keyFixture([passwords.first], 7);
    const { model, errors } = await openCard(page, baseURL!, apiURL, {
      login: { keyPair: { ...key.dto, publicKey: "not json" } },
    });

    await model.signIn(passwords.first);

    await expect(model.field("password")).toContainText(texts.unknownError);
    await expect
      .poll(() =>
        errors.texts().some((text) => text.startsWith(texts.consoleError)),
      )
      .toBe(true);
    expect(page.url()).toContain(callbackPath);
    expect(await stored(page)).toBeNull();
  });
});

test.describe("the sign-in of an account that is not a teacher", () => {
  test("refuses the account of a student on a first sign-in", async ({
    page,
    baseURL,
    apiURL,
  }) => {
    const first = await openCard(page, baseURL!, apiURL, {
      login: { type: studentType },
    });

    await first.model.signIn(passwords.first, passwords.second);

    await expect(first.model.field("password")).toContainText(
      texts.unknownError,
    );
    expect(first.uploads.uploads()).toHaveLength(0);
    expect(await stored(page)).toBeNull();
  });

  test("refuses the account of a returning student", async ({
    page,
    baseURL,
    apiURL,
  }) => {
    const key = await keyFixture([passwords.first], 7);
    const { model, uploads } = await openCard(page, baseURL!, apiURL, {
      login: { type: studentType, keyPair: key.dto },
    });

    await model.signIn(passwords.first);

    await expect(model.field("password")).toContainText(texts.unknownError);
    expect(uploads.uploads()).toHaveLength(0);
    expect(await stored(page)).toBeNull();
  });
});
