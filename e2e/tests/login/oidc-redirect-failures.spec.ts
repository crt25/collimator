import { expect, test } from "../../helpers";
import { seedAdminOnce, userMenu } from "../auth/auth-state-helpers";
import {
  landingPath,
  openCallback,
  OidcRedirectPageModel,
  providerStateKey,
  seedSignIn,
  setupProvider,
  signedIn,
  startCallback,
  waitForSignIn,
  defaultNonce,
} from "./oidc-redirect-helpers";

const student = { isStudent: true, redirectPath: "/class" };
const claims = { name: "A Student" };

test.describe("a callback which cannot be completed", () => {
  test("fails when no sign-in was started, and asks nothing of the provider", async ({
    page,
    baseURL,
  }) => {
    const provider = await setupProvider(page, { claims });

    await openCallback(page, baseURL!);

    const model = OidcRedirectPageModel.create(page);
    await model.expectFailed();
    await model.expectRetryTo("/login");
    expect(provider.tokenRequests()).toBe(0);
    expect(await signedIn(page)).toBeNull();
  });

  test("cannot be used twice: the second visit of the address fails and the stored start is gone", async ({
    page,
    baseURL,
  }) => {
    await startCallback(
      page,
      baseURL!,
      { isStudent: true, redirectPath: landingPath },
      { claims },
    );
    await page.waitForURL(`${baseURL}${landingPath}`);
    await waitForSignIn(page);

    await openCallback(page, baseURL!);

    const model = OidcRedirectPageModel.create(page);
    await model.expectFailed();
    await model.expectRetryTo("/login");
    expect(
      await page.evaluate(
        (key) => window.localStorage.getItem(key),
        providerStateKey,
      ),
    ).toBeNull();
  });

  test("refuses a state in the address which is not the stored one, and retries to the stored path", async ({
    page,
    baseURL,
  }) => {
    const provider = await setupProvider(page, { claims, nonce: defaultNonce });
    await seedSignIn(page, student);

    await openCallback(page, baseURL!, "another-state");

    const model = OidcRedirectPageModel.create(page);
    await model.expectFailed();
    await model.expectRetryTo("/class");
    expect(provider.tokenRequests()).toBe(0);
    expect(await signedIn(page)).toBeNull();
  });

  test("refuses a code which the provider rejects, and retries to the stored path", async ({
    page,
    baseURL,
  }) => {
    const provider = await startCallback(page, baseURL!, student, {
      claims,
      token: "rejected",
    });

    const model = OidcRedirectPageModel.create(page);
    await model.expectFailed();
    await model.expectRetryTo("/class");
    expect(provider.tokenRequests()).toBe(1);
    expect(provider.userInfoRequests()).toBe(0);
    expect(await signedIn(page)).toBeNull();
  });

  test("refuses an answer without an id token, and retries to the stored path", async ({
    page,
    baseURL,
  }) => {
    await startCallback(page, baseURL!, student, {
      claims,
      token: "no-id-token",
    });

    const model = OidcRedirectPageModel.create(page);
    await model.expectFailed();
    await model.expectRetryTo("/class");
    expect(await signedIn(page)).toBeNull();
  });

  test("makes the retry path safe too: a stored path to another site gives the login page", async ({
    page,
    baseURL,
  }) => {
    await startCallback(
      page,
      baseURL!,
      { isStudent: true, redirectPath: "//evil.example" },
      { claims, token: "rejected" },
    );

    const model = OidcRedirectPageModel.create(page);
    await model.expectFailed();
    await model.expectRetryTo("/login");
  });

  test("fails when the user info request fails, and retries to the login page", async ({
    page,
    baseURL,
  }) => {
    const provider = await startCallback(page, baseURL!, student, {
      claims,
      userInfoStatus: 500,
    });

    const model = OidcRedirectPageModel.create(page);
    await model.expectFailed();
    await model.expectRetryTo("/login");
    expect(provider.userInfoRequests()).toBe(1);
    expect(await signedIn(page)).toBeNull();
  });

  test("refuses the user info of another subject than the id token's", async ({
    page,
    baseURL,
  }) => {
    await startCallback(page, baseURL!, student, {
      claims,
      subject: "subject-of-the-token",
      userInfoSubject: "subject-of-somebody-else",
    });

    const model = OidcRedirectPageModel.create(page);
    await model.expectFailed();
    await model.expectRetryTo("/login");
    expect(await signedIn(page)).toBeNull();
  });

  test("leads the retry link to the login page, which offers the sign-in again", async ({
    page,
    baseURL,
  }) => {
    await setupProvider(page, { claims });
    await openCallback(page, baseURL!);
    const model = OidcRedirectPageModel.create(page);
    await model.expectFailed();

    await model.retryLink.click();

    await page.waitForURL(`${baseURL}/login`);
    await expect(page.getByTestId("signin-button")).toBeVisible();
  });
});

test.describe("a callback while the provider answers", () => {
  test("shows the waiting view until the answer is there, then moves on", async ({
    page,
    baseURL,
  }) => {
    const provider = await startCallback(
      page,
      baseURL!,
      { isStudent: true, redirectPath: landingPath },
      { claims, hold: true },
    );

    const model = OidcRedirectPageModel.create(page);
    await expect(model.waitingHeading).toBeVisible();
    await expect(model.failureHeading).toBeHidden();
    await expect.poll(() => provider.tokenRequests()).toBe(1);
    expect(await signedIn(page)).toBeNull();

    provider.release();

    await page.waitForURL(`${baseURL}${landingPath}`);
    expect((await waitForSignIn(page)).name).toBe("A Student");
  });

  test("asks the provider for the token exactly once", async ({
    page,
    baseURL,
  }) => {
    const provider = await startCallback(
      page,
      baseURL!,
      { isStudent: true, redirectPath: landingPath },
      { claims },
    );

    await page.waitForURL(`${baseURL}${landingPath}`);
    await waitForSignIn(page);

    expect(provider.tokenRequests()).toBe(1);
    expect(provider.userInfoRequests()).toBe(1);
  });
});

test.describe("a callback opened by somebody who is signed in", () => {
  test("is not left for the home page at once: the page fails for lack of a started sign-in", async ({
    page,
    context,
    baseURL,
  }) => {
    await seedAdminOnce(context);
    await setupProvider(page, { claims });

    await openCallback(page, baseURL!);

    const model = OidcRedirectPageModel.create(page);
    await model.expectFailed();
    expect(page.url()).toContain("/login/oidc-redirect");
    await expect(userMenu(page)).toBeVisible();
  });
});
