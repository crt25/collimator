import { Mode } from "../mode";
import { importCrtInternalTask } from "../task-converter";
import { blob } from "./helpers/iframe-api";
import {
  autograderPath,
  createSession,
  jsonOf,
  loadGivenTask,
  loadSavedSubmission,
  stubLocation,
  studentPath,
} from "./helpers/iframe-session";
import {
  internalTask,
  rejectionOf,
  widget,
} from "./helpers/iframe-task-transfer";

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

const task = blob("the task");
const submission = blob('{"cells":["mine"]}', "application/json");

const loadFailureLogged = (): boolean =>
  jest
    .mocked(console.error)
    .mock.calls.some(([first]) =>
      String(first).includes("Project load failure"),
    );

beforeEach(() => {
  jest.resetAllMocks();
  jest.spyOn(console, "debug").mockImplementation(() => {});
  jest.spyOn(console, "error").mockImplementation(() => {});
  jest.mocked(importCrtInternalTask).mockResolvedValue(internalTask());
});

afterAll(() => {
  jest.restoreAllMocks();
});

describe("EmbeddedPythonCallbacks.loadSubmission", () => {
  it("should close, write the autograder and the submission, open and report", async () => {
    const open = widget();
    const session = createSession({ widgets: [open] });
    open.dispose.mockImplementation(() => {
      session.events.push("dispose");
      open.emitDisposed();
    });

    await expect(
      loadSavedSubmission(session.callbacks, task, submission),
    ).resolves.toBeUndefined();

    expect(jest.mocked(importCrtInternalTask).mock.calls[0][0]).toBe(task);
    const watched = [
      "dispose",
      `save:${autograderPath}`,
      `save:${studentPath}`,
      `open:${studentPath}`,
      "report",
    ];
    expect(session.events.filter((event) => watched.includes(event))).toEqual(
      watched,
    );
    expect(session.entries.get(autograderPath)).toEqual({
      type: "file",
      format: "base64",
      content: "AQID",
    });
    expect(session.entries.get(studentPath)).toEqual({
      type: "file",
      format: "json",
      content: { cells: ["mine"] },
    });
  });

  it("should write none of the teacher files of the task", async () => {
    const { callbacks, savedPaths } = createSession();

    await loadSavedSubmission(callbacks, task, submission);

    expect(savedPaths()).toContain(studentPath);
    expect(savedPaths()).not.toContain("/task.ipynb");
    expect(savedPaths()).not.toContain("/grading_data/gd.txt");
    expect(savedPaths()).not.toContain("/grading_src/gs.py");
  });

  // Known bug: the data and source files of the task are dropped, although the
  // student notebook is meant to have them. The inner assertion is the correct
  // behavior; this test fails once the bug is fixed.
  it("should write the data and source files of the task (known bug)", async () => {
    const fromTask = createSession();
    const { callbacks, savedPaths } = createSession();

    await loadGivenTask(fromTask.callbacks, task);
    await loadSavedSubmission(callbacks, task, submission);

    // control: loading the same task writes them, and the submission was loaded
    expect(fromTask.savedPaths()).toEqual(
      expect.arrayContaining(["/data/d.txt", "/src/s.py"]),
    );
    expect(savedPaths()).toContain(studentPath);

    expect(() =>
      expect(savedPaths()).toEqual(
        expect.arrayContaining(["/data/d.txt", "/src/s.py"]),
      ),
    ).toThrow();
  });

  it("should report the loaded submission as the start solution", async () => {
    const { callbacks, send } = createSession();

    await loadSavedSubmission(callbacks, task, submission);

    expect(send.mock.calls[0][0]).toBe("postTaskStarted");
    expect(await jsonOf(send.mock.calls[0][1].solution)).toEqual({
      cells: ["mine"],
    });
  });

  it("should show the submission without a report in show mode", async () => {
    const session = createSession({ mode: Mode.show });

    await loadSavedSubmission(session.callbacks, task, submission);

    expect(session.savedPaths()).toContain(studentPath);
    expect(session.openOrReveal.mock.calls).toEqual([[studentPath]]);
    expect(session.send).not.toHaveBeenCalled();
  });

  it("should open the template, which it does not write, in edit mode", async () => {
    const session = createSession({ mode: Mode.edit });

    await loadSavedSubmission(session.callbacks, task, submission);

    expect(session.openOrReveal.mock.calls).toEqual([["/task.ipynb"]]);
    expect(session.savedPaths()).toContain(studentPath);
    expect(session.savedPaths()).not.toContain("/task.ipynb");
  });
});

describe("EmbeddedPythonCallbacks.loadSubmission failures", () => {
  it("should leave the documents open when the task cannot be imported", async () => {
    const failure = new Error("bad archive");
    jest.mocked(importCrtInternalTask).mockRejectedValue(failure);
    const open = widget();
    const session = createSession({ widgets: [open] });

    expect(
      await rejectionOf(
        loadSavedSubmission(session.callbacks, task, submission),
      ),
    ).toBe(failure);

    expect(open.dispose).not.toHaveBeenCalled();
    expect(session.save).not.toHaveBeenCalled();
    expect(loadFailureLogged()).toBe(true);
  });

  it("should reject a failing write after the documents were closed", async () => {
    const failure = new Error("disk full");
    const open = widget();
    const session = createSession({ widgets: [open] });
    session.save.mockImplementation(async (path) => {
      if (path === autograderPath) {
        throw failure;
      }
    });

    expect(
      await rejectionOf(
        loadSavedSubmission(session.callbacks, task, submission),
      ),
    ).toBe(failure);

    expect(open.dispose).toHaveBeenCalledTimes(1);
    expect(session.openOrReveal).not.toHaveBeenCalled();
    expect(session.send).not.toHaveBeenCalled();
    expect(loadFailureLogged()).toBe(true);
  });

  it("should reject a submission that is not JSON after writing the autograder", async () => {
    const session = createSession();

    const error = await rejectionOf(
      loadSavedSubmission(
        session.callbacks,
        task,
        blob("not json", "application/json"),
      ),
    );

    expect(error.name).toBe("SyntaxError");
    expect(session.savedPaths()).toContain(autograderPath);
    expect(session.savedPaths()).not.toContain(studentPath);
    expect(session.openOrReveal).not.toHaveBeenCalled();
  });
});

describe("EmbeddedPythonCallbacks.loadSubmission language", () => {
  let location: ReturnType<typeof stubLocation>;

  beforeEach(() => {
    location = stubLocation();
  });

  afterEach(() => {
    location.restore();
  });

  it("should apply the language of the request before the import", async () => {
    const session = createSession();
    jest.mocked(importCrtInternalTask).mockImplementation(async () => {
      session.events.push("import");
      return internalTask();
    });

    await loadSavedSubmission(session.callbacks, task, submission, "fr");

    expect(session.events.slice(0, 2)).toEqual(["set:fr_FR", "import"]);
    expect(session.send.mock.calls[0][1].locale).toBe("fr");
  });

  it("should reject a locale failure without the load failure log", async () => {
    const failure = new Error("no settings");
    const session = createSession();
    session.load.mockRejectedValue(failure);

    expect(
      await rejectionOf(
        loadSavedSubmission(session.callbacks, task, submission),
      ),
    ).toBe(failure);

    expect(importCrtInternalTask).not.toHaveBeenCalled();
    expect(loadFailureLogged()).toBe(false);
  });
});
