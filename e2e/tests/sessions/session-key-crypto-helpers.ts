import { createHash } from "crypto";
import { subtle as nodeSubtle } from "crypto";
import KeyPair from "@/utilities/crypto/KeyPair";
import StudentKeyPair from "@/utilities/crypto/StudentKeyPair";

export const subtle = nodeSubtle as SubtleCrypto;

export const ivSize = 12;
export const tagSize = 16;

export const newPair = (): Promise<StudentKeyPair> =>
  StudentKeyPair.generate(subtle);

export const fingerprintOf = (key: JsonWebKey): Promise<string> =>
  KeyPair.getJsonWebKeyKeyFingerprint(subtle, key);

/** The fingerprint of a key, worked out here: base64url of SHA-512 of x@y. */
export const expectedFingerprint = (x: unknown, y: unknown): string =>
  createHash("sha512").update(`${x}@${y}`).digest("base64url");

export const bytes = (...values: number[]): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(values);

export const textBytes = (text: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(new TextEncoder().encode(text));

/** A copy of the message with one byte changed. */
export const flipped = (
  message: Uint8Array,
  index: number,
): Uint8Array<ArrayBuffer> => {
  const copy = Uint8Array.from(message);
  copy[index] ^= 0xff;

  return copy;
};

export type Desk = {
  publicKey: JsonWebKey;
  fingerprint: string;
  privateKey: CryptoKey;
};

/** A teacher key made with plain WebCrypto, as the teacher's machine holds it. */
export const makeDesk = async (curve = "P-521"): Promise<Desk> => {
  const pair = await subtle.generateKey(
    { name: "ECDH", namedCurve: curve },
    true,
    ["deriveKey"],
  );
  const publicKey = await subtle.exportKey("jwk", pair.publicKey);

  return {
    publicKey,
    fingerprint: await fingerprintOf(publicKey),
    privateKey: pair.privateKey,
  };
};

/** The key the teacher's machine derives for a student's public key. */
export const teacherSharedKey = async (
  desk: Desk,
  studentPublicKey: JsonWebKey,
): Promise<CryptoKey> => {
  const imported = await subtle.importKey(
    "jwk",
    studentPublicKey,
    { name: "ECDH", namedCurve: "P-521" },
    true,
    [],
  );

  return subtle.deriveKey(
    { name: "ECDH", public: imported },
    desk.privateKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
};

/** What the teacher's machine does with a message: IV first, then the rest. */
export const teacherDecrypt = (
  key: CryptoKey,
  message: Uint8Array,
): Promise<ArrayBuffer> =>
  subtle.decrypt(
    { name: "AES-GCM", iv: message.slice(0, ivSize), tagLength: 128 },
    key,
    message.slice(ivSize),
  );

export const teacherEncrypt = async (
  key: CryptoKey,
  text: string,
): Promise<Uint8Array> => {
  const iv = crypto.getRandomValues(new Uint8Array(ivSize));
  const body = new Uint8Array(
    await subtle.encrypt(
      { name: "AES-GCM", iv, tagLength: 128 },
      key,
      new TextEncoder().encode(text),
    ),
  );
  const message = new Uint8Array(iv.length + body.length);
  message.set(iv, 0);
  message.set(body, iv.length);

  return message;
};
