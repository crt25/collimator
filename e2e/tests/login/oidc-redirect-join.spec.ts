import { expect, test } from "../../helpers";
import { TokenClaims } from "./oidc-redirect-helpers";
import {
  signInTeacherWithSockets,
  studentAuthenticationToken,
  studentId,
} from "./oidc-redirect-join-helpers";

/**
 * The id token of a signed-in student is checked by the teacher's page, against
 * the key set of the provider, when the student joins a session. The check
 * lives in the same module as the callback (`verifyJwtToken`).
 */
test.describe("the id token of a student which a teacher's page checks", () => {
  test("is accepted when it is signed by the provider for this app, and the student gets a token", async ({
    page,
    baseURL,
    apiURL,
  }) => {
    const teacher = await signInTeacherWithSockets(page, baseURL!, apiURL);
    const { message, decryptAnswer } = await teacher.requestFrom(
      await teacher.provider.sign({ name: "Joining Student" }),
    );

    teacher.sockets.push(message);

    await expect.poll(() => teacher.sockets.answers().length).toBe(1);
    const [answer] = teacher.sockets.answers();
    expect(answer.studentId).toBe(studentId);
    expect(answer.socketId).toBe("socket-of-the-student");
    expect(answer.pseudonym).toEqual(expect.any(String));
    expect(await decryptAnswer(answer)).toBe(studentAuthenticationToken);
  });

  const refused: [string, TokenClaims, string][] = [
    [
      "is refused when it was issued for another application",
      { aud: "another-client" },
      'unexpected "aud" claim value',
    ],
    [
      "is refused when it has expired",
      { exp: Math.floor(Date.now() / 1000) - 3600 },
      '"exp" claim timestamp check failed',
    ],
    [
      "is refused when it is signed with a key the provider does not publish",
      { unknownKey: true },
      "signature verification failed",
    ],
  ];

  for (const [title, claims, error] of refused) {
    test(title, async ({ page, baseURL, apiURL }) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      const teacher = await signInTeacherWithSockets(page, baseURL!, apiURL);
      const { message } = await teacher.requestFrom(
        await teacher.provider.sign(claims),
      );

      teacher.sockets.push(message);

      await expect.poll(() => errors.join("\n")).toContain(error);
      expect(teacher.sockets.answers()).toEqual([]);
    });
  }
});
