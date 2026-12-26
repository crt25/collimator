import { expect, test } from "../../helpers";
import {
  challengeOf,
  LoginPageModel,
  setupProvider,
  startedSignIn,
  storedSignIn,
  studentLink,
  studentPath,
  teacherPath,
} from "./login-pages-helpers";

const expectRequest = (url: URL, origin: string): void => {
  expect(url.pathname).toBe("/__oidc__/authorize");
  expect(url.searchParams.get("redirect_uri")).toBe(
    `${origin}/login/oidc-redirect`,
  );
  expect(url.searchParams.get("scope")).toBe("openid email profile");
  expect(url.searchParams.get("code_challenge_method")).toBe("S256");
  expect(url.searchParams.get("code_challenge")).toBeTruthy();
  expect(url.searchParams.get("state")).toBeTruthy();
  expect(url.searchParams.get("client_id")).toBeTruthy();
};

for (const [role, path, model] of [
  ["teacher", teacherPath, LoginPageModel.teacher],
  ["student", `${studentPath}?${studentLink}`, LoginPageModel.student],
] as const) {
  test.describe(`the ${role} button`, () => {
    test("asks the provider for an authorization code with the address to come back to", async ({
      page,
      baseURL,
    }) => {
      const provider = await setupProvider(page);
      const login = model(page);
      await login.open(baseURL!, path);

      await login.button.click();

      const { url } = await startedSignIn(page, provider);
      expectRequest(url, new URL(baseURL!).origin);
      expect(provider.discoveryRequests()).toBe(1);
    });

    test("stores a state that matches the request, with the verifier of the challenge", async ({
      page,
      baseURL,
    }) => {
      const provider = await setupProvider(page);
      const login = model(page);
      await login.open(baseURL!, path);

      await login.button.click();

      const { url, stored } = await startedSignIn(page, provider);
      expect(stored.state).toBe(url.searchParams.get("state"));
      expect(stored.isStudent).toBe(role === "student");
      expect(challengeOf(stored.codeVerifier!)).toBe(
        url.searchParams.get("code_challenge"),
      );
      expect(stored).not.toHaveProperty("registrationToken");
    });

    test("sends a nonce, which it also stores, when the provider does not announce PKCE", async ({
      page,
      baseURL,
    }) => {
      const provider = await setupProvider(page);
      const login = model(page);
      await login.open(baseURL!, path);

      await login.button.click();

      const { url, stored } = await startedSignIn(page, provider);
      expect(url.searchParams.get("nonce")).toBeTruthy();
      expect(stored.nonce).toBe(url.searchParams.get("nonce"));
    });

    test("sends no nonce, and stores none, when the provider announces PKCE", async ({
      page,
      baseURL,
    }) => {
      const provider = await setupProvider(page, { pkce: true });
      const login = model(page);
      await login.open(baseURL!, path);

      await login.button.click();

      const { url, stored } = await startedSignIn(page, provider);
      expect(url.searchParams.has("nonce")).toBe(false);
      expect(stored).not.toHaveProperty("nonce");
    });

    test("fetches the configuration of the provider once for several clicks of one page load", async ({
      page,
      baseURL,
    }) => {
      const provider = await setupProvider(page);
      const login = model(page);
      await login.open(baseURL!, path);

      await login.button.click();
      await startedSignIn(page, provider, 1);
      // the button ignores clicks while its result mark is shown (teacher page)
      await expect(login.successIcon).toHaveCount(0);
      await login.button.click();

      const { url } = await startedSignIn(page, provider, 2);
      expect(provider.discoveryRequests()).toBe(1);
      expect(url.searchParams.get("state")).not.toBe(
        provider.authorizeUrls()[0].searchParams.get("state"),
      );
    });
  });
}

