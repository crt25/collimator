/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { createHash } from "crypto";
import { Page } from "@playwright/test";
import { getOpenIdConnectConfigResponse } from "../../authentication-helpers";
import { expect, jsonResponse } from "../../helpers";
import { mockOidcProxyUrl } from "../../setup/config";

export { LoginPageModel } from "./login-pages-page-model";
export { chooseFrench } from "../task/solve-load-helpers";

/** The key under which the login page leaves the state of a running sign-in. */
export const providerStateKey = "openIdConnect";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "*",
  "Access-Control-Allow-Headers": "*",
};

/** How the provider answers the request for its configuration. */
export type DiscoveryMode = "ok" | "server-error" | "abort" | "hold";

export type ProviderOptions = {
  /** The provider announces that it supports PKCE. */
  pkce?: boolean;
  discovery?: DiscoveryMode;
};

export type StoredSignIn = {
  state?: string;
  codeVerifier?: string;
  nonce?: string;
  isStudent?: boolean;
  redirectPath?: string;
  registrationToken?: string;
};

export type Provider = {
  /** Changes how the next requests for the configuration are answered. */
  answerDiscovery: (mode: DiscoveryMode) => void;
  /** Lets a held answer through. */
  release: () => void;
  discoveryRequests: () => number;
  /** The addresses the page was sent to at the authorization endpoint. */
  authorizeUrls: () => URL[];
};

/**
 * Plays the identity provider inside the browser: its configuration, and the
 * authorization endpoint, which refuses the navigation so the page stays where it
 * is and the test can read what the page stored. The real sign-in host is
 * refused outright.
 */
export const setupProvider = async (
  page: Page,
  options: ProviderOptions = {},
): Promise<Provider> => {
  let mode: DiscoveryMode = options.discovery ?? "ok";
  let discoveries = 0;
  const authorizations: URL[] = [];
  let release: () => void = () => undefined;
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });

  await page.route(/login\.microsoftonline\.com/, (route) => route.abort());

  await page.route(/\.well-known\/openid-configuration/, async (route) => {
    discoveries += 1;
    if (mode === "abort") {
      return route.abort();
    }
    if (mode === "hold") {
      await released;
    }
    if (mode === "server-error") {
      return route.fulfill({ status: 500, headers: cors, body: "broken" });
    }

    return route.fulfill({
      ...jsonResponse,
      headers: cors,
      body: JSON.stringify({
        ...getOpenIdConnectConfigResponse(mockOidcProxyUrl),
        ...(options.pkce ? { code_challenge_methods_supported: ["S256"] } : {}),
      }),
    });
  });

  await page.route(/\/__oidc__\/authorize/, (route) => {
    authorizations.push(new URL(route.request().url()));

    return route.abort("aborted");
  });

  return {
    answerDiscovery: (next) => {
      mode = next;
    },
    release,
    discoveryRequests: () => discoveries,
    authorizeUrls: () => authorizations,
  };
};

/** The state a page has stored for the return page, or null. */
export const storedSignIn = (page: Page): Promise<StoredSignIn | null> =>
  page.evaluate((key) => {
    const text = window.localStorage.getItem(key);

    return text === null ? null : (JSON.parse(text) as StoredSignIn);
  }, providerStateKey);

/** What the page stored, once the request to the provider has been made. */
export const startedSignIn = async (
  page: Page,
  provider: Provider,
  count = 1,
): Promise<{ url: URL; stored: StoredSignIn }> => {
  await expect
    .poll(() => provider.authorizeUrls().length)
    .toBeGreaterThanOrEqual(count);
  const stored = await storedSignIn(page);
  expect(stored, "the page stored the state of the sign-in").not.toBeNull();

  return { url: provider.authorizeUrls()[count - 1], stored: stored! };
};

/** The challenge a PKCE verifier belongs to. */
export const challengeOf = (verifier: string): string =>
  createHash("sha256").update(verifier).digest("base64url");

export const teacherPath = "/login";
export const studentPath = "/login/student";
export const studentLink = "classId=1&sessionId=2&key=abc";

/** Texts of the pages in English, as the app ships them. */
export const texts = {
  teacherTitle: "ClassMosaic - Teacher Login",
  studentTitle: "ClassMosaic - Student Login",
  heading: "Welcome to ClassMosaic!",
  teacherDescription: "You're about to access the teacher portal.",
  studentDescription: "You're about to join your lesson as a student.",
  teacherCardTitle: "Teacher Login",
  studentCardTitle: "Student Login",
  teacherCardText:
    "Log in to access your classes, tasks, and learning resources.",
  studentCardText: "Please authenticate below to access your lesson.",
  button: "Authenticate using Microsoft",
  invalidLink:
    "The link you followed is invalid. You can only log in as a student to join a lesson. Please open the link given you received from your teacher.",
  startFailed:
    "Sign-in could not be started. Please check your connection and try again.",
} as const;
