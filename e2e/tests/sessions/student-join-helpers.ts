/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { subtle } from "crypto";
import {
  APIRequestContext,
  Browser,
  BrowserContext,
  Locator,
  Page,
  Request,
  WebSocketRoute,
} from "@playwright/test";
import { Decoder, Encoder, Packet, PacketType } from "socket.io-parser";
import { expect, jsonResponse } from "../../helpers";
import { authenticationKey } from "../app-shell/app-shell-helpers";
import { freshLesson } from "../task/submission-list-helpers";
import { adminHeaders, Lesson } from "../task/solve-submit-helpers";
import {
  createStoredClass,
  createStoredLesson,
  createStoredTasks,
} from "./session-form-fields-helpers";
import {
  getAuthenticationControllerFindPublicKeyV0Url,
  getAuthenticationControllerLoginAnonymousStudentV0Url,
} from "@/api/collimator/generated/endpoints/authentication/authentication";
import {
  getSessionsControllerFindOneV0Url,
  getSessionsControllerGetSessionProgressV0Url,
  getSessionsControllerIsAnonymousV0Url,
} from "@/api/collimator/generated/endpoints/sessions/sessions";
import { PublicKeyDto } from "@/api/collimator/generated/models";
import { decodeBase64, encodeBase64 } from "@/utilities/crypto/base64";
import TeacherLongTermKeyPair from "@/utilities/crypto/TeacherLongTermKeyPair";

export { authenticationKey };

export const waitingText =
  "Waiting for the teacher's machine to admit you to the lesson...";
export const invalidLinkText =
  "This lesson link is invalid. Make sure you opened the correct one and otherwise ask your teacher to send it again.";
export const loadErrorText =
  "An error occurred while loading this content. Please try again later.";
export const keyPairError = "[JoinSession] Failed to generate student key pair";

export type JoinLesson = Lesson & {
  title: string;
  description: string;
  taskTitles: string[];
  isAnonymous: boolean;
};

const joinKeys = new Map<string, Promise<string>>();

/** The fingerprint of the teacher key which every link of the stack holds. */
export const teacherKey = (
  browser: Browser,
  baseURL: string,
  request: APIRequestContext,
  apiURL: string,
): Promise<string> => {
  let key = joinKeys.get(baseURL);
  if (!key) {
    key = freshLesson(browser, baseURL, request, apiURL).then(
      (lesson) => new URL(lesson.link).searchParams.get("key")!,
    );
    key.catch(() => joinKeys.delete(baseURL));
    joinKeys.set(baseURL, key);
  }

  return key;
};

export const joinUrl = (
  baseURL: string,
  classId: number | string,
  sessionId: number | string,
  key?: string,
): string =>
  `${baseURL}/class/${classId}/session/${sessionId}/join${key === undefined ? "" : `?key=${key}`}`;

/**
 * A class, tasks and a lesson of their own, made through the API. The link is
 * the one the teacher shares.
 */
export const createJoinLesson = async (
  browser: Browser,
  baseURL: string,
  request: APIRequestContext,
  apiURL: string,
  options: {
    isAnonymous?: boolean;
    taskCount?: number;
    description?: string;
    classId?: number;
  } = {},
): Promise<JoinLesson> => {
  const suffix = `${Date.now()} ${Math.random().toString(36).slice(2, 6)}`;
  const classId =
    options.classId ??
    (await createStoredClass(request, apiURL, `join class ${suffix}`));
  const taskTitles = Array.from(
    { length: options.taskCount ?? 2 },
    (_, index) => `join task ${index + 1} ${suffix}`,
  );
  const taskIds = await createStoredTasks(request, apiURL, taskTitles);
  const title = `join lesson ${suffix}`;
  const description = options.description ?? `join description ${suffix}`;
  const isAnonymous = options.isAnonymous ?? true;
  const { sessionId } = await createStoredLesson(request, apiURL, {
    classId,
    title,
    description,
    taskIds,
    isAnonymous,
  });
  const key = await teacherKey(browser, baseURL, request, apiURL);

  return {
    classId,
    sessionId,
    taskIds,
    link: joinUrl(baseURL, classId, sessionId, key),
    title,
    description,
    taskTitles,
    isAnonymous,
  };
};

