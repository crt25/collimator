import { Mode } from "../mode";
import {
  createSession,
  jsonOf,
  loadDefaultTask,
  setLocale,
  studentPath,
} from "./helpers/iframe-session";
import { deferred, settle } from "./helpers/iframe-task-transfer";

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
  jest.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe("EmbeddedPythonCallbacks.setLocale", () => {
  it("should open the student notebook again and report a start in the new language", async () => {
    const { callbacks, events, send } = createSession({ locale: "fr_FR" });

    await expect(setLocale(callbacks, "fr")).resolves.toBeUndefined();

    expect(events).toEqual([
      `open:${studentPath}`,
      `get:${studentPath}`,
      "report",
    ]);
    expect(send.mock.calls[0][0]).toBe("postTaskStarted");
    expect(send.mock.calls[0][1].locale).toBe("fr");
  });

  it.each([
    ["edit", "/task.ipynb", Mode.edit],
    ["solve", studentPath, Mode.solve],
    ["show", studentPath, Mode.show],
  ])("should open the notebook of %s mode: %s", async (_, path, mode) => {
    const { callbacks, openOrReveal } = createSession({ mode });

    await setLocale(callbacks, "en");

    expect(openOrReveal.mock.calls).toEqual([[path]]);
  });

  it("should open the notebook only once a kernel spec exists", async () => {
    const { callbacks, openOrReveal, emitSpecs } = createSession({
      specs: null,
    });

    const run = setLocale(callbacks, "en");
    await settle();

    expect(openOrReveal).not.toHaveBeenCalled();

    emitSpecs();
    await run;

    expect(openOrReveal.mock.calls).toEqual([[studentPath]]);
  });
});

describe("EmbeddedPythonCallbacks task start report", () => {
  it("should carry the stored student notebook without grading it", async () => {
    const { callbacks, send, execute } = createSession();

    await loadDefaultTask(callbacks);

    expect(send.mock.calls).toHaveLength(1);
    const [method, report] = send.mock.calls[0];
    expect(method).toBe("postTaskStarted");
    expect(report.locale).toBe("en");
    expect(report.solution.type).toBe("application/json");
    expect(await jsonOf(report.solution)).toEqual({ cells: ["stored"] });
    expect(execute).not.toHaveBeenCalled();
  });

  it.each([
    ["edit", Mode.edit],
    ["show", Mode.show],
  ])("should not be sent in %s mode", async (_, mode) => {
    const { callbacks, openOrReveal, send, get } = createSession({ mode });

    await loadDefaultTask(callbacks);

    expect(openOrReveal).toHaveBeenCalledTimes(1);
    expect(send).not.toHaveBeenCalled();
    expect(get).not.toHaveBeenCalled();
  });

  it("should be skipped silently without a request sender", async () => {
    const { callbacks, openOrReveal, get } = createSession({ sender: false });

    await expect(loadDefaultTask(callbacks)).resolves.toBeUndefined();

    expect(openOrReveal).toHaveBeenCalledTimes(1);
    expect(get).not.toHaveBeenCalled();
    expect(console.warn).not.toHaveBeenCalled();
  });

  it("should not fail the request when the platform rejects it", async () => {
    const failure = new Error("rejected");
    const { callbacks, send } = createSession();
    send.mockRejectedValue(failure);

    await expect(loadDefaultTask(callbacks)).resolves.toBeUndefined();

    expect(console.warn).toHaveBeenCalledWith(
      expect.stringContaining("Failed to report the task start"),
      failure,
    );
  });

  it("should not fail the request when the notebook cannot be read", async () => {
    const failure = new Error("unreadable");
    const { callbacks, send, get } = createSession();
    get.mockRejectedValue(failure);

    await expect(loadDefaultTask(callbacks)).resolves.toBeUndefined();

    expect(send).not.toHaveBeenCalled();
    expect(console.warn).toHaveBeenCalledWith(
      expect.stringContaining("Failed to report the task start"),
      failure,
    );
  });

  it("should hold the request until the platform has answered", async () => {
    const answer = deferred();
    const { callbacks, send } = createSession();
    send.mockImplementation(() => answer.promise);
    const settled = jest.fn();

    const run = loadDefaultTask(callbacks).then(settled);
    await settle();

    expect(send).toHaveBeenCalledTimes(1);
    expect(settled).not.toHaveBeenCalled();

    answer.resolve();
    await run;

    expect(settled).toHaveBeenCalledTimes(1);
  });
});
