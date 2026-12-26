/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { readFileSync } from "fs";
import { randomBytes, subtle } from "crypto";
import {
  APIRequestContext,
  Browser,
  BrowserContext,
  Page,
} from "@playwright/test";
import { io, Socket } from "socket.io-client";
import { expect, jsonResponse } from "../../helpers";
import {
  adminFile,
  generateKey,
  getOpenIdConnectConfigResponse,
  useAdminUser,
} from "../../authentication-helpers";
import { mockOidcClientId, mockOidcProxyUrl } from "../../setup/config";
import { adminUser, getPublicKeyFingerprint } from "../../setup/seeding/user";
import { authenticationKey } from "../app-shell/app-shell-helpers";
import { createUser } from "../classes/class-create-helpers";
import { adminHeaders } from "../task/solve-submit-helpers";
import { createStoredClass } from "./session-form-fields-helpers";
import type pg from "pg";
import type EphemeralKey from "@/utilities/crypto/EphemeralKey";
import { getAuthenticationControllerFindPublicKeyV0Url } from "@/api/collimator/generated/endpoints/authentication/authentication";
import StudentKeyPair from "@/utilities/crypto/StudentKeyPair";
import TeacherLongTermKeyPair from "@/utilities/crypto/TeacherLongTermKeyPair";
import { decodeBase64, encodeBase64 } from "@/utilities/crypto/base64";

const crypto = subtle as SubtleCrypto;

export { createStoredClass };
export { expect };

export const keyId = "test-key";

/** The sign-in provider of a test: the page asks it for its metadata and keys. */
export type Provider = {
  privateKey: CryptoKey;
  jwk: JsonWebKey;
  /** the number of requests for the metadata and for the keys so far */
  hits: { discovery: number; keys: number };
  /** the next requests for the metadata are answered with this status */
  failDiscovery: number;
};

export const makeProvider = async (): Promise<Provider> => {
  const [pair, jwk] = await generateKey(keyId);

  return {
    privateKey: pair.privateKey,
    jwk,
    hits: { discovery: 0, keys: 0 },
    failDiscovery: 0,
  };
};

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "*",
  "Access-Control-Allow-Headers": "Content-Type",
};

/** Answers the metadata and the key set of the sign-in provider in the browser. */
export const serveProvider = async (
  context: BrowserContext,
  provider: Provider,
) => {
  await context.route(/\.well-known\/openid-configuration/, (route) => {
    provider.hits.discovery++;
    if (provider.failDiscovery > 0) {
      provider.failDiscovery--;

      return route.fulfill({
        status: 500,
        headers: cors,
        body: "refused by the test",
      });
    }

    return route.fulfill({
      ...jsonResponse,
      headers: cors,
      body: JSON.stringify(getOpenIdConnectConfigResponse(mockOidcProxyUrl)),
    });
  });
  await context.route(/\/__oidc__\/jwks/, (route) => {
    provider.hits.keys++;

    return route.fulfill({
      ...jsonResponse,
      headers: cors,
      body: JSON.stringify({ keys: [provider.jwk] }),
    });
  });
};

let nextSub = Date.now();

/** A subject no earlier token had. */
export const freshSub = (): string => `student-${nextSub++}`;

export type TokenOptions = {
  /** replaces claims; `undefined` removes the claim */
  claims?: Record<string, unknown>;
  header?: Record<string, unknown>;
  /** signs with this key instead of the key of the provider */
  signWith?: CryptoKey;
};

/** An id token signed with ES256; the defaults are a valid token. */
export const mintIdToken = async (
  provider: Provider,
  options: TokenOptions = {},
): Promise<string> => {
  const nowSeconds = Math.floor(Date.now() / 1000);
  const claims: Record<string, unknown> = {
    iss: mockOidcProxyUrl,
    sub: freshSub(),
    aud: mockOidcClientId,
    exp: nowSeconds + 3600,
    iat: nowSeconds,
    name: "Ada Lovelace",
    email: "ada@example.test",
    ...options.claims,
  };
  const header = Buffer.from(
    JSON.stringify({ typ: "JWT", alg: "ES256", kid: keyId, ...options.header }),
  ).toString("base64url");
  const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
  const signature = await subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    options.signWith ?? provider.privateKey,
    new TextEncoder().encode(`${header}.${payload}`),
  );

  return `${header}.${payload}.${Buffer.from(new Uint8Array(signature)).toString("base64url")}`;
};