export const keyOf = (link: string): string =>
  new URL(link).searchParams.get("key")!;

export const withoutKey = (lesson: JoinLesson): string =>
  `${new URL(lesson.link).origin}${new URL(lesson.link).pathname}`;

export const solvePath = (lesson: Lesson, taskId: number): string =>
  `/class/${lesson.classId}/session/${lesson.sessionId}/task/${taskId}/solve`;

export const paths = (lesson: Lesson) => ({
  isAnonymous: getSessionsControllerIsAnonymousV0Url(
    lesson.classId,
    lesson.sessionId,
  ),
  session: getSessionsControllerFindOneV0Url(
    lesson.classId,
    lesson.sessionId,
    {},
  ),
  progress: getSessionsControllerGetSessionProgressV0Url(
    lesson.classId,
    lesson.sessionId,
  ),
  login: getAuthenticationControllerLoginAnonymousStudentV0Url(),
});

export const publicKeyPath = (fingerprint: string): string =>
  getAuthenticationControllerFindPublicKeyV0Url(fingerprint);

const students: BrowserContext[] = [];

export const closeJoiners = async () => {
  for (const context of students.splice(0)) {
    await context.close();
  }
};

/** A new visitor: a browser context of its own, closed by `closeJoiners`. */
export const newVisitor = async (
  browser: Browser,
  prepare?: (page: Page) => Promise<unknown>,
): Promise<Page> => {
  const context = await browser.newContext();
  students.push(context);
  const page = await context.newPage();
  await prepare?.(page);

  return page;
};

/** The requests the page sends: method and path, in order. */
export const watchRequests = (page: Page) => {
  const seen: { method: string; path: string }[] = [];
  page.on("request", (request: Request) => {
    seen.push({
      method: request.method(),
      path: new URL(request.url()).pathname,
    });
  });

  return {
    all: () => seen.map((entry) => `${entry.method} ${entry.path}`),
    count: (method: string, path: string) =>
      seen.filter((entry) => entry.method === method && entry.path === path)
        .length,
    paths: (method: string) =>
      seen.filter((entry) => entry.method === method).map((e) => e.path),
  };
};

/** Holds the requests of a method to a path until `release` is called. */
export const holdRequest = async (
  page: Page,
  method: string,
  path: string,
): Promise<{ release: () => void; seen: () => number }> => {
  let release = (): void => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  let seen = 0;
  await page.route(
    (url) => url.pathname === path,
    async (route) => {
      if (route.request().method() !== method) {
        return route.fallback();
      }
      seen++;
      await held;
      try {
        await route.fallback();
      } catch {
        // the page went away while the request was waiting
      }
    },
  );

  return { release, seen: () => seen };
};

/** Answers the requests of a method to a path with a status and a message. */
export const failRequest = (
  page: Page,
  method: string,
  path: string,
  status: number,
) =>
  page.route(
    (url) => url.pathname === path,
    (route) => {
      if (route.request().method() !== method) {
        return route.fallback();
      }

      return route.fulfill({
        status,
        contentType: "application/json",
        headers: { "Access-Control-Allow-Origin": "*" },
        body: JSON.stringify({ message: "refused by the test" }),
      });
    },
  );

/** The stored sign-in of the page, as an object, or null. */
export const storedState = (
  page: Page,
): Promise<Record<string, unknown> | null> =>
  page.evaluate((key) => {
    const text = window.localStorage.getItem(key);

    return text === null ? null : JSON.parse(text);
  }, authenticationKey);

export const consoleErrors = (page: Page) => {
  const lines: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") {
      lines.push(message.text());
    }
  });

  return lines;
};

export class StudentJoinPageModel {
  readonly page: Page;

