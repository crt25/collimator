/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { APIRequestContext, Locator, Page } from "@playwright/test";
import { expect } from "../../helpers";
import { useAdminUser } from "../../authentication-helpers";
import { adminUser } from "../../setup/seeding/user";
import checkXPositionWithAssertion from "../sessions/tasks/scratch/check-x-position-with-assertion";
import {
  createStoredClass,
  createStoredLesson,
} from "../sessions/session-form-fields-helpers";
import {
  adminHeaders,
  Lesson,
  paths,
  solutionWithAssertion,
} from "./solve-submit-helpers";
import {
  getSolutionsControllerFindCurrentAnalysesV0Url,
  getSolutionsControllerPatchStudentReferenceSolutionsV0Url,
} from "@/api/collimator/generated/endpoints/solutions/solutions";
import { getAuthenticationControllerLoginAnonymousStudentV0Url } from "@/api/collimator/generated/endpoints/authentication/authentication";

export const instructionsText = "Sort and preview the showcased solutions.";
export const helpText = "Click on a student name to view their solution.";
export const addResultText = "Add Result to Showcase";
export const openShowcaseText = "Open Showcase Page";
export const initialText = "Initial task solution";
export const cannotDecryptText = "Unable to decrypt identity";
export const loadErrorText =
  "An error occurred while loading this content. Please try again later.";

export const unique = (label: string): string =>
  `${label} ${Date.now()} ${Math.random().toString(36).slice(2, 6)}`;

/** A reference solution of a task: its title and the project file. */
export type ReferenceInput = { title: string; file: Buffer };

/** A student with a stored submission. */
export type Submitted = {
  studentId: number;
  token: string;
  hash: string;
  /** The text of the stored project file. */
  text: string;
};

/** The analyses of the task, as the backend answers the teacher's page. */
export type Analysis = {
  solutionId: string;
  solutionHash: string;
  studentId?: number;
  isLatest: boolean;
  isReferenceSolution: boolean;
  title?: string;
  isInitialTaskSolution?: boolean;
};

type RawAnalysis = Omit<Analysis, "solutionId"> & {
  studentSolutionId?: number | null;
  referenceSolutionId?: number | null;
};

/** The id the page gives an analysis (the same rule as the page model). */
const idOfRaw = (raw: RawAnalysis): string =>
  raw.referenceSolutionId !== undefined && raw.referenceSolutionId !== null
    ? `REFERENCE:${raw.referenceSolutionId}`
    : `STUDENT:${raw.studentSolutionId ?? raw.solutionHash}`;

export type ShowcaseLesson = Lesson & {
  /** Per task: the project file of the initial solution and of the others. */
  files: { initial: Buffer; references: Buffer[] }[];
  taskTitles: string[];
  className: string;
  lessonTitle: string;
};

/** A project file whose assertion has a unique name: no other test stores it. */
export const uniqueProject = (label = "showcase"): Promise<Buffer> =>
  solutionWithAssertion({ expected: "10", name: unique(label) });

/**
 * Creates a task through the API. The initial solution is the stock one, the
 * others are the given reference solutions with their own project files.
 */
export const createTaskWithReferences = async (
  request: APIRequestContext,
  apiURL: string,
  title: string,
  references: ReferenceInput[],
  initialFile?: Buffer,
): Promise<number> => {
  const form = new FormData();
  form.append("title", title);
  form.append("description", "A stored description.");
  form.append("type", "SCRATCH");
  form.append("isPublic", "false");
  form.append(
    "taskFile",
    new Blob([new Uint8Array(await checkXPositionWithAssertion.template())], {
      type: checkXPositionWithAssertion.mimeType.template,
    }),
    "task.sb3",
  );
  form.append(
    "referenceSolutions",
    JSON.stringify([
      { title: "initial", description: "initial", isInitial: true, tests: [] },
      ...references.map((reference) => ({
        title: reference.title,
        description: `${reference.title} description`,
        isInitial: false,
        tests: [],
      })),
    ]),
  );
  form.append(
    "referenceSolutionsFiles",
    new Blob(
      [
        new Uint8Array(
          initialFile ??
            (await checkXPositionWithAssertion.solutions.correct[0]()),
        ),
      ],
      { type: checkXPositionWithAssertion.mimeType.solution },
    ),
    "solution.json",
  );
  for (const reference of references) {
    form.append(
      "referenceSolutionsFiles",
      new Blob([new Uint8Array(reference.file)], {
        type: "application/json",
      }),
      "solution.json",
    );
  }

  const response = await request.post(`${apiURL}/api/v0/tasks`, {
    headers: adminHeaders(),
    multipart: form,
  });
  expect(response.status(), await response.text()).toBe(201);

  return (await response.json()).id;
};