/** A key pair of another signer, which the provider does not publish. */
export const foreignKey = async (): Promise<CryptoKey> =>
  (await generateKey(keyId))[0].privateKey;

export type Teacher = {
  context: BrowserContext;
  page: Page;
  provider: Provider;
  /** the messages of the unhandled errors of the page, in order */
  errors: string[];
  /** the messages of the console errors of the page, in order */
  consoleErrors: string[];
  /** the websockets the page opened */
  sockets: string[];
  /** the requests of the page: method and path, in order */
  requests: string[];
  /** the number of probe requests the page has answered with an error */
  probes: number;
  /** the check that the page is registered with the backend, once started */
  ready: Promise<void> | null;
  /** loads the page again; it has to register with the backend again */
  reload: () => Promise<void>;
};

/** The public key text of a probe request: it is no key, so the page fails at once. */
const probeText = "not a key";

const teachers: Teacher[] = [];

export const closeTeachers = async () => {
  for (const teacher of teachers.splice(0)) {
    await teacher.context.close();
  }
};

/**
 * A teacher's browser: the admin, signed in, on a page of the app. The page's
 * sign-in provider is answered here, and what the page raises is recorded.
 * It is closed by `closeTeachers`.
 */
export const openTeacher = async (
  browser: Browser,
  baseURL: string,
  options: {
    provider?: Provider;
    path?: string;
    /** "once": the stored sign-in is put in at the first load only */
    signIn?: "always" | "once";
    /** the stored sign-in of another user, instead of the admin's */
    login?: string;
    /** runs before the first load, e.g. to route the socket */
    prepare?: (page: Page) => Promise<void>;
  } = {},
): Promise<Teacher> => {
  const context = await browser.newContext();
  if (options.login !== undefined) {
    await context.addInitScript(
      ({ key, value }) => {
        if (window.location.hostname === "localhost") {
          window.localStorage.setItem(key, value);
        }
      },
      { key: authenticationKey, value: options.login },
    );
  } else if (options.signIn === "once") {
    const storage = JSON.parse(readFileSync(adminFile, "utf-8"));
    await context.addInitScript((stored: Record<string, string>) => {
      if (
        window.location.hostname !== "localhost" ||
        window.sessionStorage.getItem("storedOnce")
      ) {
        return;
      }
      window.sessionStorage.setItem("storedOnce", "yes");
      for (const [key, value] of Object.entries(stored)) {
        window.localStorage.setItem(key, value);
      }
    }, storage);
  } else {
    await useAdminUser(context);
  }
  const provider = options.provider ?? (await makeProvider());
  await serveProvider(context, provider);
  const page = await context.newPage();
  const teacher: Teacher = {
    context,
    page,
    provider,
    errors: [],
    consoleErrors: [],
    sockets: [],
    requests: [],
    probes: 0,
    ready: null,
    reload: async () => {
      teacher.ready = null;
      await page.reload();
    },
  };
  teachers.push(teacher);
  page.on("pageerror", (error) => {
    if (error.message.includes(probeText)) {
      teacher.probes++;
    } else {
      teacher.errors.push(error.message);
    }
  });
  page.on("console", (message) => {
    if (message.type() === "error") {
      teacher.consoleErrors.push(message.text());
    }
  });
  page.on("websocket", (socket) => teacher.sockets.push(socket.url()));
  page.on("request", (request) =>
    teacher.requests.push(
      `${request.method()} ${new URL(request.url()).pathname}`,
    ),
  );
  await options.prepare?.(page);
  await page.goto(`${baseURL}${options.path ?? "/class"}`);

  return teacher;
};

