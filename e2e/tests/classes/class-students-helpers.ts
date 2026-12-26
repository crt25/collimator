/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { subtle } from "crypto";
import { Locator, Page } from "@playwright/test";
import pg from "pg";
import { CrtWorkerOptions, expect } from "../../helpers";
import { buildClientConfig } from "../../setup/helpers";
import { adminUser } from "../../setup/seeding/user";
import { createStoredClass } from "./class-update-helpers";
import KeyPair from "@/utilities/crypto/KeyPair";
import TeacherLongTermKeyPair from "@/utilities/crypto/TeacherLongTermKeyPair";
import { encodeBase64 } from "@/utilities/crypto/base64";

export {
  adminId,
  answerWith,
  createStoredClass,
  genericLoadText,
  holdAnswer,
  jsonAnswer,
  spinner,
  uniqueName,
  expectNotShown,
  isGetOf,
  classPath,
  breadcrumb,
  tab,
} from "./class-update-helpers";
export { chooseFrench } from "../task/solve-load-helpers";
export {
  freezeClock,
  passSeconds,
  tick,
  watchConsole,
  countRequests,
  makeGate,
} from "../robustness/data-loading-helpers";
export { blockExternalHosts } from "../robustness/data-loading-helpers";
export { expectKnownDefect } from "../task/task-form-fields-helpers";

export const emptyText = "There are no students yet.";
export const cannotDecryptText = "Unable to decrypt identity";

/** A student as the class answers it. */
export type ListedStudent = {
  studentId: number;
  pseudonym: string;
  keyPairId: number | null;
};

let nextStudentId = 600_000 + Math.floor(Math.random() * 100_000);

/** An id which no student has: the ids of one run never repeat. */
export const freshStudentId = (): number => nextStudentId++;

/** Random bytes, as base64, which no key of the admin can decrypt. */
export const randomPseudonym = (): string =>
  Buffer.from(
    Array.from({ length: 48 }, () => Math.floor(Math.random() * 256)),
  ).toString("base64");

/** A student for a mocked answer: its id exists in no database. */
export const fakeStudent = (
  keyPairId: number | null = null,
  pseudonym: string = randomPseudonym(),
  studentId: number = freshStudentId(),
): ListedStudent => ({ studentId, pseudonym, keyPairId });

/**
 * Replaces the students in the answer of the class by `students`, which the
 * test may change before the next request. The class itself comes from the
 * real backend. `gate` holds the answer back, `status` replaces it.
 */
export const stubStudents = async (
  page: Page,
  classId: number,
  students: ListedStudent[],
  gate?: Promise<void>,
): Promise<{
  students: ListedStudent[];
  requests: () => number;
  status: number;
}> => {
  const state = { students, status: 200, count: 0 };

  await page.route(
    (url) => url.pathname === `/api/v0/classes/${classId}`,
    async (route) => {
      if (route.request().method() !== "GET") {
        return route.fallback();
      }
      state.count++;
      try {
        await gate;
        if (state.status !== 200) {
          return await route.fulfill({
            status: state.status,
            contentType: "application/json",
            headers: { "Access-Control-Allow-Origin": "*" },
            body: JSON.stringify({ message: "refused by the test" }),
          });
        }
        const response = await route.fetch({ maxRetries: 3 });
        const body = await response.json();
        await route.fulfill({
          response,
          json: { ...body, students: state.students },
        });
      } catch {
        // the page went away while the answer was on its way
      }
    },
  );

  return {
    get students() {
      return state.students;
    },
    set students(value: ListedStudent[]) {
      state.students = value;
    },
    get status() {
      return state.status;
    },
    set status(value: number) {
      state.status = value;
    },
    requests: () => state.count,
  };
};

/** The database of the stack of this run, never the template. */
export const openDatabase = async (
  workerConfig: CrtWorkerOptions["workerConfig"],
): Promise<pg.Client> => {
  const raw = process.env.DATABASE_URL;
  if (!raw) {
    throw new Error("DATABASE_URL is not set");
  }
  const base = buildClientConfig(raw);
  let database: string;
  if ("fastStack" in workerConfig) {
    database = workerConfig.fastStack.database;
  } else if ("uniqueDbName" in workerConfig) {
    database = workerConfig.uniqueDbName;
  } else {
    throw new Error("no database of this run");
  }
  if (database === base.database) {
    throw new Error("refusing to write to the template database");
  }
  const client = new pg.Client({ ...base, database });
  await client.connect();

  return client;
};