  constructor(page: Page) {
    this.page = page;
  }

  get joinButton(): Locator {
    return this.page.getByTestId("join-session-button");
  }

  get waiting(): Locator {
    return this.page.getByText(waitingText);
  }

  get invalidLink(): Locator {
    return this.page.getByText(invalidLinkText);
  }

  get loadError(): Locator {
    return this.page.getByText(loadErrorText);
  }

  get emptyList(): Locator {
    return this.page.getByText("No tasks found.");
  }

  get signInButton(): Locator {
    return this.page.getByTestId("sign-in-button");
  }

  get userMenu(): Locator {
    return this.page.getByTestId("user-menu");
  }

  taskTitle(taskId: number): Locator {
    return this.page.getByTestId(`task-${taskId}-title`);
  }

  /** The text of everything the page shows. */
  async visibleText(): Promise<string> {
    return (await this.page.locator("#__next").innerText()).trim();
  }

  async open(url: string): Promise<void> {
    await this.page.goto(url);
  }
}

/** A student who is signed in on this device but has no token yet. */
export const localStudentState = (name: string): string =>
  JSON.stringify({
    version: "2",
    role: "STUDENT",
    isAnonymous: false,
    idToken: `${Buffer.from("{}").toString("base64url")}.${Buffer.from(JSON.stringify({ name })).toString("base64url")}.signature`,
    name,
  });

/** Stores a sign-in before the first document of the tab loads, once. */
export const storeOnce = (page: Page, text: string) =>
  page.addInitScript(
    ({ key, value }) => {
      if (window.sessionStorage.getItem("storedOnce")) {
        return;
      }
      window.sessionStorage.setItem("storedOnce", "yes");
      window.localStorage.setItem(key, value);
    },
    { key: authenticationKey, value: text },
  );

export type TeacherDesk = {
  fingerprint: string;
  teacherId: number;
  pair: TeacherLongTermKeyPair;
};

/** A teacher key which the test generates; the backend does not know it. */
export const makeTeacherDesk = async (): Promise<TeacherDesk> => {
  const pair = await TeacherLongTermKeyPair.generate(subtle as SubtleCrypto);

  return {
    fingerprint: await pair.getPublicKeyFingerprint(),
    teacherId: 4711,
    pair,
  };
};

/** Answers the public key of the desk (or of another key) for a fingerprint. */
export const routePublicKey = async (
  page: Page,
  fingerprint: string,
  desk: TeacherDesk,
  shown: TeacherDesk = desk,
) => {
  const publicKey = await shown.pair.exportPublicKey();
  await page.route(
    (url) => url.pathname === publicKeyPath(fingerprint),
    (route) =>
      route.fulfill({
        ...jsonResponse,
        body: JSON.stringify({
          id: 1,
          teacherId: desk.teacherId,
          createdAt: new Date().toISOString(),
          publicKey: JSON.stringify(publicKey),
        } as PublicKeyDto),
      }),
  );
};

export { expect };

const encoder = new Encoder();

const encodePacket = (packet: Packet): string =>
  `4${(encoder.encode(packet) as unknown as [string])[0]}`;

export type RequestFrame = {
  teacherId: number;
  studentPublicKey: string;
  encryptedAuthenticationRequest: string;
};

export type AnswerOptions = {
  token?: string;
  studentId?: number;
  pseudonym?: string;
  /** encrypts with the key of another desk, as an impostor would */
  encryptWith?: TeacherDesk;
};

export type Teacher = {
  /** the requests the student sent, in order */
  requests: RequestFrame[];
  /** the number of socket connections the page opened */
  connections: () => number;
  /** reads the request the student sent last */
  decryptLast: () => Promise<{ classId: number; idToken: string }>;
  answer: (options?: AnswerOptions) => Promise<void>;
};

/**
 * Plays the socket server and the teacher's machine for a page: the page's
 * socket never reaches a server. Answers are what a teacher's machine sends.
 */
