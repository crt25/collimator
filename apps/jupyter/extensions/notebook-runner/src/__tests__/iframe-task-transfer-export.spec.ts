import { GetTaskError } from "../errors/task-errors";
import {
  exportCrtInternalTask,
  exportExternalCustomTask,
} from "../task-converter";
import { blockUserInterface } from "../ui-blocker";
import {
  createTransfer,
  deferred,
  exportTask,
  getTask,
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

const assign = "notebook-runner:run-assign";
const grading = "notebook-runner:run-grading";

const texts = async (
  files: Map<string, Blob>,
): Promise<Array<[string, string]>> =>
  Promise.all(
    Array.from(files).map(
      async ([name, file]): Promise<[string, string]> => [
        name,
        await file.text(),
      ],
    ),
  );

const unblock = jest.fn();
const internalArchive = new Blob(["internal archive"]);
const externalArchive = new Blob(["external archive"]);

beforeEach(() => {
  jest.resetAllMocks();
  jest.spyOn(console, "debug").mockImplementation(() => {});
  jest.spyOn(console, "error").mockImplementation(() => {});
  jest.mocked(blockUserInterface).mockReturnValue(unblock);
  jest.mocked(exportCrtInternalTask).mockResolvedValue(internalArchive);
  jest.mocked(exportExternalCustomTask).mockResolvedValue(externalArchive);
});

afterAll(() => {
  jest.restoreAllMocks();
});

describe("EmbeddedPythonCallbacks.getTask", () => {
  it("should return the exported archive and the graded initial submission", async () => {
    const { callbacks, execute } = createTransfer({ entries: taskEntries() });
    execute.mockImplementation(async (command) =>
      command === grading
        ? {
            tests: [
              { name: "passing", score: 1, max_score: 1 },
              { name: "failing", score: 0, max_score: 1 },
            ],
          }
        : undefined,
    );

    const task = await getTask(callbacks);

    const entry = (name: string): object => ({
      contextName: "/student/task.ipynb",
      identifier: name,
      name,
    });
    expect(task.file).toBe(internalArchive);
    expect(task.initialSolution?.passedTests).toEqual([entry("passing")]);
    expect(task.initialSolution?.failedTests).toEqual([entry("failing")]);
    expect(await task.initialSolution?.file.text()).toBe("student");
  });

  it("should hand each notebook and folder to the export in its own slot", async () => {
    const { callbacks } = createTransfer({ entries: taskEntries() });

    await getTask(callbacks);

    const task = jest.mocked(exportCrtInternalTask).mock.calls[0][0];
    expect(await task.taskTemplateFile.text()).toBe("template");
    expect(await task.studentTaskFile.text()).toBe("student");
    expect(await task.autograderFile.text()).toBe("autograder");
    expect(await texts(task.data)).toEqual([["d.txt", "data"]]);
    expect(await texts(task.gradingData)).toEqual([["gd.txt", "grading data"]]);
    expect(await texts(task.src)).toEqual([["s.py", "source"]]);
    expect(await texts(task.gradingSrc)).toEqual([["gs.py", "grading source"]]);
  });

  it("should finish assign before grading and before reading any file", async () => {
    const { callbacks, execute, get } = createTransfer({
      entries: taskEntries(),
    });
    const pending = deferred<unknown>();
    execute.mockImplementationOnce(() => pending.promise);

    const run = getTask(callbacks);
    await settle();

    expect(execute.mock.calls).toEqual([[assign]]);
    expect(get).not.toHaveBeenCalled();

    pending.resolve(undefined);
    await run;

    expect(execute.mock.calls).toEqual([[assign], [grading]]);
  });

  it("should block the interface from before assign until the export is done", async () => {
    const { callbacks, app, execute } = createTransfer({
      entries: taskEntries(),
    });
    const started = deferred();
    const archive = deferred<Blob>();
    jest.mocked(exportCrtInternalTask).mockImplementation(() => {
      started.resolve();
      return archive.promise;
    });

    const run = getTask(callbacks);
    await started.promise;
    await settle();

    expect(jest.mocked(blockUserInterface).mock.calls).toEqual([[app]]);
    expect(
      jest.mocked(blockUserInterface).mock.invocationCallOrder[0],
    ).toBeLessThan(execute.mock.invocationCallOrder[0]);
    expect(unblock).not.toHaveBeenCalled();

    archive.resolve(internalArchive);
    await run;

    expect(unblock).toHaveBeenCalledTimes(1);
  });

  it("should report a failing assign as a get task error and release the interface", async () => {
    const { callbacks, execute } = createTransfer({ entries: taskEntries() });
    execute.mockRejectedValue(new Error("boom"));

    const error = await rejectionOf(getTask(callbacks));

    expect(error).toBeInstanceOf(GetTaskError);
    expect(error.message).toBe("Failed to get task: boom");
    expect(unblock).toHaveBeenCalledTimes(1);
    expect(execute.mock.calls).toEqual([[assign]]);
    expect(exportCrtInternalTask).not.toHaveBeenCalled();
  });

  it("should wrap a missing autograder the same way and release the interface", async () => {
    const { callbacks } = createTransfer({
      entries: {
        ...taskEntries(),
        "/autograder/autograder.zip": { reject: new Error("missing") },
      },
    });

    const error = await rejectionOf(getTask(callbacks));

    expect(error).toBeInstanceOf(GetTaskError);
    expect(error.message).toBe("Failed to get task: missing");
    expect(unblock).toHaveBeenCalledTimes(1);
    expect(exportCrtInternalTask).not.toHaveBeenCalled();
  });

  it("should put a thrown value that is no error into the message", async () => {
    const { callbacks, execute } = createTransfer({ entries: taskEntries() });
    execute.mockRejectedValue("kernel dead");

    const error = await rejectionOf(getTask(callbacks));

    expect(error.message).toBe("Failed to get task: kernel dead");
  });

  it("should wrap a failing export and release the interface", async () => {
    const { callbacks } = createTransfer({ entries: taskEntries() });
    jest.mocked(exportCrtInternalTask).mockRejectedValue(new Error("zip"));

    const error = await rejectionOf(getTask(callbacks));

    expect(error).toBeInstanceOf(GetTaskError);
    expect(error.message).toBe("Failed to get task: zip");
    expect(unblock).toHaveBeenCalledTimes(1);
  });

  it("should export missing folders as empty", async () => {
    const entries = taskEntries();
    for (const path of ["/data", "/grading_data", "/src", "/grading_src"]) {
      delete entries[path];
    }
    const { callbacks } = createTransfer({ entries });

    await getTask(callbacks);

    const task = jest.mocked(exportCrtInternalTask).mock.calls[0][0];
    expect(task.data.size).toBe(0);
    expect(task.gradingData.size).toBe(0);
    expect(task.src.size).toBe(0);
    expect(task.gradingSrc.size).toBe(0);
  });
});

describe("EmbeddedPythonCallbacks.exportTask", () => {
  it("should return the external archive and the export file name", async () => {
    const { callbacks } = createTransfer({ entries: taskEntries() });

    const result = await exportTask(callbacks);

    expect(result.file).toBe(externalArchive);
    expect(result.filename).toBe("export.zip");
    expect(exportCrtInternalTask).not.toHaveBeenCalled();
  });

  it("should export the template and the four folders only", async () => {
    const { callbacks, get } = createTransfer({ entries: taskEntries() });

    await exportTask(callbacks);

    const task = jest.mocked(exportExternalCustomTask).mock.calls[0][0];
    expect(Object.keys(task).sort()).toEqual([
      "data",
      "gradingData",
      "gradingSrc",
      "src",
      "taskFile",
    ]);
    expect(await task.taskFile.text()).toBe("template");
    expect(await texts(task.data)).toEqual([["d.txt", "data"]]);
    expect(await texts(task.gradingData)).toEqual([["gd.txt", "grading data"]]);
    expect(await texts(task.src)).toEqual([["s.py", "source"]]);
    expect(await texts(task.gradingSrc)).toEqual([["gs.py", "grading source"]]);
    const requested = get.mock.calls.map(([path]) => path);
    expect(requested).not.toContain("/student/task.ipynb");
    expect(requested).not.toContain("/autograder/autograder.zip");
  });

  // Quirk: unsaved edits of an open notebook are not part of the export.
  it("should read the stored template without saving an edited document (quirk)", async () => {
    const open = widget({ dirty: true });
    const { callbacks, execute, save } = createTransfer({
      entries: taskEntries(),
      widgets: [open],
    });

    await exportTask(callbacks);

    expect(execute).not.toHaveBeenCalled();
    expect(open.context?.save).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
    expect(blockUserInterface).not.toHaveBeenCalled();
  });

  it("should reject with the original error for a failing archive", async () => {
    const failure = new Error("zip");
    jest.mocked(exportExternalCustomTask).mockRejectedValue(failure);
    const { callbacks } = createTransfer({ entries: taskEntries() });

    await expect(exportTask(callbacks)).rejects.toBe(failure);
  });
});
