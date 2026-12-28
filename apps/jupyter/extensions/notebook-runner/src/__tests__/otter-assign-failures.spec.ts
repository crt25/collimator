import { showErrorMessage } from "@jupyterlab/apputils";
import { PythonExecutionError } from "../errors/kernel-errors";
import { AssignNotebookFormatException } from "../errors/otter-errors";
import { expectError } from "./helpers/common";
import {
  createFailingKernel,
  executedSteps,
  expectGenericDialog,
  savedPaths,
  setupAssignCommand,
  withData,
} from "./helpers/otter";

jest.mock("@jupyterlab/apputils", () => ({ showErrorMessage: jest.fn() }));
jest.mock("@jupyterlab/notebook", () => ({
  NotebookPanel: class {},
  NotebookActions: {},
}));
jest.mock("../iframe-rpc/src", () => ({
  Language: { en: "en", fr: "fr" },
  AppCrtIframeApi: class {},
}));
jest.mock("../i18n/intl", () => ({ intlFactory: jest.fn() }));
jest.mock("../i18n/messages", () => ({ messages: {} }));
jest.mock("../iframe-rpc/src/methods/load-task", () => ({}));
jest.mock("../iframe-rpc/src/methods/export-task", () => ({}));

beforeEach(() => {
  jest.mocked(showErrorMessage).mockClear();
  jest.spyOn(console, "debug").mockImplementation(() => {});
  jest.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe("registerAssignCommand", () => {
  describe("failures", () => {
    it("should report a rejected notebook format", async () => {
      const kernel = createFailingKernel([
        {
          pattern: /assign\(/,
          ename: "otter.AssignNotebookFormatException",
          evalue: "bad cell",
        },
      ]);
      const { run, save } = setupAssignCommand({ kernel });

      await expectError(run, AssignNotebookFormatException);

      expect(showErrorMessage).toHaveBeenCalledTimes(1);
      expect(showErrorMessage).toHaveBeenCalledWith(
        "Notebook Format Error",
        "There was an error with the format of the notebook used for assignment: bad cell",
      );
      expect(save).not.toHaveBeenCalled();
    });

    it("should report any other Python failure of assign", async () => {
      const kernel = createFailingKernel([
        { pattern: /assign\(/, ename: "ValueError", evalue: "bad value" },
      ]);
      const { run, save } = setupAssignCommand({ kernel });

      const error = await expectError(run, PythonExecutionError);

      expectGenericDialog(error.message);
      expect(executedSteps(kernel)).toEqual(["write /task.ipynb", "assign"]);
      expect(save).not.toHaveBeenCalled();
    });

    it("should fail without saving when there is no zip to move", async () => {
      const kernel = createFailingKernel([
        { pattern: /shutil\.move\(/, ename: "TypeError" },
      ]);
      const { run, save } = setupAssignCommand({ kernel });

      const error = await expectError(run, PythonExecutionError);

      expectGenericDialog(error.message);
      expect(save).not.toHaveBeenCalled();
    });

    it("should report an autograder that cannot be read", async () => {
      const failure = new Error("no comm");
      const { run, save, state } = setupAssignCommand();
      state.readBinaryFromVirtualFilesystem.mockRejectedValue(failure);

      await expect(run()).rejects.toBe(failure);

      expectGenericDialog("no comm");
      expect(savedPaths(save)).toEqual(["/autograder", "/student"]);
    });

    // Quirk, to be decided: the new autograder stays beside the old student notebook.
    it("should keep the saved autograder when the student notebook cannot be read", async () => {
      const failure = new Error("no student");
      const { run, save, state } = setupAssignCommand();
      state.readJsonFromVirtualFilesystem.mockRejectedValue(failure);

      await expect(run()).rejects.toBe(failure);

      expectGenericDialog("no student");
      expect(savedPaths(save)).toEqual([
        "/autograder",
        "/student",
        "/autograder/autograder.zip",
      ]);
    });

    it.each([
      ["/autograder", ["/autograder"]],
      [
        "/autograder/autograder.zip",
        ["/autograder", "/student", "/autograder/autograder.zip"],
      ],
      [
        "/student/task.ipynb",
        [
          "/autograder",
          "/student",
          "/autograder/autograder.zip",
          "/student/task.ipynb",
        ],
      ],
    ])(
      "should stop saving when %s cannot be written",
      async (failingPath, attempted) => {
        const failure = new Error("read only");
        const { run, save } = setupAssignCommand();
        save.mockImplementation(async (path) => {
          if (path === failingPath) {
            throw failure;
          }
          return {};
        });

        await expect(run()).rejects.toBe(failure);

        expectGenericDialog("read only");
        expect(savedPaths(save)).toEqual(attempted);
      },
    );
  });

  describe("folders that cannot be read", () => {
    // Quirk, to be decided: a server error is treated like a folder that does not exist.
    it("should run assign without the data after a server error on /data", async () => {
      const entries = {
        ...withData(),
        "/data": { error: { response: { status: 500 } } },
      };
      const { run, kernel } = setupAssignCommand({ entries });

      await expect(run()).resolves.toBeUndefined();

      expect(executedSteps(kernel)).toEqual([
        "write /task.ipynb",
        "assign",
        "define",
        "move",
      ]);
      expect(console.warn).toHaveBeenCalledWith(
        expect.stringContaining("Continuing without copying /data folder."),
      );
      expect(showErrorMessage).not.toHaveBeenCalled();
    });
  });
});
