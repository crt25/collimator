/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { BrowserContext, Page, Request } from "@playwright/test";
import {
  generateJwt,
  generateKey,
  getOpenIdConnectConfigResponse,
} from "../../authentication-helpers";
import { expect, jsonResponse } from "../../helpers";
import { mockOidcProxyUrl } from "../../setup/config";
import { getAuthenticationControllerLoginV0Url } from "@/api/collimator/generated/endpoints/authentication/authentication";
import {
  getUsersControllerFindOneV0Url,
  getUsersControllerUpdateKeyV0Url,
} from "@/api/collimator/generated/endpoints/users/users";
import { getUsersControllerFindOneV0ResponseMock } from "@/api/collimator/generated/endpoints/users/users.msw";
import {
  AuthenticationResponseDto,
  UserType,
} from "@/api/collimator/generated/models";
import TeacherLongTermKeyPair from "@/utilities/crypto/TeacherLongTermKeyPair";
import { PasswordDerivedKey } from "@/utilities/crypto/PasswordDerivedKey";
import { encodeBase64 } from "@/utilities/crypto/base64";

export { OidcRedirectPageModel } from "./oidc-redirect-page-model";

/** The key under which the login page leaves the state of a running sign-in. */
export const providerStateKey = "openIdConnect";
export const authenticationKey = "authenticationState";

/** A page of the app which anybody may see and which asks the backend nothing. */
export const landingPath = "/impressum";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "*",
  "Access-Control-Allow-Headers": "*",
};

const kid = "test-key";

export const uniqueSuffix = (): string =>
  `${Date.now()}-${Math.floor(Math.random() * 100000)}`;

/** What the provider answers. Everything can be replaced per test. */
export type ProviderOptions = {
  /** The claims the user info endpoint returns, besides `sub`. */
  claims?: Record<string, unknown>;
  /** The subject of the id token. */
  subject?: string;
  /** The subject of the user info answer, when it differs from the token's. */
  userInfoSubject?: string;
  /** The nonce the id token carries. */
  nonce?: string;
  /** How the token endpoint answers. */
  token?: "ok" | "rejected" | "no-id-token";
  /** The status of the user info endpoint. */
  userInfoStatus?: number;
  /** Holds the token answer until `release` is called. */
  hold?: boolean;
};

/** What an id token issued for a student carries; each can be changed. */
export type TokenClaims = {
  aud?: string;
  sub?: string;
  name?: string;
  /** Seconds since the epoch. */
  exp?: number;
  /** Sign with a key which the provider does not publish. */
  unknownKey?: boolean;
};

export type Provider = {
  /** The client id the app sent in its token request, once it has. */
  clientId: () => string;
  /** Makes an id token as the provider would, or as a forger would. */
  sign: (claims: TokenClaims) => Promise<string>;
  tokenRequests: () => number;
  userInfoRequests: () => number;
  /** The id token which was issued, once the token endpoint has answered. */
  idToken: () => string | null;
  release: () => void;
};

/**
 * Answers every request to the identity provider inside the browser. The
 * provider's real address is never reached: a catch-all refuses what is not
 * answered, and the real sign-in host is refused outright.
 */