export type StoredStudent = {
  studentId: number;
  pseudonym: Buffer;
  keyPairId: number | null;
};

/** Adds a student to a class with real rows. */
export const insertStudent = async (
  db: pg.Client,
  classId: number,
  options: {
    keyPairId?: number | null;
    pseudonym?: Buffer;
    deletedAt?: Date | null;
    studentId?: number;
  } = {},
): Promise<StoredStudent> => {
  const studentId = options.studentId ?? freshStudentId();
  const pseudonym =
    options.pseudonym ?? Buffer.from(randomPseudonym(), "base64");
  const keyPairId = options.keyPairId ?? null;
  await db.query(`INSERT INTO "Student" ("id") VALUES ($1)`, [studentId]);
  await db.query(
    `INSERT INTO "AuthenticatedStudent"
       ("studentId", "pseudonym", "classId", "keyPairId", "deletedAt")
     VALUES ($1, $2, $3, $4, $5)`,
    [studentId, pseudonym, classId, keyPairId, options.deletedAt ?? null],
  );

  return { studentId, pseudonym, keyPairId };
};

export type AdminKey = {
  id: number;
  encrypt: (name: string) => Promise<Buffer>;
};

/**
 * The key pair of the admin, as the page has it after the sign-in: the seeded
 * private key with the salt key of the key pair row. Encrypts a student's
 * identity the way a teacher's page does when a student joins.
 */
export const adminKey = async (db: pg.Client): Promise<AdminKey> => {
  const result = await db.query(
    `SELECT "id", "salt" FROM "KeyPair" WHERE "teacherId" = $1`,
    [adminUser.id],
  );
  const row = result.rows[0] as { id: number; salt: Buffer };
  const saltJwk = JSON.parse(row.salt.toString("utf-8"));
  const saltPublicKey = await subtle.importKey(
    "jwk",
    saltJwk,
    KeyPair.ImportAlgorithm,
    true,
    [],
  );
  const pair = await KeyPair.importUnprotected(subtle as SubtleCrypto, {
    privateKey: adminUser.privateKey as JsonWebKey,
    publicKey: adminUser.publicKey as JsonWebKey,
  });
  const keyPair = await TeacherLongTermKeyPair.create(
    subtle as SubtleCrypto,
    pair,
    saltPublicKey,
  );

  return {
    id: row.id,
    encrypt: async (name) =>
      Buffer.from(
        await keyPair.encryptString(
          JSON.stringify({ longTermIdentifier: `id-${name}`, name }),
        ),
      ),
  };
};

/** The same as a base64 text, as the class answers a pseudonym. */
export const asPseudonym = (bytes: Buffer): string =>
  encodeBase64(new Uint8Array(bytes));

/** Creates a class through the API and opens its students page. */
export const openStudents = async (
  page: Page,
  baseURL: string,
  classId: number,
): Promise<void> => {
  await page.goto(`${baseURL}/class/${classId}/students`);
};

export const studentList = (page: Page): Locator =>
  page.getByTestId("student-list");

export const rows = (page: Page): Locator =>
  studentList(page).locator("tbody tr");

export const nameCells = (page: Page): Locator =>
  page.getByTestId(/^student-\d+-name$/);

/** The element which carries the name text of a student (the inner one). */
export const nameOf = (page: Page, studentId: number): Locator =>
  page.getByTestId(`student-${studentId}-name`).first();

export const anonymizeSwitch = (page: Page): Locator =>
  page.getByRole("checkbox", { name: "Anonymize Names" });

/** Clicks the label of the switch, as a person does (the input is hidden). */
export const toggleAnonymization = (page: Page) =>
  page.getByText("Anonymize Names").click();

/** The info icon next to a name which could not be decrypted. */
export const infoIcon = (scope: Locator): Locator => scope.locator("svg");

export const pagerButton = (page: Page, name: "Next" | "Previous") =>
  page.getByRole("button", { name, exact: true });

export const newClass = (
  request: Parameters<typeof createStoredClass>[0],
  apiURL: string,
  prefix = "cs",
) =>
  createStoredClass(
    request,
    apiURL,
    `${prefix} ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
  );

export { expect };

export { deleteStoredClass } from "./class-list-helpers";
export { ClassDetailPageModel } from "./class-detail-page-model";
export {
  getLesson,
  joinAsStudent,
  closeStudents,
} from "../task/solve-submit-helpers";
export const tabs = (page: Page): Locator => page.getByRole("tab");
export { pushRoute } from "../sessions/session-create-helpers";
export { focusUntil, passInSteps } from "../robustness/data-loading-helpers";
