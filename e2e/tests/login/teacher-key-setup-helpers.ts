/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { Locator, Page, Request } from "@playwright/test";
import { expect, jsonResponse } from "../../helpers";
import { getPublicKeyFingerprint } from "../../setup/seeding/user";
import {
  authenticationKey,
  landingPath,
  loginAnswer,
  Provider,
  startCallback,
  watchErrors,
  watchNavigations,
} from "./oidc-redirect-helpers";
import {
  getUsersControllerFindOneV0Url,
  getUsersControllerUpdateKeyV0Url,
} from "@/api/collimator/generated/endpoints/users/users";
import { getUsersControllerFindOneV0ResponseMock } from "@/api/collimator/generated/endpoints/users/users.msw";
import {
  AuthenticationResponseDto,
  UpdateUserKeyDto,
  UserType,
} from "@/api/collimator/generated/models";
import TeacherLongTermKeyPair from "@/utilities/crypto/TeacherLongTermKeyPair";
import { PasswordDerivedKey } from "@/utilities/crypto/PasswordDerivedKey";
import { decodeBase64, encodeBase64 } from "@/utilities/crypto/base64";

export { landingPath, watchErrors, watchNavigations };

export const texts = {
  title: "Complete Sign In",
  firstTimeDescription: "Set up encryption for student identities",
  returningDescription:
    "Enter your password to access encrypted student identities",
  firstTimeExplanation:
    "The student identities will be encrypted with a key that only you have access to. Please enter a password to protected the key. On top, enter a second, backup password and make sure you remember at least one of those two. Otherwise you will lose access to the student identities.",
  returningExplanation:
    "The student identities are encrypted with the key that only you have access to. Please enter that password to sign in.",
  backupRequired: "A backup password is required",
  decryptionFailed: "Decryption failed, try a different password.",
  unknownError: "An unknown error occurred",
  consoleError: "[UserSignIn] Unexpected error during user sign in",
};

/** The two passwords of a first sign-in. */
export const passwords = {
  first: "first-password-of-the-test",
  second: "second-password-of-the-test",
};

/** The page address the sign-in form lives at. */
export const callbackPath = "/login/oidc-redirect";

/** The card which asks a teacher for the password after the provider. */
export class UserSignInPageModel {
  readonly form: Locator;
  readonly password: Locator;
  readonly backupPassword: Locator;
  readonly submit: Locator;

  protected constructor(readonly page: Page) {
    this.form = page.getByTestId("user-sign-in-form");
    this.password = page.getByTestId("password");
    this.backupPassword = page.getByTestId("backupPassword");
    this.submit = page.getByTestId("submit");
  }

  static create(page: Page): UserSignInPageModel {
    return new UserSignInPageModel(page);
  }

  /** The whole field: label, input and the error text under it. */
  field(testId: "password" | "backupPassword"): Locator {
    return this.form
      .locator("div")
      .filter({ has: this.page.getByTestId(testId) })
      .filter({ has: this.page.locator("label") })
      .last();
  }

  /** Types into the fields and submits. */
  async signIn(password: string, backupPassword?: string): Promise<void> {
    await this.password.fill(password);
    if (backupPassword !== undefined) {
      await this.backupPassword.fill(backupPassword);
    }
    await this.submit.click();
  }
}

/** What the key update answers. Can be changed during the test. */
export type UploadAnswer = {
  /** The status to answer with; 200 answers the key pair id. */
  status?: number;
  keyPairId?: number;
  abort?: boolean;
  /** Holds the answer until `release` is called. */
  hold?: boolean;
};

export type Upload = {
  authorization: string | undefined;
  body: UpdateUserKeyDto;
};

/** Answers the update of the key and records what was sent. */
export const watchKeyUploads = async (
  page: Page,
  apiURL: string,
  userId: number,
  initial: UploadAnswer = {},
) => {
  const uploads: Upload[] = [];
  let answer = initial;
  let release: () => void = () => undefined;
  let released = new Promise<void>((resolve) => {
    release = resolve;
  });

  await page.route(
    `${apiURL}${getUsersControllerUpdateKeyV0Url(userId)}`,
    async (route, request: Request) => {
      uploads.push({
        authorization: request.headers()["authorization"],
        body: request.postDataJSON() as UpdateUserKeyDto,
      });
      const mine = answer;
      if (mine.hold) {
        await released;
      }
      if (mine.abort) {
        return route.abort();
      }
      if (mine.status !== undefined && mine.status !== 200) {
        return route.fulfill({
          status: mine.status,
          contentType: "application/json",
          body: JSON.stringify({ message: "refused" }),
        });
      }

      return route.fulfill({
        ...jsonResponse,
        body: JSON.stringify(mine.keyPairId ?? 1),
      });
    },
  );

  return {
    uploads: () => uploads,
    answer: (next: UploadAnswer) => {
      answer = next;
      released = new Promise<void>((resolve) => {
        release = resolve;
      });
    },
    release: () => release(),
  };
};

/**
 * Answers the user lookup of a signed-in page (the expiry check): without an
 * answer the real backend would refuse the token of the test and sign the
 * teacher out again.
 */
