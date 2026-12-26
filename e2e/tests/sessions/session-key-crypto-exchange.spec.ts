import { createHash } from "crypto";
import { expect, test } from "../../helpers";
import {
  expectedFingerprint,
  fingerprintOf,
  makeDesk,
  newPair,
  subtle,
  teacherDecrypt,
  teacherEncrypt,
  teacherSharedKey,
} from "./session-key-crypto-helpers";

const fingerprintMessage = "The fingerprint does not match the public key.";

test.describe("student key pair: the key shared with the teacher", () => {
  test("derives the key which the teacher derives, so messages travel both ways", async () => {
    const student = await newPair();
    const desk = await makeDesk();
    const shared = await student.deriveSharedEphemeralKey(
      desk.publicKey,
      desk.fingerprint,
    );
    const teacherKey = await teacherSharedKey(
      desk,
      await student.exportPublicKey(),
    );

    const toTeacher = await shared.encryptString("from the student");
    const toStudent = await teacherEncrypt(teacherKey, "from the teacher");

    expect(
      new TextDecoder().decode(await teacherDecrypt(teacherKey, toTeacher)),
    ).toBe("from the student");
    expect(await shared.decryptString(toStudent)).toBe("from the teacher");
  });

  test("derives a different shared key for every student", async () => {
    const desk = await makeDesk();
    const first = await (
      await newPair()
    ).deriveSharedEphemeralKey(desk.publicKey, desk.fingerprint);
    const second = await (
      await newPair()
    ).deriveSharedEphemeralKey(desk.publicKey, desk.fingerprint);

    const message = await first.encryptString("only for the first");

    await expect(second.decryptString(message)).rejects.toThrow();
  });

  test("does not read the key pair's own messages with the shared key", async () => {
    const student = await newPair();
    const desk = await makeDesk();
    const shared = await student.deriveSharedEphemeralKey(
      desk.publicKey,
      desk.fingerprint,
    );

    const own = await student.encryptString("kept in the browser");

    await expect(shared.decryptString(own)).rejects.toThrow();
  });

  test("refuses a fingerprint which belongs to another key, with a clear message", async () => {
    const student = await newPair();
    const desk = await makeDesk();
    const other = await makeDesk();

    await expect(
      student.deriveSharedEphemeralKey(desk.publicKey, other.fingerprint),
    ).rejects.toThrow(fingerprintMessage);
  });

  test("refuses an empty fingerprint, with a clear message", async () => {
    const student = await newPair();
    const desk = await makeDesk();

    await expect(
      student.deriveSharedEphemeralKey(desk.publicKey, ""),
    ).rejects.toThrow(fingerprintMessage);
  });

  test("refuses a fingerprint which differs by one character, with a clear message", async () => {
    const student = await newPair();
    const desk = await makeDesk();
    const last = desk.fingerprint.slice(-1);
    const altered = `${desk.fingerprint.slice(0, -1)}${last === "A" ? "B" : "A"}`;

    await expect(
      student.deriveSharedEphemeralKey(desk.publicKey, altered),
    ).rejects.toThrow(fingerprintMessage);
  });

  test("refuses a key of the student's own as the teacher's, when the fingerprint is the teacher's", async () => {
    const student = await newPair();
    const desk = await makeDesk();

    await expect(
      student.deriveSharedEphemeralKey(
        await student.exportPublicKey(),
        desk.fingerprint,
      ),
    ).rejects.toThrow(fingerprintMessage);
  });

  test("refuses a teacher key on another curve, even with its own right fingerprint", async () => {
    const student = await newPair();
    const desk = await makeDesk("P-256");
    expect(desk.fingerprint).toBe(await fingerprintOf(desk.publicKey));

    const attempt = student.deriveSharedEphemeralKey(
      desk.publicKey,
      desk.fingerprint,
    );

    await expect(attempt).rejects.toThrow();
    await expect(attempt).rejects.not.toThrow(fingerprintMessage);
  });

  test("cannot export the shared key", async () => {
    const student = await newPair();
    const desk = await makeDesk();
    const shared = await student.deriveSharedEphemeralKey(
      desk.publicKey,
      desk.fingerprint,
    );

    const key = (shared as unknown as { key: CryptoKey }).key;

    expect(key.extractable).toBe(false);
    await expect(subtle.exportKey("raw", key)).rejects.toThrow();
  });

  test("computes the fingerprint as the base64url SHA-512 of x, an at sign and y, 86 characters long", async () => {
    const x = "AQfgOpd_xYz-9ABCdefGHI";
    const y = "Zy-x_wvuTSRQPonmLKJihg";

    const fingerprint = await fingerprintOf({ kty: "EC", crv: "P-521", x, y });

    expect(fingerprint).toBe(expectedFingerprint(x, y));
    expect(fingerprint).toHaveLength(86);
    expect(fingerprint).not.toMatch(/[+/=]/);
  });

  test("gives a public and a private key of one pair the same fingerprint", async () => {
    const student = await newPair();
    const { privateKey, publicKey } = await student.exportUnprotected();

    expect(await fingerprintOf(privateKey)).toBe(
      await fingerprintOf(publicKey),
    );
  });

  test("changes the fingerprint when x or y changes, and ignores every other member", async () => {
    const base = { kty: "EC", crv: "P-521", x: "xxxx", y: "yyyy" };
    const reference = await fingerprintOf(base);

    expect(await fingerprintOf({ ...base, x: "xxxz" })).not.toBe(reference);
    expect(await fingerprintOf({ ...base, y: "yyyz" })).not.toBe(reference);
    expect(
      await fingerprintOf({ ...base, crv: "P-256", d: "secret", ext: true }),
    ).toBe(reference);
  });

  test("gives every key without x and y the fingerprint of the text undefined@undefined", async () => {
    const expected = createHash("sha512")
      .update("undefined@undefined")
      .digest("base64url");

    expect(await fingerprintOf({ kty: "EC" })).toBe(expected);
    expect(await fingerprintOf({ kty: "oct", k: "abc" })).toBe(expected);
  });
});
