import { expect, test } from "../../helpers";
import {
  answerKeyUpdate,
  landingPath,
  loginAnswer,
  OidcRedirectPageModel,
  returningTeacher,
  signedIn,
  startCallback,
  waitForSignIn,
  watchLogins,
  watchNavigations,
} from "./oidc-redirect-helpers";

const teacherClaims = { name: "A Teacher" };
const description = {
  first: "Set up encryption for student identities",
  returning: "Enter your password to access encrypted student identities",
};

test.describe("the callback of a teacher", () => {
  test("asks the backend with the id token and the registration token and shows the form of a first sign-in", async ({
    page,
    baseURL,
    apiURL,
  }) => {
    const logins = watchLogins(page);
    await loginAnswer(apiURL, {}, page);

    const provider = await startCallback(
      page,
      baseURL!,
      { isStudent: false, registrationToken: "reg-token" },
      { claims: teacherClaims },
    );

    const model = OidcRedirectPageModel.create(page);
    await expect(model.form).toBeVisible();
    await expect(page.getByText(description.first)).toBeVisible();
    await expect(model.backupPassword).toBeVisible();
    expect(logins.bodies()).toEqual([
      {
        authenticationProvider: "MICROSOFT",
        idToken: provider.idToken(),
        registrationToken: "reg-token",
      },
    ]);
    expect(provider.idToken()).not.toBeNull();
  });

  test("sends a registration token of null, not a missing one, when there is none", async ({
    page,
    baseURL,
    apiURL,
  }) => {
    const logins = watchLogins(page);
    await loginAnswer(apiURL, {}, page);

    await startCallback(
      page,
      baseURL!,
      { isStudent: false },
      { claims: teacherClaims },
    );

    await expect(OidcRedirectPageModel.create(page).form).toBeVisible();
    expect(logins.bodies()).toHaveLength(1);
    expect(logins.bodies()[0]).toHaveProperty("registrationToken", null);
  });

  test("shows the unlock form without a backup password to a returning teacher, who signs in with the password", async ({
    page,
    baseURL,
    apiURL,
  }) => {
    const password = "a-password-of-the-test";
    await loginAnswer(apiURL, await returningTeacher(password), page);
    await answerKeyUpdate(page, apiURL);

    await startCallback(
      page,
      baseURL!,
      { isStudent: false, redirectPath: landingPath },
      { claims: teacherClaims },
    );

    const model = OidcRedirectPageModel.create(page);
    await expect(model.form).toBeVisible();
    await expect(page.getByText(description.returning)).toBeVisible();
    await expect(model.backupPassword).toHaveCount(0);

    await model.password.fill(password);
    await model.submit.click();

    await page.waitForURL(`${baseURL}${landingPath}`);
    expect((await waitForSignIn(page)).role).toBe("ADMIN");
  });

  test("sends the teacher to the stored path after the form of the first sign-in", async ({
    page,
    baseURL,
    apiURL,
  }) => {
    await loginAnswer(apiURL, {}, page);
    await answerKeyUpdate(page, apiURL);

    await startCallback(
      page,
      baseURL!,
      { isStudent: false, redirectPath: `${landingPath}?from=callback` },
      { claims: teacherClaims },
    );
    const model = OidcRedirectPageModel.create(page);
    await expect(model.form).toBeVisible();
    expect(await signedIn(page)).toBeNull();
    await model.password.fill("first-password-of-the-test");
    await model.backupPassword.fill("second-password-of-the-test");
    await model.submit.click();

    await page.waitForURL(`${baseURL}${landingPath}?from=callback`);
    expect(await waitForSignIn(page)).toMatchObject({
      role: "ADMIN",
      name: "A Teacher",
      hasIdToken: true,
      hasAuthenticationToken: true,
    });
  });

  test("replaces a stored path to another site by the home address before the form hands it on", async ({
    page,
    baseURL,
    apiURL,
  }) => {
    const navigations = watchNavigations(page);
    const foreign: string[] = [];
    await page.route(/evil\.example/, (route) => {
      foreign.push(route.request().url());

      return route.abort();
    });
    await loginAnswer(apiURL, {}, page);
    await answerKeyUpdate(page, apiURL);

    await startCallback(
      page,
      baseURL!,
      { isStudent: false, redirectPath: "https://evil.example/" },
      { claims: teacherClaims },
    );
    const model = OidcRedirectPageModel.create(page);
    await expect(model.form).toBeVisible();
    await model.password.fill("first-password-of-the-test");
    await model.backupPassword.fill("second-password-of-the-test");
    await model.submit.click();

    await expect.poll(() => navigations.urls().length).toBeGreaterThan(1);
    expect(navigations.urls()[1]).toBe(`${baseURL}/`);
    expect((await waitForSignIn(page)).role).toBe("ADMIN");
    expect(foreign).toEqual([]);
  });
});

test.describe("the callback of a teacher whom the backend does not let in", () => {
  for (const status of [403, 500]) {
    test(`fails when the backend answers ${status}`, async ({
      page,
      baseURL,
      apiURL,
    }) => {
      await loginAnswer(apiURL, status, page);

      await startCallback(
        page,
        baseURL!,
        { isStudent: false, redirectPath: "/class" },
        { claims: teacherClaims },
      );

      const model = OidcRedirectPageModel.create(page);
      await model.expectFailed();
      await model.expectRetryTo("/login");
      await expect(model.form).toHaveCount(0);
      expect(await signedIn(page)).toBeNull();
    });
  }

  test("leaves for the sign-out page when the backend answers 401, which the app takes for an expired sign-in (known quirk)", async ({
    page,
    baseURL,
    apiURL,
  }) => {
    const navigations = watchNavigations(page);
    await loginAnswer(apiURL, 401, page);

    await startCallback(
      page,
      baseURL!,
      { isStudent: false, redirectPath: "/class" },
      { claims: teacherClaims },
    );

    await expect
      .poll(() => navigations.urls().join(" "))
      .toContain(`${baseURL}/logout`);
    await page.waitForURL(/\/login(\?.*)?$/);
    expect(await signedIn(page)).toBeNull();
  });

  test("fails when the connection to the backend breaks", async ({
    page,
    baseURL,
    apiURL,
  }) => {
    await loginAnswer(apiURL, "abort", page);

    await startCallback(
      page,
      baseURL!,
      { isStudent: false, redirectPath: "/class" },
      { claims: teacherClaims },
    );

    const model = OidcRedirectPageModel.create(page);
    await model.expectFailed();
    await expect(model.form).toHaveCount(0);
    expect(await signedIn(page)).toBeNull();
  });
});
