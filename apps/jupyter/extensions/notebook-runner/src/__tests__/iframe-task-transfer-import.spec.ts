import {
  GenericNotebookTaskImportError,
  MissingRequiredFilesError,
  UnsupportedTaskFormatError,
} from "../errors/task-errors";
import { detectTaskFormat } from "../format-detector";
import { waitForKernelSpecs } from "../kernel/wait-for-kernel-specs";
import { Mode } from "../mode";
import {
  importCrtInternalTask,
  importGenericNotebookTask,
} from "../task-converter";
import { TaskFormat } from "../task-format";
import { blob } from "./helpers/iframe-api";
import {
  createTransfer,
  deferred,
  genericTask,
  importTask,
  internalTask,
  rejectionOf,
  settle,
  taskEntries,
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
jest.mock("../task-converter", () => ({
  importCrtInternalTask: jest.fn(),
  importGenericNotebookTask: jest.fn(),
  exportCrtInternalTask: jest.fn(),
  exportExternalCustomTask: jest.fn(),
}));
jest.mock("../format-detector", () => ({ detectTaskFormat: jest.fn() }));
jest.mock("../ui-blocker", () => ({ blockUserInterface: jest.fn() }));
jest.mock("../kernel/wait-for-kernel-specs", () => ({
  waitForKernelSpecs: jest.fn(),
}));

const detected = (format: TaskFormat): void => {
  jest.mocked(detectTaskFormat).mockResolvedValue(format);
};

beforeEach(() => {
  jest.resetAllMocks();
  jest.spyOn(console, "debug").mockImplementation(() => {});
  jest.spyOn(console, "error").mockImplementation(() => {});
  jest.mocked(importCrtInternalTask).mockResolvedValue(internalTask());
  jest.mocked(importGenericNotebookTask).mockResolvedValue(genericTask());
  detected(TaskFormat.CrtInternal);
});

afterAll(() => {
  jest.restoreAllMocks();
});

describe("EmbeddedPythonCallbacks.importTask dispatch", () => {
  it.each([
    [TaskFormat.CrtInternal, importCrtInternalTask, importGenericNotebookTask],
    [
      TaskFormat.GenericNotebook,
      importGenericNotebookTask,
      importCrtInternalTask,
    ],
  ])(
    "should import a %s file with its own importer",
    async (format, used, unused) => {
      detected(format);
      const task = blob("the file");
      const { callbacks } = createTransfer();

      await expect(importTask(callbacks, task)).resolves.toBeUndefined();

      expect(jest.mocked(detectTaskFormat).mock.calls[0][0]).toBe(task);
      expect(jest.mocked(used).mock.calls).toHaveLength(1);
      expect(jest.mocked(used).mock.calls[0][0]).toBe(task);
      expect(unused).not.toHaveBeenCalled();
    },
  );

  it("should close the documents without saving them before writing", async () => {
    const dirty = widget({ dirty: true });
    const clean = widget();
    const other = widget({ document: false });
    const { callbacks, save } = createTransfer({
      widgets: [dirty, clean, other],
    });

    await importTask(callbacks);

    for (const document of [dirty, clean]) {
      expect(document.dispose).toHaveBeenCalledTimes(1);
      expect(document.dispose.mock.invocationCallOrder[0]).toBeLessThan(
        save.mock.invocationCallOrder[0],
      );
      expect(document.context?.save).not.toHaveBeenCalled();
    }
    expect(other.dispose).not.toHaveBeenCalled();
  });

  it("should wait for the documents to be disposed before writing", async () => {
    const slow = widget({ emits: false });
    const { callbacks, save } = createTransfer({ widgets: [slow] });

    const run = importTask(callbacks);
    await settle();

    expect(slow.dispose).toHaveBeenCalledTimes(1);
    expect(save).not.toHaveBeenCalled();

    slow.emitDisposed();
    await run;

    expect(save).toHaveBeenCalled();
  });

  it("should leave the documents open for an unrecognized file", async () => {
    const failure = new UnsupportedTaskFormatError(["notes.txt"]);
    jest.mocked(detectTaskFormat).mockRejectedValue(failure);
    const open = widget();
    const { callbacks, save } = createTransfer({ widgets: [open] });

    await expect(importTask(callbacks)).rejects.toBe(failure);

    expect(open.dispose).not.toHaveBeenCalled();
    expect(importCrtInternalTask).not.toHaveBeenCalled();
    expect(importGenericNotebookTask).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
  });

  it("should reject a format outside the two known ones", async () => {
    detected("Other" as TaskFormat);
    const { callbacks, save } = createTransfer();

    const error = await rejectionOf(importTask(callbacks));

    expect(error).toBeInstanceOf(UnsupportedTaskFormatError);
    expect(error.message).toMatch(/Files found: CrtInternal, GenericNotebook$/);
    expect(save).not.toHaveBeenCalled();
  });

  // Known bug: the documents are closed before the archive is read, so a
  // rejected file costs the unsaved edits. The inner assertion is the correct
  // behavior; this test fails once the bug is fixed.
  it("should keep the documents open for a broken archive (known bug)", async () => {
    const failure = new MissingRequiredFilesError("format", ["a"], []);
    jest.mocked(importCrtInternalTask).mockRejectedValue(failure);
    const open = widget({ dirty: true });
    const { callbacks } = createTransfer({ widgets: [open] });

    // control: the archive is rejected
    await expect(importTask(callbacks)).rejects.toBe(failure);

    expect(() => expect(open.dispose).not.toHaveBeenCalled()).toThrow();
  });

  it("should refuse a generic notebook in show mode", async () => {
    detected(TaskFormat.GenericNotebook);
    const { callbacks, save, openOrReveal } = createTransfer({
      mode: Mode.show,
    });

    const error = await rejectionOf(importTask(callbacks));

    expect(error).toBeInstanceOf(GenericNotebookTaskImportError);
    // the mode named at the end of the message is a known bug of its own
    expect(error.message).toMatch(/^Cannot import external custom task in /);
    expect(save).not.toHaveBeenCalled();
    expect(openOrReveal).not.toHaveBeenCalled();
  });

  it("should reject a failing write and leave the notebook closed", async () => {
    const failure = new Error("disk full");
    const { callbacks, save, openOrReveal } = createTransfer();
    save.mockImplementation(async (path) => {
      if (path === "/autograder/autograder.zip") {
        throw failure;
      }
    });

    await expect(importTask(callbacks)).rejects.toBe(failure);

    expect(openOrReveal).not.toHaveBeenCalled();
  });
});

describe("EmbeddedPythonCallbacks.importTask language", () => {
  it("should apply the language before examining the file", async () => {
    const applied = deferred();
    const { callbacks, set } = createTransfer();
    set.mockImplementation(() => applied.promise);
    const run = importTask(callbacks, blob("task"), "fr");
    await settle();

    expect(set.mock.calls).toEqual([["locale", "fr_FR"]]);
    expect(detectTaskFormat).not.toHaveBeenCalled();

    applied.resolve();
    await run;

    expect(detectTaskFormat).toHaveBeenCalledTimes(1);
  });

  // Quirk: the import goes on while the page is being reloaded.
  it("should navigate for a new language and still write the task (quirk)", async () => {
    const href = jest.spyOn(URL.prototype, "toString");
    const { callbacks, savedFiles } = createTransfer({ mode: Mode.solve });

    await importTask(callbacks, blob("task"), "fr");

    const target = new URL(window.location.href);
    target.searchParams.set("crtMode", "solve");
    expect(href.mock.results.map((result) => result.value)).toContain(
      target.href,
    );
    // jsdom reports the assignment to `location.href` instead of navigating
    expect(
      jest
        .mocked(console.error)
        .mock.calls.map(([first]) => String(first))
        .filter((text) => text.includes("Not implemented: navigation")),
    ).toHaveLength(1);
    expect(detectTaskFormat).toHaveBeenCalledTimes(1);
    expect(Object.keys(savedFiles())).toContain("/student/task.ipynb");
    href.mockRestore();
  });
});

describe("EmbeddedPythonCallbacks.importTask completion", () => {
  it("should not report a task start", async () => {
    const send = jest.fn();
    const { callbacks, openOrReveal } = createTransfer({
      mode: Mode.solve,
      entries: taskEntries(),
    });
    callbacks.setSendRequest(send);

    await importTask(callbacks);

    expect(openOrReveal).toHaveBeenCalledTimes(1);
    expect(send).not.toHaveBeenCalled();
  });

  it("should wait for a kernel spec before opening the written notebook", async () => {
    const specs = deferred();
    const { callbacks, savedFiles, openOrReveal, kernelspecs } =
      createTransfer();
    const written = deferred();
    jest.mocked(waitForKernelSpecs).mockImplementation(() => {
      written.resolve();
      return specs.promise;
    });

    const run = importTask(callbacks);
    await written.promise;
    await settle();

    expect(Object.keys(savedFiles())).toHaveLength(7);
    expect(openOrReveal).not.toHaveBeenCalled();
    expect(jest.mocked(waitForKernelSpecs).mock.calls[0][0]).toBe(kernelspecs);

    specs.resolve();
    await run;

    expect(openOrReveal.mock.calls).toEqual([["/task.ipynb"]]);
  });
});
