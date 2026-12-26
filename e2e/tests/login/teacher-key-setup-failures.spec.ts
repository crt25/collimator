import { expect, test } from "../../helpers";
import {
  callbackPath,
  landingPath,
  openCard,
  passwords,
  stored,
  texts,
  waitForStored,
  watchNavigations,
} from "./teacher-key-setup-helpers";

test.describe("a first sign-in whose key cannot be uploaded", () => {
  test("shows the unknown error, logs it and stores nothing when the server fails", async ({
    page,
    baseURL,
    apiURL,
  }) => {
    const { model, uploads, errors } = await openCard(page, baseURL!, apiURL, {
      upload: { status: 500 },
    });

    await model.signIn(passwords.first, passwords.second);

    await expect(model.field("password")).toContainText(texts.unknownError);
    expect(uploads.uploads()).toHaveLength(1);
    expect(
      errors.texts().some((text) => text.startsWith(texts.consoleError)),
    ).toBe(true);
    expect(page.url()).toContain(callbackPath);
    expect(await stored(page)).toBeNull();
  });

  test("shows the unknown error when the connection drops", async ({
    page,
    baseURL,
    apiURL,
  }) => {
    const { model, uploads } = await openCard(page, baseURL!, apiURL, {
      upload: { abort: true },
    });

    await model.signIn(passwords.first, passwords.second);

    await expect(model.field("password")).toContainText(texts.unknownError);
    expect(uploads.uploads()).toHaveLength(1);
    expect(page.url()).toContain(callbackPath);
    expect(await stored(page)).toBeNull();
  });

  test("signs in with a fresh key when the upload is repeated after the server recovered", async ({
    page,
    baseURL,
    apiURL,
  }) => {
    const { model, uploads } = await openCard(page, baseURL!, apiURL, {
      redirectPath: landingPath,
      upload: { status: 500 },
    });
    await model.signIn(passwords.first, passwords.second);
    await expect(model.field("password")).toContainText(texts.unknownError);
    uploads.answer({ keyPairId: 88 });

    await model.submit.click();

    await page.waitForURL(`${baseURL}${landingPath}`);
    expect(uploads.uploads()).toHaveLength(2);
    const [first, second] = uploads
      .uploads()
      .map(
        (upload) => (JSON.parse(upload.body.key.publicKey) as { x: string }).x,
      );
    expect(first).not.toBe(second);
    const state = await waitForStored(page);
    expect(state.keyPairId).toBe(88);
    expect(state.publicKeyX).toBe(second);
  });

  test("leaves for the sign-out page, without a field error, when the token is refused", async ({
    page,
    baseURL,
    apiURL,
  }) => {
    const navigations = watchNavigations(page);
    const { model } = await openCard(page, baseURL!, apiURL, {
      upload: { status: 401 },
    });

    await model.signIn(passwords.first, passwords.second);

    await expect
      .poll(() => navigations.urls().some((url) => url.includes("/logout")))
      .toBe(true);
    expect(await stored(page)).toBeNull();
  });
});
