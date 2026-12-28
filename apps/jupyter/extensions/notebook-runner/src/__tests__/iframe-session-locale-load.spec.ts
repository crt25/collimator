import { importCrtInternalTask } from "../task-converter";
import { blob } from "./helpers/iframe-api";
import {
  autograderPath,
  createSession,
  loadDefaultTask,
  loadGivenTask,
  stubLocation,
  studentPath,
} from "./helpers/iframe-session";
import {
  internalTask,
  rejectionOf,
  settle,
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

/** Records the import among the events of the session. */
const logImport = (events: string[]): void => {
  jest.mocked(importCrtInternalTask).mockImplementation(async () => {
    events.push("import");
    return internalTask();
  });
};

const loadFailure = (): unknown[] => [
  expect.stringContaining("RPC: loadTask failed"),
  expect.anything(),
];

beforeEach(() => {
  jest.resetAllMocks();
  jest.spyOn(console, "debug").mockImplementation(() => {});
  jest.spyOn(console, "error").mockImplementation(() => {});
  jest.mocked(importCrtInternalTask).mockResolvedValue(internalTask());
});

afterAll(() => {
  jest.restoreAllMocks();
});

describe("EmbeddedPythonCallbacks.loadTask without a task", () => {
  it("should open the current notebook and replace nothing", async () => {
    const open = widget();
    const session = createSession({ widgets: [open] });

    await expect(loadDefaultTask(session.callbacks)).resolves.toBeUndefined();

    expect(session.openOrReveal.mock.calls).toEqual([[studentPath]]);
    expect(session.send).toHaveBeenCalledTimes(1);
    expect(importCrtInternalTask).not.toHaveBeenCalled();
    expect(open.dispose).not.toHaveBeenCalled();
    expect(session.save).not.toHaveBeenCalled();
  });
});

describe("EmbeddedPythonCallbacks.loadTask with a task", () => {
  it("should import, close the documents, write, open and report in that order", async () => {
    const open = widget();
    const session = createSession({ widgets: [open] });
    open.dispose.mockImplementation(() => {
      session.events.push("dispose");
      open.emitDisposed();
    });
    logImport(session.events);

    await expect(
      loadGivenTask(session.callbacks, task),
    ).resolves.toBeUndefined();

    expect(jest.mocked(importCrtInternalTask).mock.calls[0][0]).toBe(task);
    const watched = [
      "import",
      "dispose",
      `save:${studentPath}`,
      `open:${studentPath}`,
      "report",
    ];
    expect(session.events.filter((event) => watched.includes(event))).toEqual(
      watched,
    );
  });

  it("should close the document widgets only", async () => {
    const first = widget();
    const second = widget();
    const other = widget({ document: false });
    const { callbacks } = createSession({ widgets: [first, other, second] });

    await loadGivenTask(callbacks, task);

    expect(first.dispose).toHaveBeenCalledTimes(1);
    expect(second.dispose).toHaveBeenCalledTimes(1);
    expect(other.dispose).not.toHaveBeenCalled();
  });

  it("should write only after the closed documents are disposed", async () => {
    const slow = widget({ emits: false });
    const { callbacks, save } = createSession({ widgets: [slow] });

    const run = loadGivenTask(callbacks, task);
    await settle();

    expect(slow.dispose).toHaveBeenCalledTimes(1);
    expect(save).not.toHaveBeenCalled();

    slow.emitDisposed();
    await run;

    expect(save).toHaveBeenCalled();
  });

  it("should discard unsaved edits instead of saving them", async () => {
    const dirty = widget({ dirty: true });
    const { callbacks } = createSession({ widgets: [dirty] });

    await loadGivenTask(callbacks, task);

    expect(dirty.context?.save).not.toHaveBeenCalled();
    expect(dirty.dispose).toHaveBeenCalledTimes(1);
  });

  it("should leave the documents open when the task cannot be imported", async () => {
    const failure = new Error("bad archive");
    jest.mocked(importCrtInternalTask).mockRejectedValue(failure);
    const open = widget();
    const session = createSession({ widgets: [open] });

    expect(await rejectionOf(loadGivenTask(session.callbacks, task))).toBe(
      failure,
    );

    expect(open.dispose).not.toHaveBeenCalled();
    expect(session.save).not.toHaveBeenCalled();
    expect(session.send).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalledWith(...loadFailure());
  });

  it("should reject with a failing write and neither open nor report", async () => {
    const failure = new Error("disk full");
    const session = createSession();
    session.save.mockRejectedValue(failure);

    expect(await rejectionOf(loadGivenTask(session.callbacks, task))).toBe(
      failure,
    );

    expect(session.openOrReveal).not.toHaveBeenCalled();
    expect(session.send).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalledWith(...loadFailure());
  });
});

describe("EmbeddedPythonCallbacks.loadTask language", () => {
  let location: ReturnType<typeof stubLocation>;

  beforeEach(() => {
    location = stubLocation();
  });

  afterEach(() => {
    location.restore();
  });

  it("should apply the language of the request before the import", async () => {
    const session = createSession();
    logImport(session.events);

    await loadGivenTask(session.callbacks, task, "fr");

    expect(session.events.slice(0, 2)).toEqual(["set:fr_FR", "import"]);
    expect(session.send.mock.calls[0][1].locale).toBe("fr");
  });

  // Quirk: the old page goes on loading and reports while it is being replaced.
  it("should still write, open and report after it started the reload (quirk)", async () => {
    const session = createSession();
    location.logTo(session.events);

    await loadGivenTask(session.callbacks, task, "fr");

    const watched = [
      "navigate",
      `save:${studentPath}`,
      `save:${autograderPath}`,
      `open:${studentPath}`,
      "report",
    ];
    expect(session.events.filter((event) => watched.includes(event))).toEqual(
      watched,
    );
  });

  it("should reject a locale failure before the import and log it", async () => {
    const failure = new Error("no settings");
    const session = createSession();
    session.load.mockRejectedValue(failure);

    expect(await rejectionOf(loadGivenTask(session.callbacks, task))).toBe(
      failure,
    );

    expect(importCrtInternalTask).not.toHaveBeenCalled();
    expect(session.openOrReveal).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalledWith(...loadFailure());
  });
});