export const playTeacher = async (
  page: Page,
  desk: TeacherDesk,
): Promise<Teacher> => {
  const requests: RequestFrame[] = [];
  const sockets: WebSocketRoute[] = [];

  await page.routeWebSocket(/socket\.io/, (ws) => {
    sockets.push(ws);
    const decoder = new Decoder();
    decoder.on("decoded", (packet: Packet) => {
      if (packet.type === PacketType.CONNECT) {
        ws.send(`40{"sid":"test-socket-${sockets.length}"}`);
      } else if (
        packet.type === PacketType.EVENT &&
        Array.isArray(packet.data) &&
        packet.data[0] === "requestTeacherToSignInStudent"
      ) {
        requests.push(packet.data[1] as RequestFrame);
      }
    });

    ws.send(
      '0{"sid":"test-engine","upgrades":[],"pingInterval":25000,"pingTimeout":20000,"maxPayload":1000000}',
    );
    ws.onMessage((message) => {
      if (typeof message === "string" && message.startsWith("4")) {
        decoder.add(message.substring(1));
      }
    });
  });

  const last = (): RequestFrame => {
    const request = requests.at(-1);
    if (!request) {
      throw new Error("the student has not sent a request yet");
    }

    return request;
  };

  return {
    requests,
    connections: () => sockets.length,
    decryptLast: async () => {
      const request = last();
      const key = await desk.pair.deriveSharedEphemeralKey(
        JSON.parse(request.studentPublicKey),
      );

      return JSON.parse(
        await key.decryptString(
          decodeBase64(request.encryptedAuthenticationRequest),
        ),
      );
    },
    answer: async (options = {}) => {
      const request = last();
      const key = await (
        options.encryptWith ?? desk
      ).pair.deriveSharedEphemeralKey(JSON.parse(request.studentPublicKey));
      const socket = sockets.at(-1);
      if (!socket) {
        throw new Error("the page has no socket");
      }

      socket.send(
        encodePacket({
          type: PacketType.EVENT,
          nsp: "/",
          data: [
            "studentAuthenticationToken",
            {
              authenticationToken: encodeBase64(
                await key.encryptString(options.token ?? "teacher-made-token"),
              ),
              studentId: options.studentId ?? 7001,
              pseudonym: options.pseudonym ?? "teacher-made-pseudonym",
            },
          ],
        }),
      );
    },
  };
};

/**
 * Answers the requests for the lesson and its progress which an admitted
 * student with a token of the test would send: the backend does not know that
 * token. The lesson is the one the backend holds, the progress is "not opened"
 * for every task.
 */
export const replayLessonData = async (
  page: Page,
  request: APIRequestContext,
  apiURL: string,
  lesson: Lesson,
) => {
  const response = await request.get(`${apiURL}${paths(lesson).session}`, {
    headers: adminHeaders(),
  });
  expect(response.status()).toBe(200);
  const answers: Record<string, string> = {
    [new URL(paths(lesson).session, "http://x").pathname]:
      await response.text(),
    [paths(lesson).progress]: JSON.stringify({
      id: lesson.sessionId,
      taskProgress: lesson.taskIds.map((id) => ({
        id,
        taskProgress: "unOpened",
      })),
    }),
  };

  for (const [path, body] of Object.entries(answers)) {
    await page.route(
      (url) => url.pathname === path,
      (route) =>
        route.fulfill({
          status: 200,
          contentType: "application/json",
          headers: { "Access-Control-Allow-Origin": "*" },
          body,
        }),
    );
  }
};

/** Lets everything the page has started so far, also over the network, finish. */
export const settle = async (page: Page) => {
  await page.evaluate(() =>
    fetch(window.location.href).then((response) => response.status),
  );
};

/** Stops the time of the page, so that a test can let seconds pass by hand. */
export const freeze = async (page: Page) => {
  const now = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(now + 100);
};

export const pass = (page: Page, seconds: number) =>
  page.clock.fastForward(seconds * 1000);