export const setupProvider = async (
  page: Page,
  options: ProviderOptions = {},
): Promise<Provider> => {
  const subject = options.subject ?? "subject-1";
  const [keyPair, publicKey] = await generateKey(kid);
  let tokens = 0;
  let userInfos = 0;
  let issued: string | null = null;
  let seenClientId = "";
  let release: () => void = () => undefined;
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });

  await page.route(/login\.microsoftonline\.com/, (route) => route.abort());
  await page.route(`${mockOidcProxyUrl}/**`, (route) => route.abort());

  await page.route(/\.well-known\/openid-configuration/, (route) =>
    route.fulfill({
      ...jsonResponse,
      headers: cors,
      body: JSON.stringify(getOpenIdConnectConfigResponse(mockOidcProxyUrl)),
    }),
  );
  await page.route(/\/__oidc__\/jwks/, (route) =>
    route.fulfill({
      ...jsonResponse,
      headers: cors,
      body: JSON.stringify({ keys: [publicKey] }),
    }),
  );
  await page.route(/\/__oidc__\/token-request/, async (route) => {
    if (route.request().method() === "OPTIONS") {
      return route.fulfill({ status: 204, headers: cors });
    }
    tokens += 1;
    if (options.hold) {
      await released;
    }
    if (options.token === "rejected") {
      return route.fulfill({
        status: 400,
        contentType: "application/json",
        headers: cors,
        body: JSON.stringify({
          error: "invalid_grant",
          error_description: "The code is not valid",
        }),
      });
    }
    const postData = route.request().postData() ?? "";
    const clientId = decodeURIComponent(
      /client_id=([^&]+)/.exec(postData)?.[1] ?? "",
    );
    seenClientId = clientId;
    if (options.token === "no-id-token") {
      return route.fulfill({
        ...jsonResponse,
        headers: cors,
        body: JSON.stringify({
          token_type: "Bearer",
          expires_in: 3600,
          access_token: "fake_access_token",
        }),
      });
    }
    issued = await generateJwt(
      keyPair,
      kid,
      clientId,
      options.nonce ?? "",
      mockOidcProxyUrl,
      subject,
      "someone@example.test",
      "Token Name",
    );

    return route.fulfill({
      ...jsonResponse,
      headers: cors,
      body: JSON.stringify({
        token_type: "Bearer",
        expires_in: 3600,
        id_token: issued,
        access_token: "fake_access_token",
      }),
    });
  });
  await page.route(/\/__oidc__\/userinfo/, (route) => {
    if (route.request().method() === "OPTIONS") {
      return route.fulfill({ status: 204, headers: cors });
    }
    userInfos += 1;
    if (options.userInfoStatus && options.userInfoStatus !== 200) {
      return route.fulfill({
        status: options.userInfoStatus,
        headers: cors,
        contentType: "application/json",
        body: JSON.stringify({ error: "server_error" }),
      });
    }

    return route.fulfill({
      ...jsonResponse,
      headers: cors,
      body: JSON.stringify({
        sub: options.userInfoSubject ?? subject,
        ...(options.claims ?? {}),
      }),
    });
  });

  const sign = async (claims: TokenClaims): Promise<string> => {
    const signer = claims.unknownKey ? (await generateKey(kid))[0] : keyPair;
    const header = Buffer.from(
      JSON.stringify({ typ: "JWT", alg: "ES256", kid }),
    ).toString("base64url");
    const payload = Buffer.from(
      JSON.stringify({
        iss: mockOidcProxyUrl,
        sub: claims.sub ?? subject,
        aud: claims.aud ?? seenClientId,
        exp: claims.exp ?? Math.floor(Date.now() / 1000) + 3600,
        iat: Math.floor(Date.now() / 1000) - 10,
        name: claims.name ?? "Joining Student",
      }),
    ).toString("base64url");
    const signature = await globalThis.crypto.subtle.sign(
      { name: "ECDSA", hash: "SHA-256" },
      signer.privateKey,
      new TextEncoder().encode(`${header}.${payload}`),
    );

    return `${header}.${payload}.${Buffer.from(new Uint8Array(signature)).toString("base64url")}`;
  };

  return {
    clientId: () => seenClientId,
    sign,
    tokenRequests: () => tokens,
    userInfoRequests: () => userInfos,
    idToken: () => issued,
    release,
  };
};

/** The state which the login page leaves before it sends the user away. */
export type SignInStart = {
  state?: string;
  nonce?: string;
  isStudent: boolean;
  redirectPath?: unknown;
  registrationToken?: string;
};

export const defaultState = "state-of-the-test";
export const defaultNonce = "nonce-of-the-test";

/** Stores the start of a sign-in before the first document loads, once per tab. */
export const seedSignIn = (page: Page | BrowserContext, start: SignInStart) =>
  page.addInitScript(
    ({ key, value }) => {
      if (window.sessionStorage.getItem("seededSignIn")) {
        return;
      }
      window.sessionStorage.setItem("seededSignIn", "yes");
      window.localStorage.setItem(key, value);
    },
    {
      key: providerStateKey,
      value: JSON.stringify({
        state: defaultState,
        codeVerifier: "a-verifier-of-the-test-which-is-long-enough-to-pass",
        nonce: defaultNonce,
        ...start,
      }),
    },
  );

/** Opens the address the provider sends the browser back to. */
export const openCallback = (
  page: Page,
  baseURL: string,
  state: string = defaultState,
) => page.goto(`${baseURL}/login/oidc-redirect?code=abc&state=${state}`);

/**
 * The common start of a test: the provider answers, a sign-in has been
 * started, the callback is open.
 */
export const startCallback = async (
  page: Page,
  baseURL: string,
  start: SignInStart,
  provider: ProviderOptions = {},
  address?: string,
): Promise<Provider> => {
  const answers = await setupProvider(page, {
    nonce: defaultNonce,
    ...provider,
  });
  await seedSignIn(page, start);
  if (address) {
    await page.goto(address);
  } else {
    await openCallback(page, baseURL);
  }

  return answers;
};

const isLogin = (request: Request): boolean =>
  request.method() === "POST" &&
  new URL(request.url()).pathname.endsWith(
    getAuthenticationControllerLoginV0Url(),
  );

