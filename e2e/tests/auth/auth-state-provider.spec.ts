/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { Page } from "@playwright/test";
import { getOpenIdConnectConfigResponse } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { providerStateKey, seedOnce, storedValue } from "./auth-state-helpers";

/**
 * Answers the discovery of the identity provider with a configuration of its own
 * address, so that the app gets as far as its own storage. Nothing else of the
 * provider is reachable: every request which is not for this app is refused.
 */
const answerDiscovery = async (page: Page, baseURL: string) => {
  await page.route(
    (url) => url.origin !== new URL(baseURL).origin,
    (route) => route.abort(),
  );
  await page.route(/\.well-known\/openid-configuration/, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: { "Access-Control-Allow-Origin": "*" },
      body: JSON.stringify(
        getOpenIdConnectConfigResponse(new URL(route.request().url()).origin),
      ),
    }),
  );
};

const watchErrors = (page: Page): { texts: () => string[] } => {
  const texts: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") {
      texts.push(message.text());
    }
  });

  return { texts: () => texts };
};

test.describe("the state of a sign-in which is running", () => {
  test("is stored before the page leaves for the provider, with the state of the address", async ({
    page,
    baseURL,
  }) => {
    await answerDiscovery(page, baseURL!);
    let authorizeUrl: URL | null = null;
    await page.route(/\/__oidc__\/authorize/, (route) => {
      authorizeUrl = new URL(route.request().url());

      return route.fulfill({
        status: 302,
        headers: { location: `${baseURL}/impressum` },
      });
    });
    await page.goto(`${baseURL}/login?redirectUri=/class`);

    await page.getByTestId("signin-button").click();

    await page.waitForURL(`${baseURL}/impressum`);
    const stored = (await storedValue(page, providerStateKey)) as Record<
      string,
      unknown
    >;
    expect(stored).toMatchObject({
      isStudent: false,
      redirectPath: "/class",
    });
    expect(typeof stored.codeVerifier).toBe("string");
    expect(authorizeUrl).not.toBeNull();
    expect(stored.state).toBe(authorizeUrl!.searchParams.get("state"));
  });

  test("is gone after the callback has read it, and the callback fails when it is not there", async ({
    page,
    baseURL,
  }) => {
    await answerDiscovery(page, baseURL!);
    await seedOnce(page, {
      [providerStateKey]: JSON.stringify({
        state: "a state",
        codeVerifier: "a verifier",
        isStudent: false,
        redirectPath: "/class",
      }),
    });
    const errors = watchErrors(page);

    await page.goto(`${baseURL}/login/oidc-redirect`);

    await expect(page.getByText("Authentication failed")).toBeVisible();
    expect(await storedValue(page, providerStateKey)).toBeUndefined();
    await expect(page.getByRole("link", { name: "Retry" })).toHaveAttribute(
      "href",
      "/class",
    );

    // the second callback has nothing to read
    await page.goto(`${baseURL}/login/oidc-redirect`);

    await expect(page.getByText("Authentication failed")).toBeVisible();
    await expect
      .poll(() => errors.texts().join("\n"))
      .toContain("Value for key openIdConnect not found in local storage");
    await expect(page.getByRole("link", { name: "Retry" })).toHaveAttribute(
      "href",
      "/login",
    );
  });
});

test.describe("the callback of the provider", () => {
  test("fails with a readable error when no sign-in was started", async ({
    page,
    baseURL,
  }) => {
    await answerDiscovery(page, baseURL!);
    const errors = watchErrors(page);

    await page.goto(`${baseURL}/login/oidc-redirect`);

    await expect(page.getByText("Authentication failed")).toBeVisible();
    await expect
      .poll(() => errors.texts().join("\n"))
      .toContain("Value for key openIdConnect not found in local storage");
    await expect(page.getByRole("link", { name: "Retry" })).toHaveAttribute(
      "href",
      "/login",
    );
  });
});
