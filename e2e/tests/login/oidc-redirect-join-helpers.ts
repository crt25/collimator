/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { Page } from "@playwright/test";
import { Decoder, Encoder, Packet, PacketType } from "socket.io-parser";
import { expect, jsonResponse } from "../../helpers";
import {
  answerKeyUpdate,
  loginAnswer,
  OidcRedirectPageModel,
  Provider,
  startCallback,
  waitForSignIn,
} from "./oidc-redirect-helpers";
import { getAuthenticationControllerLoginStudentV0Url } from "@/api/collimator/generated/endpoints/authentication/authentication";
import { getClassesControllerFindOneV0Url } from "@/api/collimator/generated/endpoints/classes/classes";
import { getUsersControllerUpdateKeyV0Url } from "@/api/collimator/generated/endpoints/users/users";
import {
  StudentAuthenticationRequestContent,
  StudentAuthenticationResponse,
} from "@/types/websocket-events";
import EphemeralKey from "@/utilities/crypto/EphemeralKey";
import StudentKeyPair from "@/utilities/crypto/StudentKeyPair";
import { decodeBase64, encodeBase64 } from "@/utilities/crypto/base64";

export const classId = 7;
export const studentAuthenticationToken = "token-of-the-student";
export const studentId = 55;

const encoder = new Encoder();
const frame = (packet: Packet): string =>
  "4" + (encoder.encode(packet) as unknown as [string])[0];

/** What a teacher's page has sent to the server of the sockets. */
export type TeacherSocket = {
  /** Sends the request of a student to the teacher's page. */
  push: (data: unknown) => void;
  /** The answers the page gave, as sent. */
  answers: () => (StudentAuthenticationResponse & { socketId: string })[];
  /** How many times a page has connected with this token. */
  connected: (token: string) => number;
};

/**
 * Plays the server of the sockets, which the e2e stack would otherwise play,
 * so that the test decides what the teacher's page is asked.
 */
export const playSocketServer = async (page: Page): Promise<TeacherSocket> => {
  const answers: (StudentAuthenticationResponse & { socketId: string })[] = [];
  const connections: string[] = [];
  let latest: { send: (message: string) => void } | null = null;

  await page.routeWebSocket(/socket\.io/, (ws) => {
    const decoder = new Decoder();
    latest = ws;
    const open = frame({
      type: PacketType.CONNECT,
      nsp: "/",
      data: { sid: "sid-of-the-test" },
    });
    ws.send(
      "0" +
        JSON.stringify({
          sid: "sid-of-the-test",
          upgrades: [],
          pingInterval: 25000,
          pingTimeout: 20000,
          maxPayload: 1000000,
        }),
    );
    ws.onMessage(async (message) => {
      if (typeof message !== "string" || !message.startsWith("4")) {
        return;
      }
      const decoded = new Promise<Packet>((resolve) =>
        decoder.once("decoded", resolve),
      );
      decoder.add(message.substring(1));
      const packet = await decoded;
      if (packet.type === PacketType.CONNECT) {
        connections.push(
          (packet.data as { token?: string } | undefined)?.token ?? "",
        );
        ws.send(open);
      } else if (
        packet.type === PacketType.EVENT &&
        Array.isArray(packet.data) &&
        packet.data[0] === "studentAuthenticationToken"
      ) {
        answers.push(
          packet.data[1] as StudentAuthenticationResponse & {
            socketId: string;
          },
        );
      }
    });
  });

  return {
    push: (data) =>
      latest?.send(
        frame({
          type: PacketType.EVENT,
          nsp: "/",
          data: ["requestTeacherToSignInStudent", data],
        }),
      ),
    answers: () => answers,
    connected: (token) => connections.filter((t) => t === token).length,
  };
};

export type SignedInTeacher = {
  sockets: TeacherSocket;
  /** Makes what a joining student sends to this teacher. */
  requestFrom: (idToken: string) => Promise<{
    message: unknown;
    decryptAnswer: (answer: StudentAuthenticationResponse) => Promise<string>;
  }>;
};

/**
 * Signs a teacher in through the callback (the first sign-in, so the page makes
 * a key pair) and leaves the teacher's page connected to the played sockets,
 * with the backend answers a student's sign-in needs.
 */
export const signInTeacherWithSockets = async (
  page: Page,
  baseURL: string,
  apiURL: string,
  provider: Parameters<typeof startCallback>[3] = {},
): Promise<SignedInTeacher & { provider: Provider }> => {
  const sockets = await playSocketServer(page);
  let teacherKey: { publicKey: string; publicKeyFingerprint: string } | null =
    null;

  await loginAnswer(apiURL, { authenticationToken: "teacher-token" }, page);
  await answerKeyUpdate(page, apiURL);
  await page.route(
    `${apiURL}${getUsersControllerUpdateKeyV0Url(1)}`,
    (route) => {
      teacherKey = route.request().postDataJSON().key;

      return route.fulfill({ ...jsonResponse, body: JSON.stringify(1) });
    },
  );
  await page.route(
    `${apiURL}${getClassesControllerFindOneV0Url(classId, {})}`,
    (route) =>
      route.fulfill({
        ...jsonResponse,
        body: JSON.stringify({
          id: classId,
          name: "Class of the test",
          teacher: { id: 1, name: "A Teacher" },
          sessions: [],
          students: [],
        }),
      }),
  );
  await page.route(
    `${apiURL}${getAuthenticationControllerLoginStudentV0Url()}`,
    (route) =>
      route.fulfill({
        ...jsonResponse,
        body: JSON.stringify({
          authenticationToken: studentAuthenticationToken,
          studentId,
        }),
      }),
  );

  const answers = await startCallback(
    page,
    baseURL,
    { isStudent: false, redirectPath: "/impressum" },
    { claims: { name: "A Teacher" }, ...provider },
  );
  const model = OidcRedirectPageModel.create(page);
  await expect(model.form).toBeVisible();
  await model.password.fill("first-password-of-the-test");
  await model.backupPassword.fill("second-password-of-the-test");
  await model.submit.click();
  await page.waitForURL(`${baseURL}/impressum`);
  await waitForSignIn(page);
  // the page connects again once it is signed in; only that connection listens
  await expect
    .poll(() => sockets.connected("teacher-token"))
    .toBeGreaterThan(0);

  const requestFrom = async (idToken: string) => {
    const key = teacherKey!;
    const student = await StudentKeyPair.generate(globalThis.crypto.subtle);
    const ephemeral: EphemeralKey = await student.deriveSharedEphemeralKey(
      JSON.parse(key.publicKey),
      key.publicKeyFingerprint,
    );

    return {
      message: {
        socketId: "socket-of-the-student",
        studentPublicKey: JSON.stringify(await student.exportPublicKey()),
        encryptedAuthenticationRequest: encodeBase64(
          await ephemeral.encryptString(
            JSON.stringify({
              classId,
              idToken,
            } satisfies StudentAuthenticationRequestContent),
          ),
        ),
      },
      decryptAnswer: async (answer: StudentAuthenticationResponse) =>
        ephemeral.decryptString(decodeBase64(answer.authenticationToken)),
    };
  };

  return { sockets, requestFrom, provider: answers };
};
