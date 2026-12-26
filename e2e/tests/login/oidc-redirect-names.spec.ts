import { expect, test } from "../../helpers";
import {
  OidcRedirectPageModel,
  signedIn,
  startCallback,
  waitForSignIn,
  watchErrors,
  watchLogins,
} from "./oidc-redirect-helpers";

test.describe("the name of the signed-in student", () => {
  const readable: [string, Record<string, unknown>, string][] = [
    [
      "is the name claim when there is one, before given and family name",
      { name: "Ada Lovelace", given_name: "X", family_name: "Y" },
      "Ada Lovelace",
    ],
    [
      "joins the given name and the family name when there is no name claim",
      { given_name: "Ada", family_name: "Lovelace" },
      "Ada Lovelace",
    ],
    [
      "reads the spellings of the Microsoft provider too",
      { givenname: "Ada", familyname: "Lovelace" },
      "Ada Lovelace",
    ],
    [
      "is the given name when it is the only part",
      { given_name: "Ada" },
      "Ada",
    ],
    [
      "is the family name when it is the only part",
      { family_name: "Lovelace" },
      "Lovelace",
    ],
  ];

  for (const [title, claims, expected] of readable) {
    test(title, async ({ page, baseURL }) => {
      await startCallback(
        page,
        baseURL!,
        { isStudent: true, redirectPath: "/impressum" },
        { claims },
      );

      expect((await waitForSignIn(page)).name).toBe(expected);
    });
  }
});

test.describe("a callback of a user without a name", () => {
  test("fails the sign-in of a student and stores no sign-in", async ({
    page,
    baseURL,
  }) => {
    await startCallback(
      page,
      baseURL!,
      { isStudent: true, redirectPath: "/class" },
      { claims: {} },
    );

    const model = OidcRedirectPageModel.create(page);
    await model.expectFailed();
    await model.expectRetryTo("/login");
    expect(await signedIn(page)).toBeNull();
  });

  test("fails the sign-in of a teacher before the backend is asked", async ({
    page,
    baseURL,
  }) => {
    const logins = watchLogins(page);

    await startCallback(page, baseURL!, { isStudent: false }, { claims: {} });

    await OidcRedirectPageModel.create(page).expectFailed();
    expect(logins.bodies()).toEqual([]);
    expect(await signedIn(page)).toBeNull();
  });

  test("fails although a family name exists when the given name is empty (known quirk)", async ({
    page,
    baseURL,
  }) => {
    // given_name "" wins over the family name because the code uses ?? and
    // not ||, so no name can be built; a name could have been built
    await startCallback(
      page,
      baseURL!,
      { isStudent: true, redirectPath: "/impressum" },
      { claims: { given_name: "", family_name: "Lovelace" } },
    );

    await OidcRedirectPageModel.create(page).expectFailed();
    expect(await signedIn(page)).toBeNull();
  });

  test("writes the whole user info, personal data included, into the console (known quirk)", async ({
    page,
    baseURL,
  }) => {
    const errors = watchErrors(page);

    await startCallback(
      page,
      baseURL!,
      { isStudent: true, redirectPath: "/impressum" },
      { claims: { email: "ada@example.test" } },
    );

    await OidcRedirectPageModel.create(page).expectFailed();
    await expect
      .poll(() => errors.texts().join("\n"))
      .toContain("[OpenIdConnectRedirect] Authentication failed");
    expect(errors.texts().join("\n")).toContain("ada@example.test");
  });
});