export type Answer = {
  authenticationToken: string;
  studentId: number;
  pseudonym: string;
};

export type Student = {
  socket: Socket;
  baseURL: string;
  teacherId: number;
  teacherKey: JsonWebKey;
  fingerprint: string;
  pair: StudentKeyPair;
  key: EphemeralKey;
  /** what the student received, in order */
  answers: Answer[];
  /** the errors the backend answered the student with, in order */
  exceptions: unknown[];
  /** the keys the requests were encrypted with, in the order they were sent */
  keys: EphemeralKey[];
};

/** The teacher's public key as the backend hands it to a joining student. */
export const fetchTeacherKey = async (
  request: APIRequestContext,
  apiURL: string,
  teacherFingerprint?: string,
) => {
  const fingerprint =
    teacherFingerprint ?? (await getPublicKeyFingerprint(adminUser.publicKey));
  const response = await request.get(
    `${apiURL}${getAuthenticationControllerFindPublicKeyV0Url(fingerprint)}`,
  );
  expect(response.status()).toBe(200);
  const body = await response.json();

  return {
    fingerprint,
    teacherId: body.teacherId as number,
    publicKey: JSON.parse(body.publicKey) as JsonWebKey,
  };
};

const sockets: Socket[] = [];

/** The browser of a visitor who is not signed in, as a student's browser is. */
export const newStudent = async (
  baseURL: string,
  request: APIRequestContext,
  apiURL: string,
  teacherFingerprint?: string,
): Promise<Student> => {
  const teacher = await fetchTeacherKey(request, apiURL, teacherFingerprint);
  const pair = await StudentKeyPair.generate(crypto);
  const key = await pair.deriveSharedEphemeralKey(
    teacher.publicKey,
    teacher.fingerprint,
  );
  const socket = io(baseURL, { transports: ["websocket"] });
  sockets.push(socket);
  const student: Student = {
    socket,
    baseURL,
    teacherId: teacher.teacherId,
    teacherKey: teacher.publicKey,
    fingerprint: teacher.fingerprint,
    pair,
    key,
    answers: [],
    exceptions: [],
    keys: [],
  };
  socket.on("studentAuthenticationToken", (answer: Answer) =>
    student.answers.push(answer),
  );
  socket.on("exception", (error: unknown) => student.exceptions.push(error));
  await expect
    .poll(() => socket.connected, { message: "the student's socket connects" })
    .toBe(true);

  return student;
};

export const closeStudents = () => {
  for (const socket of sockets.splice(0)) {
    socket.close();
  }
};

/** A new key pair for one more request of a student, as a new device has. */
export const newPair = async (student: Student) => {
  const pair = await StudentKeyPair.generate(crypto);
  const key = await pair.deriveSharedEphemeralKey(
    student.teacherKey,
    student.fingerprint,
  );

  return { pair, key };
};

export type RequestOptions = {
  pair?: StudentKeyPair;
  key?: EphemeralKey;
  /** the text of the student public key sent along */
  studentPublicKey?: string;
  /** a ready encrypted request, instead of the one built from the content */
  encrypted?: string;
  /** a function which spoils the encrypted request */
  spoil?: (encrypted: string) => string;
};

/** Sends one request of the student to the teacher, once. */
export const send = async (
  student: Student,
  content: Record<string, unknown>,
  options: RequestOptions = {},
): Promise<EphemeralKey> => {
  const pair = options.pair ?? student.pair;
  const key = options.key ?? student.key;
  let encrypted =
    options.encrypted ??
    encodeBase64(await key.encryptString(JSON.stringify(content)));
  if (options.spoil) {
    encrypted = options.spoil(encrypted);
  }
  student.keys.push(key);
  student.socket.emit("requestTeacherToSignInStudent", {
    teacherId: student.teacherId,
    studentPublicKey:
      options.studentPublicKey ?? JSON.stringify(await pair.exportPublicKey()),
    encryptedAuthenticationRequest: encrypted,
  });

  return key;
};