/**
 * A lesson of its own with tasks. `references` lists, per task, the reference
 * solutions the task gets (none for a plain task).
 */
export const createShowcaseLesson = async (
  request: APIRequestContext,
  apiURL: string,
  options: {
    isAnonymous?: boolean;
    references?: ReferenceInput[][];
  } = {},
): Promise<ShowcaseLesson> => {
  const { isAnonymous = true, references = [[], []] } = options;
  const suffix = unique("x").slice(2);
  const className = `showcase class ${suffix}`;
  const lessonTitle = `showcase lesson ${suffix}`;
  const classId = await createStoredClass(request, apiURL, className);
  const taskTitles = references.map(
    (_, index) => `showcase task ${index + 1} ${suffix}`,
  );
  const taskIds: number[] = [];
  const files: ShowcaseLesson["files"] = [];
  for (const [index, title] of taskTitles.entries()) {
    const initial = await uniqueProject("initial");
    files.push({
      initial,
      references: references[index].map((reference) => reference.file),
    });
    taskIds.push(
      await createTaskWithReferences(
        request,
        apiURL,
        title,
        references[index],
        initial,
      ),
    );
  }
  const { sessionId } = await createStoredLesson(request, apiURL, {
    classId,
    title: lessonTitle,
    taskIds,
    isAnonymous,
  });

  return {
    classId,
    sessionId,
    taskIds,
    link: "",
    files,
    taskTitles,
    className,
    lessonTitle,
  };
};

/** A new anonymous student, signed in through the API. */
export const loginStudent = async (
  request: APIRequestContext,
  apiURL: string,
  lesson: Lesson,
): Promise<{ studentId: number; token: string }> => {
  const login = await request.post(
    `${apiURL}${getAuthenticationControllerLoginAnonymousStudentV0Url()}`,
    { data: { classId: lesson.classId, sessionId: lesson.sessionId } },
  );
  expect(login.ok()).toBe(true);
  const { authenticationToken, studentId } = await login.json();

  return { studentId, token: authenticationToken };
};

/** Stores a project file as the next solution of a signed-in student. */
export const submitFile = async (
  apiURL: string,
  lesson: Lesson,
  student: { studentId: number; token: string },
  file: Buffer,
  taskId = lesson.taskIds[0],
): Promise<Submitted> => {
  const form = new FormData();
  form.append(
    "tests",
    JSON.stringify([
      {
        identifier: "id-api",
        name: "api test",
        contextName: "api",
        passed: true,
      },
    ]),
  );
  form.append(
    "file",
    new Blob([new Uint8Array(file)], { type: "application/json" }),
    "solution.json",
  );
  form.append("happenedAt", new Date().toISOString());

  const upload = await fetch(`${apiURL}${paths(lesson, taskId).submit}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${student.token}` },
    body: form,
  });
  const text = await upload.text();
  expect(upload.status, text).toBe(201);
  const body = JSON.parse(text);

  return {
    ...student,
    hash: body.solution.hash,
    text: file.toString("utf-8"),
  };
};

/** A new student with one stored submission. */
export const submitNewStudent = async (
  request: APIRequestContext,
  apiURL: string,
  lesson: Lesson,
  file?: Buffer,
  taskId = lesson.taskIds[0],
): Promise<Submitted> =>
  submitFile(
    apiURL,
    lesson,
    await loginStudent(request, apiURL, lesson),
    file ?? (await uniqueProject()),
    taskId,
  );

/** The analyses of the task as the backend answers the teacher's page. */
export const readAnalyses = async (
  request: APIRequestContext,
  apiURL: string,
  lesson: Lesson,
  taskId = lesson.taskIds[0],
): Promise<Analysis[]> => {
  const response = await request.get(
    `${apiURL}${getSolutionsControllerFindCurrentAnalysesV0Url(lesson.classId, lesson.sessionId, taskId)}`,
    { headers: adminHeaders() },
  );
  if (!response.ok()) {
    return [];
  }

  const body = await response.json();
  const raw = [
    ...body.studentAnalyses,
    ...body.referenceAnalyses,
  ] as RawAnalysis[];

  return raw.map((entry) => ({ ...entry, solutionId: idOfRaw(entry) }));
};

/** Waits until the backend has analysed every one of the submissions. */
export const waitForAnalyses = (
  request: APIRequestContext,
  apiURL: string,
  lesson: Lesson,
  submissions: Submitted[],
  taskId = lesson.taskIds[0],
) =>
  expect
    .poll(
      async () => {
        const analyses = await readAnalyses(request, apiURL, lesson, taskId);

        return submissions.every((submission) =>
          analyses.some(
            (analysis) =>
              analysis.studentId === submission.studentId &&
              analysis.solutionHash === submission.hash,
          ),
        );
      },
      {
        message: "the backend did not analyse the solutions",
        timeout: 45_000,
      },
    )
    .toBe(true);