/** The bodies of the requests the page sends to the backend login. */
export const watchLogins = (
  page: Page,
): { bodies: () => Record<string, unknown>[] } => {
  const bodies: Record<string, unknown>[] = [];
  page.on("request", (request) => {
    if (isLogin(request)) {
      bodies.push(request.postDataJSON() as Record<string, unknown>);
    }
  });

  return { bodies: () => bodies };
};

export const loginAnswer = (
  apiURL: string,
  answer: Partial<AuthenticationResponseDto> | number | "abort",
  page: Page,
) =>
  page.route(`${apiURL}${getAuthenticationControllerLoginV0Url()}`, (route) => {
    if (answer === "abort") {
      return route.abort();
    }
    if (typeof answer === "number") {
      return route.fulfill({
        status: answer,
        contentType: "application/json",
        body: JSON.stringify({ message: "refused" }),
      });
    }

    return route.fulfill({
      ...jsonResponse,
      body: JSON.stringify({
        id: 1,
        authenticationToken: "a token",
        email: "teacher@example.test",
        name: "A Teacher",
        type: UserType.ADMIN,
        keyPair: null,
        ...answer,
      } satisfies AuthenticationResponseDto),
    });
  });

/**
 * Answers what a signed-in teacher's page asks of the backend: the update of
 * the key which a first sign-in sends, and the user the expiry check reads
 * (without an answer the check would sign the teacher out again).
 */
export const answerKeyUpdate = async (page: Page, apiURL: string) => {
  await page.route(`${apiURL}${getUsersControllerUpdateKeyV0Url(1)}`, (route) =>
    route.fulfill({ ...jsonResponse, body: JSON.stringify(1) }),
  );
  await page.route(`${apiURL}${getUsersControllerFindOneV0Url(1)}`, (route) =>
    route.fulfill({
      ...jsonResponse,
      body: JSON.stringify(
        getUsersControllerFindOneV0ResponseMock({
          id: 1,
          email: "teacher@example.test",
          name: "A Teacher",
          type: UserType.ADMIN,
        }),
      ),
    }),
  );
};

/** The fields of the stored sign-in which are not secret. */
export const signedIn = async (page: Page) =>
  page.evaluate((key) => {
    const text = window.localStorage.getItem(key);
    if (text === null) {
      return null;
    }
    const state = JSON.parse(text) as Record<string, unknown>;
    // the app stores an empty state (version only) while nobody is signed in
    if (state.role === undefined) {
      return null;
    }

    return {
      role: state.role,
      name: state.name,
      isAnonymous: state.isAnonymous,
      hasIdToken: typeof state.idToken === "string",
      hasAuthenticationToken: typeof state.authenticationToken === "string",
    };
  }, authenticationKey);

/** Waits for a signed-in role to be stored. */
export const waitForSignIn = async (page: Page) => {
  await expect.poll(async () => (await signedIn(page))?.role).toBeTruthy();

  return (await signedIn(page))!;
};

/** The errors the page wrote to the console. */
export const watchErrors = (page: Page): { texts: () => string[] } => {
  const texts: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") {
      texts.push(message.text());
    }
  });

  return { texts: () => texts };
};

/** The addresses the main frame has been at, in order. */
export const watchNavigations = (page: Page): { urls: () => string[] } => {
  const urls: string[] = [];
  page.on("framenavigated", (frame) => {
    if (frame === page.mainFrame() && urls.at(-1) !== frame.url()) {
      urls.push(frame.url());
    }
  });

  return { urls: () => [...urls] };
};

/** The answer of a returning teacher: a key pair which the password opens. */
export const returningTeacher = async (
  password: string,
): Promise<Partial<AuthenticationResponseDto>> => {
  const crypto = globalThis.crypto.subtle;
  const keyPair = await TeacherLongTermKeyPair.generate(crypto);
  const salt = PasswordDerivedKey.generateSalt();
  const passwordKey = await PasswordDerivedKey.derive(crypto, password, salt);
  const privateKey = await keyPair.exportPrivateKey(passwordKey);
  const publicKey = await keyPair.exportPublicKey();
  const saltPublicKey = await keyPair.exportSaltPublicKey();

  return {
    keyPair: {
      id: 7,
      publicKey: JSON.stringify(publicKey),
      salt: encodeBase64(
        new TextEncoder().encode(JSON.stringify(saltPublicKey)),
      ),
      privateKeys: [
        {
          salt: encodeBase64(salt),
          encryptedPrivateKey: encodeBase64(privateKey),
        },
      ],
    } as AuthenticationResponseDto["keyPair"],
  };
};