export const answerUser = async (page: Page, apiURL: string, id: number) => {
  await page.route(`${apiURL}${getUsersControllerFindOneV0Url(id)}`, (route) =>
    route.fulfill({
      ...jsonResponse,
      body: JSON.stringify(
        getUsersControllerFindOneV0ResponseMock({
          id,
          email: "teacher@example.test",
          name: "A Teacher",
          type: UserType.ADMIN,
        }),
      ),
    }),
  );
};

export type SignInTest = {
  provider: Provider;
  model: UserSignInPageModel;
  uploads: Awaited<ReturnType<typeof watchKeyUploads>>;
  errors: ReturnType<typeof watchErrors>;
};

/**
 * Brings the page to the card: the provider answers, the backend login
 * answers with `login`, and the update of the key is recorded. The form is
 * visible when this returns.
 */
export const openCard = async (
  page: Page,
  baseURL: string,
  apiURL: string,
  options: {
    login?: Partial<AuthenticationResponseDto>;
    redirectPath?: string;
    upload?: UploadAnswer;
  } = {},
): Promise<SignInTest> => {
  const errors = watchErrors(page);
  const userId = options.login?.id ?? 1;
  await loginAnswer(apiURL, options.login ?? {}, page);
  await answerUser(page, apiURL, userId);
  const uploads = await watchKeyUploads(page, apiURL, userId, options.upload);
  const provider = await startCallback(
    page,
    baseURL,
    { isStudent: false, redirectPath: options.redirectPath },
    { claims: { name: "A Teacher" } },
  );
  const model = UserSignInPageModel.create(page);
  await expect(model.form).toBeVisible();

  return { provider, model, uploads, errors };
};

/** The fields of the stored sign-in which are not secret. */
export type Stored = {
  version: unknown;
  userId: unknown;
  role: unknown;
  email: unknown;
  name: unknown;
  authenticationToken: unknown;
  hasIdToken: boolean;
  keyPairId: unknown;
  publicKeyX: unknown;
  publicKeyY: unknown;
  hasPrivateKey: boolean;
};

/** The stored sign-in, or null while nobody is signed in. */
export const stored = (page: Page): Promise<Stored | null> =>
  page.evaluate((key) => {
    const text = window.localStorage.getItem(key);
    if (text === null) {
      return null;
    }
    const state = JSON.parse(text) as Record<string, unknown>;
    if (state.role === undefined) {
      return null;
    }
    const keyPair = (state.keyPair ?? {}) as {
      publicKey?: { x?: unknown; y?: unknown };
      privateKey?: unknown;
    };

    return {
      version: state.version,
      userId: state.userId,
      role: state.role,
      email: state.email,
      name: state.name,
      authenticationToken: state.authenticationToken,
      hasIdToken: typeof state.idToken === "string",
      keyPairId: state.keyPairId,
      publicKeyX: keyPair.publicKey?.x,
      publicKeyY: keyPair.publicKey?.y,
      hasPrivateKey: typeof keyPair.privateKey === "object",
    };
  }, authenticationKey);

/** Waits until a sign-in is stored and returns it. */
export const waitForStored = async (page: Page): Promise<Stored> => {
  await expect.poll(async () => (await stored(page))?.role).toBeTruthy();

  return (await stored(page))!;
};

/** What the page holds under the authentication key, as one text. */
export const storedText = (page: Page): Promise<string | null> =>
  page.evaluate((key) => window.localStorage.getItem(key), authenticationKey);

type KeyDto = NonNullable<AuthenticationResponseDto["keyPair"]>;

export type KeyFixture = {
  dto: KeyDto;
  publicKey: JsonWebKey;
};

/**
 * A stored key which each of the given passwords opens, made with the app's
 * own classes as the first sign-in makes it.
 */
export const keyFixture = async (
  passwordList: string[],
  id = 7,
): Promise<KeyFixture> => {
  const crypto = globalThis.crypto.subtle;
  const keyPair = await TeacherLongTermKeyPair.generate(crypto);
  const privateKeys = [];
  for (const password of passwordList) {
    const salt = PasswordDerivedKey.generateSalt();
    const passwordKey = await PasswordDerivedKey.derive(crypto, password, salt);
    privateKeys.push({
      salt: encodeBase64(salt),
      encryptedPrivateKey: encodeBase64(
        await keyPair.exportPrivateKey(passwordKey),
      ),
    });
  }
  const publicKey = await keyPair.exportPublicKey();
  const saltPublicKey = await keyPair.exportSaltPublicKey();

  return {
    publicKey,
    dto: {
      id,
      publicKey: JSON.stringify(publicKey),
      salt: encodeBase64(
        new TextEncoder().encode(JSON.stringify(saltPublicKey)),
      ),
      privateKeys,
    } as KeyDto,
  };
};

/** The key a first sign-in sent, as the stored key of a later sign-in. */
export const keyFromUpload = (upload: Upload, id = 77): KeyDto =>
  ({ id, ...upload.body.key }) as unknown as KeyDto;

/** The fingerprint the seeding code computes for a public key. */
export const fingerprintOf = (publicKey: JsonWebKey): Promise<string> =>
  getPublicKeyFingerprint(publicKey as never);

export const byteLengthOfBase64 = (value: string): number =>
  decodeBase64(value).byteLength;

export const decodeJsonOfBase64 = (value: string): unknown =>
  JSON.parse(new TextDecoder().decode(decodeBase64(value)));