/** Waits until the backend has analysed this many reference solutions. */
export const waitForReferenceAnalyses = (
  request: APIRequestContext,
  apiURL: string,
  lesson: Lesson,
  count: number,
  taskId = lesson.taskIds[0],
) =>
  expect
    .poll(
      async () =>
        (await readAnalyses(request, apiURL, lesson, taskId)).filter(
          (analysis) => analysis.solutionId.startsWith("REFERENCE:"),
        ).length,
      {
        message: "the backend did not analyse the reference solutions",
        timeout: 45_000,
      },
    )
    .toBeGreaterThanOrEqual(count);

export const referencePath = (
  lesson: Lesson,
  studentId: number,
  taskId = lesson.taskIds[0],
) =>
  getSolutionsControllerPatchStudentReferenceSolutionsV0Url(
    lesson.classId,
    lesson.sessionId,
    taskId,
    studentId,
  );

/** Stars or unstars solutions of a student through the API, as the teacher. */
export const star = async (
  request: APIRequestContext,
  apiURL: string,
  lesson: Lesson,
  submitted: { studentId: number; hash: string },
  isReference = true,
  taskId = lesson.taskIds[0],
) => {
  const response = await request.patch(
    `${apiURL}${referencePath(lesson, submitted.studentId, taskId)}`,
    {
      headers: adminHeaders(),
      data: { isReference, solutionHashes: [submitted.hash] },
    },
  );
  expect(response.ok()).toBe(true);
};

/** The id the showcase page gives to the starred student solution. */
export const solutionIdOf = async (
  request: APIRequestContext,
  apiURL: string,
  lesson: Lesson,
  submitted: { studentId: number; hash: string },
  taskId = lesson.taskIds[0],
): Promise<string> => {
  const found = (await readAnalyses(request, apiURL, lesson, taskId)).find(
    (analysis) =>
      analysis.studentId === submitted.studentId &&
      analysis.solutionHash === submitted.hash,
  );
  expect(found, "the analysis of the solution").toBeDefined();

  return found!.solutionId;
};

/** Students with stored and analysed work, the first `starred` of them starred. */
export const prepareStudents = async (
  request: APIRequestContext,
  apiURL: string,
  lesson: Lesson,
  count: number,
  starred = count,
  taskId = lesson.taskIds[0],
): Promise<(Submitted & { id: string })[]> => {
  const students: Submitted[] = [];
  for (let index = 0; index < count; index++) {
    students.push(
      await submitNewStudent(request, apiURL, lesson, undefined, taskId),
    );
  }
  await waitForAnalyses(request, apiURL, lesson, students, taskId);
  for (const student of students.slice(0, starred)) {
    await star(request, apiURL, lesson, student, true, taskId);
  }

  return Promise.all(
    students.map(async (student) => ({
      ...student,
      id: await solutionIdOf(request, apiURL, lesson, student, taskId),
    })),
  );
};

export const showcasePath = (lesson: Lesson, taskId = lesson.taskIds[0]) =>
  `/class/${lesson.classId}/session/${lesson.sessionId}/task/${taskId}/showcase`;

export const studentsPath = (lesson: Lesson, taskId = lesson.taskIds[0]) =>
  `/class/${lesson.classId}/session/${lesson.sessionId}/task/${taskId}/student`;

/** The page model of the showcase page. */
export class ShowcasePageModel {
  protected constructor(readonly page: Page) {}

  static async create(page: Page): Promise<ShowcasePageModel> {
    await expect(page.getByText(instructionsText)).toBeVisible();

    return new ShowcasePageModel(page);
  }

  get listbox(): Locator {
    return this.page.getByRole("listbox");
  }

  get rows(): Locator {
    return this.page.getByRole("option");
  }

  row(solutionId: string): Locator {
    return this.page.locator(`[data-value="${solutionId}"]`);
  }

  closeButton(solutionId: string): Locator {
    return this.row(solutionId).getByRole("button");
  }

  get help(): Locator {
    return this.page.getByText(helpText);
  }

  get addResultButton(): Locator {
    return this.page.getByRole("button", { name: addResultText });
  }

  get openShowcaseButton(): Locator {
    return this.page.getByRole("button", { name: openShowcaseText });
  }

  /** The ids of the rows in the order of the list. */
  async ids(): Promise<string[]> {
    return this.rows.evaluateAll((rows) =>
      rows.map((row) => row.getAttribute("data-value") ?? ""),
    );
  }

  /** Waits for exactly this order of rows. */
  async expectIds(ids: string[]): Promise<void> {
    await expect(this.rows).toHaveCount(ids.length);
    await expect
      .poll(() => this.ids(), { message: "the order of the rows" })
      .toEqual(ids);
  }

