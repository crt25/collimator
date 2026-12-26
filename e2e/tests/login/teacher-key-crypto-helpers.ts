/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { Page } from "@playwright/test";
import { expect } from "../../helpers";
import { authenticationKey } from "./oidc-redirect-helpers";
import {
  openCard,
  passwords,
  SignInTest,
  Upload,
  waitForStored,
} from "./teacher-key-setup-helpers";
import { AuthenticationResponseDto } from "@/api/collimator/generated/models";

/**
 * Everything here is written against the wire format with Node's own
 * crypto, not with the classes of the app, so that a change in the app's
 * format shows up as a difference.
 */
const subtle = globalThis.crypto.subtle;

type KeyDto = NonNullable<AuthenticationResponseDto["keyPair"]>;
export type WrappedKey = { salt: string; encryptedPrivateKey: string };

export const iterations = 250_000;
const ivBytes = 12;

const bytesOf = (text: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(Buffer.from(text, "base64"));
export const base64Of = (bytes: Uint8Array): string =>
  Buffer.from(bytes).toString("base64");

/** The SHA-512 over `x@y` of a public key, as base64url without padding. */
export const fingerprintOfPoint = async (key: {
  x?: string;
  y?: string;
}): Promise<string> =>
  Buffer.from(
    await subtle.digest(
      "SHA-512",
      new TextEncoder().encode(`${key.x}@${key.y}`),
    ),
  ).toString("base64url");

/** The AES key a password and a salt give. */
const passwordKey = async (
  password: string,
  salt: Uint8Array<ArrayBuffer>,
): Promise<CryptoKey> => {
  const material = await subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveKey"],
  );

  return subtle.deriveKey(
    { name: "PBKDF2", salt, iterations, hash: "SHA-512" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
};

/** Opens a wrapped private key: the 12 byte IV is in front of the data. */
export const unwrap = async (
  password: string,
  entry: WrappedKey,
): Promise<JsonWebKey> => {
  const key = await passwordKey(password, bytesOf(entry.salt));
  const data = bytesOf(entry.encryptedPrivateKey);
  const plain = await subtle.decrypt(
    { name: "AES-GCM", iv: data.slice(0, ivBytes), tagLength: 128 },
    key,
    data.slice(ivBytes),
  );

  return JSON.parse(new TextDecoder().decode(plain)) as JsonWebKey;
};

/** Wraps a private key the way the app is expected to. */
export const wrap = async (
  privateKey: JsonWebKey,
  password: string,
  salt: Uint8Array<ArrayBuffer>,
): Promise<WrappedKey> => {
  const key = await passwordKey(password, salt);
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(ivBytes));
  const cipher = new Uint8Array(
    await subtle.encrypt(
      { name: "AES-GCM", iv, tagLength: 128 },
      key,
      new TextEncoder().encode(JSON.stringify(privateKey)),
    ),
  );
  const all = new Uint8Array(iv.byteLength + cipher.byteLength);
  all.set(iv, 0);
  all.set(cipher, iv.byteLength);

  return { salt: base64Of(salt), encryptedPrivateKey: base64Of(all) };
};

/** The wrapped key with one byte of the data changed. */
export const damaged = (entry: WrappedKey): WrappedKey => {
  const data = bytesOf(entry.encryptedPrivateKey);
  data[data.length - 1] ^= 0xff;

  return { ...entry, encryptedPrivateKey: base64Of(data) };
};

export const generatedPair = async () => {
  const pair = await subtle.generateKey(
    { name: "ECDH", namedCurve: "P-521" },
    true,
    ["deriveKey"],
  );

  return {
    publicKey: await subtle.exportKey("jwk", pair.publicKey),
    privateKey: await subtle.exportKey("jwk", pair.privateKey),
  };
};

export type OwnKey = {
  dto: KeyDto;
  publicKey: JsonWebKey;
  privateKey: JsonWebKey;
  saltPublicKey: JsonWebKey;
  entries: WrappedKey[];
};

/**
 * A stored key made without the app's classes: one wrapped private key for
 * each password, each with its own salt (16 bytes unless `saltBytes` says
 * otherwise).
 */
export const ownKey = async (
  passwordList: string[],
  options: { id?: number; saltBytes?: number[] } = {},
): Promise<OwnKey> => {
  const { publicKey, privateKey } = await generatedPair();
  const { publicKey: saltPublicKey } = await generatedPair();
  const entries: WrappedKey[] = [];
  for (const [index, password] of passwordList.entries()) {
    const salt = globalThis.crypto.getRandomValues(
      new Uint8Array(options.saltBytes?.[index] ?? 16),
    );
    entries.push(await wrap(privateKey, password, salt));
  }

  return {
    publicKey,
    privateKey,
    saltPublicKey,
    entries,
    dto: {
      id: options.id ?? 7,
      publicKey: JSON.stringify(publicKey),
      salt: base64Of(new TextEncoder().encode(JSON.stringify(saltPublicKey))),
      privateKeys: entries,
    } as KeyDto,
  };
};

/** The key which a first sign-in sent. */
export const sentKey = (upload: Upload) => {
  const key = upload.body.key;

  return {
    key,
    publicKey: JSON.parse(key.publicKey) as JsonWebKey,
    saltPublicKey: JSON.parse(
      new TextDecoder().decode(bytesOf(key.salt)),
    ) as JsonWebKey,
    entries: key.privateKeys as WrappedKey[],
  };
};

/** Types both passwords of a first sign-in and returns the key sent. */
export const firstSignIn = async (
  page: Page,
  baseURL: string,
  apiURL: string,
  typed: { first: string; second: string } = passwords,
  options: Parameters<typeof openCard>[3] = {},
): Promise<SignInTest & { upload: Upload }> => {
  const card = await openCard(page, baseURL, apiURL, options);
  await card.model.signIn(typed.first, typed.second);
  await expect.poll(() => card.uploads.uploads().length).toBe(1);

  return { ...card, upload: card.uploads.uploads()[0] };
};

/** What the page keeps of the key pair, as the app wrote it. */
export const storedKeys = async (page: Page) => {
  await waitForStored(page);

  return page.evaluate((key) => {
    const state = JSON.parse(window.localStorage.getItem(key) ?? "{}") as {
      keyPair: { publicKey: JsonWebKey; privateKey: JsonWebKey };
      saltPublicKey: JsonWebKey;
    };

    return {
      publicKey: state.keyPair.publicKey,
      privateKey: state.keyPair.privateKey,
      saltPublicKey: state.saltPublicKey,
    };
  }, authenticationKey);
};
