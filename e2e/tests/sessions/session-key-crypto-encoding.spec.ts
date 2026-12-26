import { expect, test } from "../../helpers";
import { bytes } from "./session-key-crypto-helpers";
import * as barrel from "@/utilities/crypto";
import {
  decodeBase64,
  decodeBase64Url,
  encodeBase64,
  encodeBase64Url,
} from "@/utilities/crypto/base64";

test.describe("base64 helpers of the crypto utilities", () => {
  test("round-trips every byte value", () => {
    const all = Uint8Array.from({ length: 256 }, (_, index) => index);

    const text = encodeBase64(all);

    expect(Array.from(decodeBase64(text))).toEqual(Array.from(all));
  });

  test("encodes known values and the empty input", () => {
    expect(encodeBase64(new TextEncoder().encode("foo"))).toBe("Zm9v");
    expect(encodeBase64(new TextEncoder().encode("fo"))).toBe("Zm8=");
    expect(encodeBase64(new TextEncoder().encode("f"))).toBe("Zg==");
    expect(encodeBase64(new Uint8Array(0))).toBe("");
    expect(Array.from(decodeBase64(""))).toEqual([]);
    expect(Array.from(decodeBase64("Zm9v"))).toEqual([102, 111, 111]);
  });

  test("encodes a Uint8Array and an ArrayBuffer alike, and only the bytes of a view", () => {
    const source = Uint8Array.from([1, 2, 3, 250, 251, 252]);

    expect(encodeBase64(source.buffer)).toBe(encodeBase64(source));
    expect(encodeBase64(source.subarray(3))).toBe(
      encodeBase64(Uint8Array.from([250, 251, 252])),
    );
  });

  test("uses a dash and an underscore, and no padding, in the URL form", () => {
    const input = bytes(0xfb, 0xff, 0xbf);

    expect(encodeBase64(input)).toBe("+/+/");
    expect(encodeBase64Url(input)).toBe("-_-_");
    expect(encodeBase64Url(bytes(0xfb, 0xff))).toBe("-_8");
    expect(encodeBase64Url(bytes(0xfb))).toBe("-w");
  });

  test("decodes the URL form with and without padding", () => {
    expect(Array.from(decodeBase64Url("-_-_"))).toEqual([0xfb, 0xff, 0xbf]);
    expect(Array.from(decodeBase64Url("-_8"))).toEqual([0xfb, 0xff]);
    expect(Array.from(decodeBase64Url("-_8="))).toEqual([0xfb, 0xff]);
    expect(Array.from(decodeBase64Url("-w"))).toEqual([0xfb]);
    expect(Array.from(decodeBase64Url("-w=="))).toEqual([0xfb]);
  });

  test("round-trips random bytes of every length in the URL form", () => {
    for (let length = 0; length < 70; length++) {
      const input = crypto.getRandomValues(new Uint8Array(length));

      const text = encodeBase64Url(input);

      expect(text).not.toMatch(/[+/=]/);
      expect(Array.from(decodeBase64Url(text))).toEqual(Array.from(input));
    }
  });

  test("refuses text which is not base64", () => {
    expect(() => decodeBase64Url("A")).toThrow();
    expect(() => decodeBase64Url("ab$d")).toThrow();
    expect(() => decodeBase64("ab$d")).toThrow();
  });

  test("exports decodeBase64 and encodeBase64Url from the barrel, and no other base64 helper", () => {
    const names = Object.keys(barrel).filter((name) => name !== "default");

    expect(names).toEqual(
      expect.arrayContaining([
        "EphemeralKey",
        "KeyPair",
        "PasswordDerivedKey",
        "StudentKeyPair",
        "SymmetricKey",
        "TeacherKeyPair",
        "decodeBase64",
        "encodeBase64Url",
      ]),
    );
    expect(names).toHaveLength(8);
    expect(names).not.toContain("encodeBase64");
    expect(names).not.toContain("decodeBase64Url");
    expect(barrel.decodeBase64).toBe(decodeBase64);
    expect(barrel.encodeBase64Url).toBe(encodeBase64Url);
  });
});