export const decryptToken = async (
  key: EphemeralKey,
  answer: Answer,
): Promise<string> =>
  key.decryptString(decodeBase64(answer.authenticationToken));

/**
 * Makes sure the teacher's page is registered with the backend. A request
 * whose public key is no key fails in the page at once and stores nothing; it
 * is repeated until the page has failed on one.
 */
export const waitUntilOnline = (
  teacher: Teacher,
  student: Student,
): Promise<void> => {
  teacher.ready ??= (async () => {
    const before = teacher.probes;
    const probe = () =>
      student.socket.emit("requestTeacherToSignInStudent", {
        teacherId: student.teacherId,
        studentPublicKey: "not a key",
        encryptedAuthenticationRequest: "",
      });
    let sentAt = 0;
    await expect
      .poll(
        () => {
          // an exception means that no page is registered yet; a request
          // which reached a page that went away is lost: both are repeated
          if (Date.now() - sentAt > 1000) {
            sentAt = Date.now();
            probe();
          }

          return teacher.probes > before;
        },
        {
          message: "the teacher's page is registered with the backend",
          timeout: 30_000,
        },
      )
      .toBe(true);
  })();

  return teacher.ready;
};

export type Admitted = {
  answer: Answer;
  token: string;
  key: EphemeralKey;
};

/**
 * Sends a request and waits for the next answer. While the backend answers
 * with an exception (no teacher is registered yet) the request is repeated,
 * as the join page does.
 */
export const admit = async (
  teacher: Teacher | null,
  student: Student,
  content: { classId: number; idToken: string },
  options: RequestOptions = {},
): Promise<Admitted> => {
  if (teacher) {
    await waitUntilOnline(teacher, student);
  }
  const before = student.answers.length;
  let exceptions = student.exceptions.length;
  let key = await send(student, content, options);
  await expect
    .poll(
      async () => {
        if (student.exceptions.length > exceptions) {
          exceptions = student.exceptions.length;
          key = await send(student, content, options);
        }

        return student.answers.length > before;
      },
      { message: "the student receives an answer", timeout: 30_000 },
    )
    .toBe(true);
  const answer = student.answers[before];

  return { answer, token: await decryptToken(key, answer), key };
};

/** A valid request for a class, with a token of its own. */
export const validContent = async (
  teacher: Teacher,
  classId: number,
  claims: Record<string, unknown> = {},
) => ({
  classId,
  idToken: await mintIdToken(teacher.provider, { claims }),
});

/** Waits until the page has raised an error which matches. */
export const waitForError = async (
  teacher: Teacher,
  pattern: RegExp,
  since = 0,
) => {
  await expect
    .poll(
      () =>
        [...teacher.errors.slice(since), ...teacher.consoleErrors].some((e) =>
          pattern.test(e),
        ),
      {
        message: `the teacher's page raises an error like ${pattern}`,
        timeout: 30_000,
      },
    )
    .toBe(true);
};

/** The students of a class as the admin sees them. */
export const classStudents = async (
  request: APIRequestContext,
  apiURL: string,
  classId: number,
): Promise<{ studentId: number; pseudonym: string; keyPairId: number }[]> => {
  const response = await request.get(`${apiURL}/api/v0/classes/${classId}`, {
    headers: adminHeaders(),
  });
  expect(response.status()).toBe(200);

  return (await response.json()).students;
};

/**
 * Sends a request which the teacher has to refuse and shows the refusal: the
 * page raises an error that matches, and the next, valid request of the same
 * socket is answered, with no answer for the refused one before it.
 */
export const refuse = async (
  teacher: Teacher,
  student: Student,
  refused: { content: Record<string, unknown>; options?: RequestOptions },
  pattern: RegExp,
  next: { classId: number; claims?: Record<string, unknown> },
): Promise<Admitted> => {
  await waitUntilOnline(teacher, student);
  const answers = student.answers.length;
  const errors = teacher.errors.length;
  await send(student, refused.content, refused.options);
  await waitForError(teacher, pattern, errors);
  const accepted = await admit(
    null,
    student,
    await validContent(teacher, next.classId, next.claims),
  );
  expect(student.answers, "only the valid request is answered").toHaveLength(
    answers + 1,
  );

  return accepted;
};

