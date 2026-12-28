import { Mode } from "../mode";
import {
  createSession,
  getSubmission,
  jsonOf,
  Session,
  studentPath,
} from "./helpers/iframe-session";
import { rejectionOf } from "./helpers/iframe-task-transfer";

jest.mock("../iframe-rpc/src", () => ({
  Language: { en: "en", fr: "fr" },
  AppCrtIframeApi: class {},
}));
jest.mock("../iframe-rpc/src/methods/load-task", () => ({
  isLoadTaskWithTask: (params: object): boolean => "task" in params,
}));
jest.mock("../iframe-rpc/src/methods/export-task", () => ({
  JUPYTER_TASK_EXPORT_FILENAME: "export.zip",
}));
jest.mock("@jupyterlab/notebook", () => ({
  NotebookActions: {},
  NotebookPanel: class {},
}));
jest.mock("../command", () => ({
  runAssignCommand: "notebook-runner:run-assign",
  runGradingCommand: "notebook-runner:run-grading",
}));
jest.mock("../ui-blocker", () => ({ blockUserInterface: jest.fn() }));
jest.mock("../task-converter", () => ({ importCrtInternalTask: jest.fn() }));
jest.mock("../format-detector", () => ({ detectTaskFormat: jest.fn() }));

beforeEach(() => {
  jest.spyOn(console, "debug").mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
});

const testResult = (
  name: string,
  score?: number,
  max_score?: number,
): object => ({
  name,
  score,
  max_score,
  output: "",
});

const entry = (name: string): object => ({
  contextName: studentPath,
  identifier: name,
  name,
});

const graded = (...tests: object[]): Session => {
  const session = createSession();
  session.execute.mockImplementation(async (command) => {
    session.events.push(`execute:${command}`);
    return { tests };
  });
  return session;
};

describe("EmbeddedPythonCallbacks.getSubmission results", () => {
  it("should split the tests by their score and keep the order", async () => {
    const { callbacks } = graded(
      testResult("low", 0, 2),
      testResult("full", 2, 2),
      testResult("above", 3, 2),
      testResult("partial", 1.5, 2),
      testResult("also full", 1, 1),
    );

    const submission = await getSubmission(callbacks);

    expect(submission.failedTests.map((t) => t.name)).toEqual([
      "low",
      "partial",
    ]);
    expect(submission.passedTests.map((t) => t.name)).toEqual([
      "full",
      "above",
      "also full",
    ]);
  });

  // Quirk: a graded test without a score or a maximum disappears.
  it("should leave a test without score or maximum out of both lists (quirk)", async () => {
    const { callbacks } = graded(
      testResult("no score", undefined, 1),
      testResult("no maximum", 1, undefined),
      testResult("neither"),
      testResult("scored", 1, 1),
    );

    const submission = await getSubmission(callbacks);

    expect(submission.passedTests.map((t) => t.name)).toEqual(["scored"]);
    expect(submission.failedTests).toEqual([]);
  });

  it("should count zero of zero as passed", async () => {
    const { callbacks } = graded(testResult("empty", 0, 0));

    const submission = await getSubmission(callbacks);

    expect(submission.passedTests.map((t) => t.name)).toEqual(["empty"]);
    expect(submission.failedTests).toEqual([]);
  });

  it("should describe each test by the student notebook and the test name", async () => {
    const { callbacks } = graded(
      testResult("q1", 1, 1),
      testResult("q2", 0, 1),
    );

    const submission = await getSubmission(callbacks);

    expect(submission.passedTests).toStrictEqual([entry("q1")]);
    expect(submission.failedTests).toStrictEqual([entry("q2")]);
  });

  it("should return empty lists and the file when there are no tests", async () => {
    const { callbacks } = graded();

    const submission = await getSubmission(callbacks);

    expect(submission.passedTests).toEqual([]);
    expect(submission.failedTests).toEqual([]);
    expect(await jsonOf(submission.file)).toEqual({ cells: ["stored"] });
  });
});

describe("EmbeddedPythonCallbacks.getSubmission file", () => {
  it("should read the student notebook after the grading run", async () => {
    const { callbacks, events, get } = graded(testResult("q1", 1, 1));

    const submission = await getSubmission(callbacks);

    expect(events).toEqual([
      "execute:notebook-runner:run-grading",
      `get:${studentPath}`,
    ]);
    expect(get.mock.calls).toEqual([[studentPath, { content: true }]]);
    expect(submission.file.type).toBe("application/json");
    expect(await jsonOf(submission.file)).toEqual({ cells: ["stored"] });
  });

  it("should return the student notebook in edit mode too", async () => {
    const { callbacks, get } = createSession({ mode: Mode.edit });

    await getSubmission(callbacks);

    expect(get.mock.calls.map(([path]) => path)).toEqual([studentPath]);
  });

  it("should reject with the grading error and read nothing", async () => {
    const failure = new Error("grading failed");
    const { callbacks, execute, get } = createSession();
    execute.mockRejectedValue(failure);

    expect(await rejectionOf(getSubmission(callbacks))).toBe(failure);
    expect(get).not.toHaveBeenCalled();
  });

  it("should reject when the student notebook cannot be read", async () => {
    const failure = new Error("unreadable");
    const { callbacks, get } = createSession();
    get.mockRejectedValue(failure);

    expect(await rejectionOf(getSubmission(callbacks))).toBe(failure);
  });
});
