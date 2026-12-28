import { detectTaskFormat } from "../format-detector";
import { Mode } from "../mode";
import {
  importCrtInternalTask,
  importGenericNotebookTask,
} from "../task-converter";
import { TaskFormat } from "../task-format";
import { folder, textFile } from "./helpers/iframe-api";
import {
  createTransfer,
  genericTask,
  importTask,
  internalTask,
  savedNotebook,
  savedText,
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

/** The files of the internal task that every mode receives. */
const studentFiles = {
  "/student/task.ipynb": savedNotebook("student"),
  "/autograder/autograder.zip": {
    type: "file",
    format: "base64",
    content: "AQID",
  },
  "/data/d.txt": savedText("data"),
  "/src/s.py": savedText("source"),
};

const gradingFiles = {
  "/grading_data/gd.txt": savedText("grading data"),
  "/grading_src/gs.py": savedText("grading source"),
};

const genericFiles = {
  "/task.ipynb": savedNotebook("task"),
  "/data/d.txt": savedText("data"),
  "/src/s.py": savedText("source"),
  ...gradingFiles,
};

beforeEach(() => {
  jest.resetAllMocks();
  jest.spyOn(console, "debug").mockImplementation(() => {});
  jest.spyOn(console, "error").mockImplementation(() => {});
  jest.mocked(importCrtInternalTask).mockResolvedValue(internalTask());
  jest.mocked(importGenericNotebookTask).mockResolvedValue(genericTask());
  jest.mocked(detectTaskFormat).mockResolvedValue(TaskFormat.CrtInternal);
});

afterAll(() => {
  jest.restoreAllMocks();
});

describe("EmbeddedPythonCallbacks.importTask written files", () => {
  it("should write all seven parts in edit mode and open the template", async () => {
    const { callbacks, savedFiles, openOrReveal } = createTransfer({
      mode: Mode.edit,
    });

    await importTask(callbacks);

    expect(savedFiles()).toEqual({
      ...studentFiles,
      ...gradingFiles,
      "/task.ipynb": savedNotebook("template"),
    });
    expect(openOrReveal.mock.calls).toEqual([["/task.ipynb"]]);
  });

  it.each([
    ["solve", Mode.solve],
    ["show", Mode.show],
  ])(
    "should withhold the teacher files in %s mode and open the student notebook",
    async (_name, mode) => {
      const { callbacks, savedFiles, openOrReveal } = createTransfer({ mode });

      await importTask(callbacks);

      expect(savedFiles()).toEqual(studentFiles);
      expect(openOrReveal.mock.calls).toEqual([["/student/task.ipynb"]]);
    },
  );

  it("should write a generic task in edit mode and open the template", async () => {
    jest.mocked(detectTaskFormat).mockResolvedValue(TaskFormat.GenericNotebook);
    const { callbacks, savedFiles, openOrReveal } = createTransfer({
      mode: Mode.edit,
    });

    await importTask(callbacks);

    expect(savedFiles()).toEqual(genericFiles);
    expect(openOrReveal.mock.calls).toEqual([["/task.ipynb"]]);
  });

  // Quirk: solve mode gets the teacher files of a generic task, which the
  // internal format withholds outside edit mode.
  it("should write the teacher files of a generic task in solve mode (quirk)", async () => {
    jest.mocked(detectTaskFormat).mockResolvedValue(TaskFormat.GenericNotebook);
    const { callbacks, savedFiles, openOrReveal } = createTransfer({
      mode: Mode.solve,
    });

    await importTask(callbacks);

    expect(savedFiles()).toEqual(genericFiles);
    expect(openOrReveal.mock.calls).toEqual([["/task.ipynb"]]);
  });

  // Quirk: files of the previous task stay in the folders.
  it("should not remove files that are already in a folder (quirk)", async () => {
    jest
      .mocked(importCrtInternalTask)
      .mockResolvedValue(internalTask({ data: new Map() }));
    const { callbacks, remove, save } = createTransfer({
      entries: {
        "/data": folder(["old.csv", "file"]),
        "/data/old.csv": textFile("old"),
      },
    });

    await expect(importTask(callbacks)).resolves.toBeUndefined();

    expect(remove).not.toHaveBeenCalled();
    expect(
      save.mock.calls.filter(([path]) => path.startsWith("/data")),
    ).toEqual([]);
  });
});