/**
 * Sends a request until the backend answers with an exception (nobody is
 * registered for the teacher) and returns that exception. A request which
 * reached a page that is still registered is repeated.
 */
export const sendUntilRefused = async (
  student: Student,
  content: Record<string, unknown>,
): Promise<unknown> => {
  const before = student.exceptions.length;
  let sentAt = 0;
  await expect
    .poll(
      async () => {
        if (Date.now() - sentAt > 1000) {
          sentAt = Date.now();
          await send(student, content);
        }

        return student.exceptions.length > before;
      },
      {
        message: "the backend refuses the request: no teacher is online",
        timeout: 30_000,
      },
    )
    .toBe(true);

  return student.exceptions[before];
};

/** A new class, a teacher's page and a student's socket. */
export const startLesson = async (
  browser: Browser,
  baseURL: string,
  request: APIRequestContext,
  apiURL: string,
  options: Parameters<typeof openTeacher>[2] = {},
) => {
  const suffix = `${Date.now()} ${Math.random().toString(36).slice(2, 6)}`;
  const classId = await createStoredClass(
    request,
    apiURL,
    `admission class ${suffix}`,
  );
  const teacher = await openTeacher(browser, baseURL, options);
  const student = await newStudent(baseURL, request, apiURL);

  return { classId, teacher, student };
};

/** A valid request for a class, with claims of the token, and its answer. */
export const admitAs = async (
  teacher: Teacher,
  student: Student,
  classId: number,
  claims: Record<string, unknown> = {},
  options: RequestOptions = {},
): Promise<Admitted> =>
  admit(
    teacher,
    student,
    await validContent(teacher, classId, claims),
    options,
  );

/** The students page of a class in the teacher's page (a new load, a new socket). */
export const openStudentsPage = async (
  teacher: Teacher,
  baseURL: string,
  classId: number,
) => {
  teacher.ready = null;
  await teacher.page.goto(`${baseURL}/class/${classId}/students`);
};

export type TeacherUser = {
  id: number;
  fingerprint: string;
  /** the text the app stores for a signed-in teacher */
  login: string;
};

/**
 * A teacher who is no admin: a user, a key pair and a sign-in token which the
 * test puts into the database of the run, and the state the app stores.
 */
export const createTeacherUser = async (
  request: APIRequestContext,
  apiURL: string,
  db: Pick<pg.Client, "query">,
): Promise<TeacherUser> => {
  const created = await createUser(request, apiURL, {
    name: `Admission Teacher ${Date.now()}`,
    type: "TEACHER",
  });
  const pair = await TeacherLongTermKeyPair.generate(crypto);
  const publicKey = await pair.exportPublicKey();
  const salt = await pair.exportSaltPublicKey();
  const fingerprint = await getPublicKeyFingerprint(publicKey);
  const row = await db.query(
    `INSERT INTO "KeyPair" ("teacherId", "publicKey", "publicKeyFingerprint", "salt")
     VALUES ($1, $2, $3, $4) RETURNING "id"`,
    [
      created.id,
      Buffer.from(JSON.stringify(publicKey), "utf-8"),
      fingerprint,
      Buffer.from(JSON.stringify(salt), "utf-8"),
    ],
  );
  const token = randomBytes(32).toString("hex");
  await db.query(
    `INSERT INTO "AuthenticationToken" ("token", "userId", "lastUsedAt")
     VALUES ($1, $2, now())`,
    [token, created.id],
  );

  return {
    id: created.id,
    fingerprint,
    login: JSON.stringify({
      version: "2",
      idToken: "stored-by-the-test",
      authenticationToken: token,
      userId: created.id,
      name: created.name,
      email: created.email,
      role: "TEACHER",
      keyPair: await pair.exportUnprotected(),
      saltPublicKey: salt,
      keyPairId: row.rows[0].id,
    }),
  };
};