  /** The stored order of one task: solution id to index. */
  async stored(taskId: number): Promise<Record<string, number> | undefined> {
    return this.page.evaluate((id) => {
      const raw = localStorage.getItem("showcaseOrder");
      if (raw === null) {
        return undefined;
      }

      return JSON.parse(raw).orderIndexByTaskAndSolutionId[id];
    }, taskId);
  }

  /** The whole stored value, or null when nothing was stored. */
  async storedValue(): Promise<unknown> {
    return this.page.evaluate(() => {
      const raw = localStorage.getItem("showcaseOrder");

      return raw === null ? null : JSON.parse(raw);
    });
  }

  /** Clicks a row until it is selected: a click right after the page opened can be lost. */
  async select(solutionId: string): Promise<void> {
    await expect(async () => {
      if (
        (await this.row(solutionId).getAttribute("aria-selected")) !== "true"
      ) {
        await this.row(solutionId).click();
      }
      await expect(this.row(solutionId)).toHaveAttribute(
        "aria-selected",
        "true",
        { timeout: 1500 },
      );
    }).toPass();
  }

  /** Drags a row onto another row with real pointer events. */
  async drag(fromId: string, toId: string): Promise<void> {
    const from = await this.row(fromId).boundingBox();
    const to = await this.row(toId).boundingBox();
    expect(from, "the row to drag").not.toBeNull();
    expect(to, "the row to drop on").not.toBeNull();
    const startX = from!.x + from!.width / 2;
    const startY = from!.y + from!.height / 2;
    const endY = to!.y + to!.height / 2;

    await this.page.mouse.move(startX, startY);
    await this.page.mouse.down();
    const steps = 8;
    for (let step = 1; step <= steps; step++) {
      await this.page.mouse.move(
        startX,
        startY + ((endY - startY) * step) / steps,
      );
    }
    await this.page.mouse.up();
  }
}

/** Opens the showcase page of a task as the teacher. */
export const openShowcase = async (
  page: Page,
  baseURL: string,
  lesson: Lesson,
  taskId = lesson.taskIds[0],
): Promise<ShowcasePageModel> => {
  await useAdminUser(page.context());
  await page.goto(`${baseURL}${showcasePath(lesson, taskId)}`);

  return ShowcasePageModel.create(page);
};

/** Writes the stored order before the first load of any page. */
export const storeOrderBeforeLoad = (page: Page, value: string) =>
  page.addInitScript((stored) => {
    if (localStorage.getItem("showcaseOrder") === null) {
      localStorage.setItem("showcaseOrder", stored);
    }
  }, value);

export { adminUser };

/**
 * Lets the backend analyse the reference solutions of a task: the analysis is
 * made for a stored file whatever sends it, and the background job which would
 * do it for the reference solutions is off while the tests run. A student
 * sends the same files.
 */
export const analyseReferences = async (
  request: APIRequestContext,
  apiURL: string,
  lesson: ShowcaseLesson,
  taskIndex = 0,
  options: { initial?: boolean } = {},
): Promise<void> => {
  const taskId = lesson.taskIds[taskIndex];
  const { initial, references } = lesson.files[taskIndex];
  const sent: Submitted[] = [];
  for (const file of [...(options.initial ? [initial] : []), ...references]) {
    sent.push(await submitNewStudent(request, apiURL, lesson, file, taskId));
  }
  await waitForAnalyses(request, apiURL, lesson, sent, taskId);
  await waitForReferenceAnalyses(request, apiURL, lesson, sent.length, taskId);
};

/** The part of a project text which names it: unique per file made here. */
export const nameInText = (text: string): string => {
  const found = text.match(/(showcase|initial) \d+ [a-z0-9]+/);
  expect(found, "the name in the project text").not.toBeNull();

  return found![0];
};

/** The ids the page gives the task reference solutions, by title. */
export const referenceIds = async (
  request: APIRequestContext,
  apiURL: string,
  lesson: Lesson,
  taskId = lesson.taskIds[0],
): Promise<Record<string, string>> =>
  Object.fromEntries(
    (await readAnalyses(request, apiURL, lesson, taskId))
      .filter((analysis) => analysis.solutionId.startsWith("REFERENCE:"))
      .map((analysis) => [
        analysis.isInitialTaskSolution ? "initial" : analysis.title!,
        analysis.solutionId,
      ]),
  );

/** The stored value for one task, as the page writes it. */
export const orderValue = (
  taskId: number,
  order: Record<string, number>,
  others: Record<number, Record<string, number>> = {},
): string =>
  JSON.stringify({
    orderIndexByTaskAndSolutionId: { ...others, [taskId]: order },
  });
