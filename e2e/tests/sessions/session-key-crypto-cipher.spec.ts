import { expect, test } from "../../helpers";
import {
  flipped,
  ivSize,
  newPair,
  subtle,
  tagSize,
  textBytes,
} from "./session-key-crypto-helpers";
import KeyPair from "@/utilities/crypto/KeyPair";
import StudentKeyPair from "@/utilities/crypto/StudentKeyPair";

test.describe("student key pair: encrypting and decrypting", () => {
  test("exports a P-521 public key, a different P-521 salt key and a private key which holds a secret", async () => {
    const pair = await newPair();

    const publicKey = await pair.exportPublicKey();
    const salt = await pair.exportSaltPublicKey();
    const { privateKey, publicKey: pairedPublic } =
      await pair.exportUnprotected();

    expect(publicKey).toMatchObject({ kty: "EC", crv: "P-521" });
    expect(publicKey.d).toBeUndefined();
    expect(salt).toMatchObject({ kty: "EC", crv: "P-521" });
    expect(salt.d).toBeUndefined();
    expect(salt.x).not.toBe(publicKey.x);
    expect(salt.y).not.toBe(publicKey.y);
    expect(privateKey).toMatchObject({ kty: "EC", crv: "P-521" });
    expect(privateKey.d).toEqual(expect.any(String));
    expect(privateKey.x).toBe(publicKey.x);
    expect(pairedPublic).toEqual(publicKey);
  });

  test("gives every generated pair its own keys", async () => {
    const first = await newPair();
    const second = await newPair();

    expect((await first.exportPublicKey()).x).not.toBe(
      (await second.exportPublicKey()).x,
    );
    expect((await first.exportSaltPublicKey()).x).not.toBe(
      (await second.exportSaltPublicKey()).x,
    );
  });

  for (const [name, text] of [
    ["an empty string", ""],
    ["plain text", "Hello, teacher."],
    ["multi-byte text", "Grüße 你好 🎓 ñ"],
    ["a long text", "x".repeat(100_000)],
  ] as const) {
    test(`decrypts ${name} to the string which was encrypted`, async () => {
      const pair = await newPair();

      const message = await pair.encryptString(text);

      expect(await pair.decryptString(message)).toBe(text);
    });
  }

  test("encodes a string as UTF-8 before it is encrypted", async () => {
    const pair = await newPair();
    const text = "Grüße 你好";

    const message = await pair.encryptString(text);

    const plain = new Uint8Array(await pair.decrypt(message));
    expect(Array.from(plain)).toEqual(Array.from(textBytes(text)));
  });

  test("builds a message from a 12 byte IV, the ciphertext and a 16 byte tag", async () => {
    const pair = await newPair();
    const input = textBytes("twenty bytes of text");

    const message = await pair.encrypt(input);

    expect(message).toBeInstanceOf(Uint8Array);
    expect(message.length).toBe(ivSize + input.length + tagSize);
    expect(
      Array.from(message.slice(ivSize, ivSize + input.length)),
    ).not.toEqual(Array.from(input));
  });

  test("puts a new random IV and so a new ciphertext on every message", async () => {
    const pair = await newPair();
    const input = textBytes("the same input");

    const messages = await Promise.all(
      Array.from({ length: 50 }, () => pair.encrypt(input)),
    );

    const ivs = new Set(
      messages.map((message) => message.slice(0, ivSize).join(",")),
    );
    const bodies = new Set(
      messages.map((message) => message.slice(ivSize).join(",")),
    );
    expect(ivs.size).toBe(50);
    expect(bodies.size).toBe(50);
    for (const message of messages) {
      expect(message.slice(0, ivSize).some((value) => value !== 0)).toBe(true);
    }
  });

  for (const [name, index] of [
    ["the first byte of the IV", 0],
    ["the first byte of the ciphertext", ivSize],
    ["the last byte of the tag", -1],
  ] as const) {
    test(`refuses a message in which ${name} was changed`, async () => {
      const pair = await newPair();
      const message = await pair.encryptString("authentic message");

      const altered = flipped(
        message,
        index < 0 ? message.length + index : index,
      );

      await expect(pair.decrypt(altered)).rejects.toThrow();
      await expect(pair.decryptString(altered)).rejects.toThrow();
      expect(await pair.decryptString(message)).toBe("authentic message");
    });
  }

  for (const length of [0, 11, 12, 27]) {
    test(`refuses a message cut to ${length} bytes`, async () => {
      const pair = await newPair();
      const message = await pair.encryptString("authentic message");

      await expect(pair.decrypt(message.slice(0, length))).rejects.toThrow();
    });
  }

  test("lets a key pair decrypt only its own messages", async () => {
    const first = await newPair();
    const second = await newPair();
    const message = await first.encryptString("for the first only");

    await expect(second.decryptString(message)).rejects.toThrow();
    expect(await first.decryptString(message)).toBe("for the first only");
  });

  test("restores a key pair which decrypts what the original encrypted", async () => {
    const original = await newPair();
    const message = await original.encryptString("kept over a reload");
    const exported = await original.exportUnprotected();
    const salt = await original.exportSaltPublicKey();

    const restored = await StudentKeyPair.create(
      subtle,
      await KeyPair.importUnprotected(subtle, exported),
      await subtle.importKey("jwk", salt, KeyPair.ImportAlgorithm, true, []),
    );

    expect(await restored.decryptString(message)).toBe("kept over a reload");
    expect(await restored.exportPublicKey()).toEqual(
      await original.exportPublicKey(),
    );
    expect(
      await original.decryptString(await restored.encryptString("back")),
    ).toBe("back");
  });

  test("cannot decrypt with the same private key and another salt key", async () => {
    const original = await newPair();
    const message = await original.encryptString("salted");
    const exported = await original.exportUnprotected();

    const saltless = await StudentKeyPair.create(
      subtle,
      await KeyPair.importUnprotected(subtle, exported),
      await KeyPair.generateRandomPublicKey(subtle),
    );

    await expect(saltless.decryptString(message)).rejects.toThrow();
  });
});