test.describe("the stored address to return to", () => {
  test("is the home page when the teacher link names none", async ({
    page,
    baseURL,
  }) => {
    const provider = await setupProvider(page);
    const login = LoginPageModel.teacher(page);
    await login.open(baseURL!, teacherPath);

    await login.button.click();

    expect((await startedSignIn(page, provider)).stored.redirectPath).toBe("/");
  });

  test("is a safe address of the teacher link, query included", async ({
    page,
    baseURL,
  }) => {
    const provider = await setupProvider(page);
    const login = LoginPageModel.teacher(page);
    await login.open(
      baseURL!,
      `${teacherPath}?redirectUri=${encodeURIComponent("/class/1/session/2?x=1")}`,
    );

    await login.button.click();

    expect((await startedSignIn(page, provider)).stored.redirectPath).toBe(
      "/class/1/session/2?x=1",
    );
  });

  for (const [name, value] of [
    ["another origin", "https://evil.example/x"],
    ["a host without scheme", "//evil.example/x"],
    ["a backslash host", "/\\evil.example"],
    ["a scheme", "javascript:alert(1)"],
    ["a control character", "/class\n/1"],
  ] as const) {
    test(`is the home page when the teacher link names ${name}`, async ({
      page,
      baseURL,
    }) => {
      const provider = await setupProvider(page);
      const login = LoginPageModel.teacher(page);
      await login.open(
        baseURL!,
        `${teacherPath}?redirectUri=${encodeURIComponent(value)}`,
      );

      await login.button.click();

      expect((await startedSignIn(page, provider)).stored.redirectPath).toBe(
        "/",
      );
    });
  }

  test("is the home page when the teacher link names the address twice", async ({
    page,
    baseURL,
  }) => {
    const provider = await setupProvider(page);
    const login = LoginPageModel.teacher(page);
    await login.open(baseURL!, `${teacherPath}?redirectUri=/a&redirectUri=/b`);

    await login.button.click();

    expect((await startedSignIn(page, provider)).stored.redirectPath).toBe("/");
  });

  test("is the join page of the lesson for a student", async ({
    page,
    baseURL,
  }) => {
    const provider = await setupProvider(page);
    const login = LoginPageModel.student(page);
    await login.open(baseURL!, `${studentPath}?${studentLink}`);

    await login.button.click();

    expect((await startedSignIn(page, provider)).stored.redirectPath).toBe(
      "/class/1/session/2/join?key=abc",
    );
  });

  for (const [part, query] of [
    ["class", "classId=%0A1&sessionId=2&key=abc"],
    ["lesson", "classId=1&sessionId=%0A2&key=abc"],
    ["key", "classId=1&sessionId=2&key=a%0Abc"],
  ] as const) {
    test(`is the home page for a student when the ${part} of the link holds a control character`, async ({
      page,
      baseURL,
    }) => {
      const provider = await setupProvider(page);
      const login = LoginPageModel.student(page);
      await login.open(baseURL!, `${studentPath}?${query}`);

      await login.button.click();

      expect((await startedSignIn(page, provider)).stored.redirectPath).toBe(
        "/",
      );
    });
  }

  test("takes a key with an ampersand for two parameters of the join page", async ({
    page,
    baseURL,
  }) => {
    const provider = await setupProvider(page);
    const login = LoginPageModel.student(page);
    await login.open(
      baseURL!,
      `${studentPath}?classId=1&sessionId=2&key=${encodeURIComponent("abc&x=1")}`,
    );

    await login.button.click();

    expect((await startedSignIn(page, provider)).stored.redirectPath).toBe(
      "/class/1/session/2/join?key=abc&x=1",
    );
  });
});

test.describe("the registration token", () => {
  for (const [role, path, model] of [
    ["teacher", teacherPath, LoginPageModel.teacher],
    ["student", `${studentPath}?${studentLink}`, LoginPageModel.student],
  ] as const) {
    test(`of a ${role} link is stored with the sign-in`, async ({
      page,
      baseURL,
    }) => {
      const provider = await setupProvider(page);
      const login = model(page);
      await login.open(
        baseURL!,
        `${path}${path.includes("?") ? "&" : "?"}registrationToken=abc`,
      );

      await login.button.click();

      expect(
        (await startedSignIn(page, provider)).stored.registrationToken,
      ).toBe("abc");
    });
  }

  test("is not stored before the button is clicked", async ({
    page,
    baseURL,
  }) => {
    await setupProvider(page);
    const login = LoginPageModel.teacher(page);

    await login.open(baseURL!, `${teacherPath}?registrationToken=abc`);

    expect(await storedSignIn(page)).toBeNull();
  });
});
