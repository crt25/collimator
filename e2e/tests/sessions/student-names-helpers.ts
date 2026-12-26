/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { APIRequestContext, Page } from "@playwright/test";
import {
  adminKey,
  analysisDto,
  freshStudentId,
  insertStudent,
  makeLesson,
  openDatabase,
  referenceDto,
} from "./progress-overview-helpers";
import type { Lesson } from "../task/solve-submit-helpers";
import type { CurrentStudentAnalysisDto } from "@/api/collimator/generated/models";

export {
  analysisDto,
  anonymizeSwitch,
  addRoster,
  bodyRows,
  cannotDecryptText,
  chooseFrench,
  closeStudents,
  expect,
  freshId,
  freshLesson,
  freshStudentId,
  infoIcon,
  insertStudent,
  makeLesson,
  mockWork,
  namesOnPage,
  nicknameFor,
  nicknameOf,
  openDatabase,
  openProgress,
  pagerButton,
  referenceDto,
  solutionDto,
  stubStudents,
  fakeStudent,
  adminKey,
  asPseudonym,
  studentIdOf,
  submitStub,
  passing,
  toggleAnonymization,
  watchConsole,
} from "./progress-overview-helpers";
export { nameOf, nameCells, newClass } from "../classes/class-students-helpers";

/**
 * A lesson which is not anonymous, in a class with one student whose identity
 * the admin can decrypt (real rows in the database of the run).
 */
export const lessonWithStudent = async (
  request: APIRequestContext,
  apiURL: string,
  workerConfig: Parameters<typeof openDatabase>[0],
  options: {
    name?: string;
    studentId?: number;
    pseudonym?: "known" | "garbage" | "none";
    isAnonymous?: boolean;
  } = {},
) => {
  const lesson = await makeLesson(request, apiURL, {
    isAnonymous: options.isAnonymous ?? false,
  });
  const studentId = options.studentId ?? freshStudentId();
  const db = await openDatabase(workerConfig);
  try {
    const key = await adminKey(db);
    const kind = options.pseudonym ?? "known";
    await insertStudent(db, lesson.classId, {
      studentId,
      keyPairId: kind === "none" ? null : key.id,
      pseudonym:
        kind === "known"
          ? await key.encrypt(options.name ?? realName)
          : undefined,
    });

    return { lesson, studentId, keyPairId: key.id };
  } finally {
    await db.end();
  }
};

export const realName = "Ada Lovelace";

/** The text the page shows while a name is being decrypted. */
export const decryptingText = "Decrypting...";

/**
 * A program tree the analysis pages can read: one actor, one listener whose
 * action is a sequence of `count` statements of one kind. Two trees with
 * different kinds or counts have a distance above zero.
 */
export const tree = (kind: "break" | "continue", count: number) => [
  {
    nodeType: "actor",
    eventListeners: [
      {
        nodeType: "eventListener",
        condition: { event: "event_whenflagclicked", parameters: [] },
        action: {
          nodeType: "statement",
          statementType: "sequence",
          statements: Array.from({ length: count }, () => ({
            nodeType: "statement",
            statementType: kind,
          })),
        },
      },
    ],
    functionDeclarations: [],
  },
];

/** The current analysis of a student's work with a program tree of its own. */
export const analysisWithTree = (options: {
  lesson: Lesson;
  studentId: number;
  tree: ReturnType<typeof tree>;
  tests?: boolean[];
  pseudonym?: string | null;
  keyPairId?: number | null;
  solutionId: number;
  starred?: boolean;
}): CurrentStudentAnalysisDto => ({
  ...analysisDto({
    lesson: options.lesson,
    studentId: options.studentId,
    tests: options.tests ?? [true],
  }),
  genericAst: JSON.stringify(options.tree),
  studentSolutionId: options.solutionId,
  isStudentSolution: true,
  isReferenceSolution: options.starred ?? false,
  studentPseudonym: options.pseudonym ?? null,
  studentKeyPairId: options.keyPairId ?? null,
});

/** A reference solution whose program tree the analysis pages can read. */
export const referenceWithTree = (lesson: Lesson) => ({
  ...referenceDto(lesson),
  genericAst: JSON.stringify(tree("break", 2)),
});

export const lessonPath = (lesson: Lesson, taskId = lesson.taskIds[0]) =>
  `/class/${lesson.classId}/session/${lesson.sessionId}/task/${taskId}`;

export const stored = (page: Page): Promise<string | null> =>
  page.evaluate(() => localStorage.getItem("anonymization"));

export const excludedNumbers = [4, 9, 13, 14, 17, 18, 28, 43, 49, 69, 88];

/** The part of a nickname after its last dash: the number. */
export const numberPart = (nickname: string): string =>
  nickname.slice(nickname.lastIndexOf("-") + 1);

/** The part of a nickname before its last dash: the animal. */
export const animalPart = (nickname: string): string =>
  nickname.slice(0, nickname.lastIndexOf("-"));

/** Makes the page start with the choice to show the real names (or not). */
export const startWithChoice = (page: Page, value: string): Promise<unknown> =>
  page.addInitScript((stored) => {
    localStorage.setItem("anonymization", stored);
  }, value);

export const showNames = JSON.stringify({ showActualName: true });
