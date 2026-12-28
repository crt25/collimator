import { showErrorMessage } from "@jupyterlab/apputils";
import { PythonExecutionError } from "../errors/kernel-errors";
import { OtterKernelPreparationError } from "../errors/otter-errors";
import { expectError } from "./helpers/common";
import {
  autograderPath,
  createPanel,
  gradeEntries,
  setupGradeCommand,
  studentPath,
} from "./helpers/grade";
import { directory, fileItem, fileModel } from "./helpers/otter";

jest.mock("@jupyterlab/apputils", () => ({ showErrorMessage: jest.fn() }));
jest.mock("@jupyterlab/notebook", () => ({
  NotebookPanel: class {},
  NotebookActions: {},
}));
jest.mock("../command", () => ({
  ...jest.requireActual("../command"),
  executeRunNotebookCommand: jest.fn(),
}));
jest.mock("../iframe-rpc/src", () => ({
  Language: { en: "en", fr: "fr" },
  AppCrtIframeApi: class {},
}));
jest.mock("../i18n/intl", () => ({ intlFactory: jest.fn() }));
jest.mock("../i18n/messages", () => ({ messages: {} }));
jest.mock("../iframe-rpc/src/methods/load-task", () => ({}));
jest.mock("../iframe-rpc/src/methods/export-task", () => ({}));

const staleResults = { tests: [{ name: "q1", score: 2, output: "old run" }] };

/** The grader fails; `/results.json` still holds what an earlier run wrote. */
const setupFailingGrader = (): ReturnType<typeof setupGradeCommand> => {
  const setup = setupGradeCommand({
    failures: [{ step: "run", ename: "ValueError", evalue: "bad notebook" }],
  });
  setup.state.readJsonFromVirtualFilesystem.mockResolvedValue(staleResults);

  return setup;
};

/** One dialog with the reason; its wording is left to the known bug test. */
const expectDialogWith = (reason: string): void => {
  expect(showErrorMessage).toHaveBeenCalledTimes(1);
  expect(showErrorMessage).toHaveBeenCalledWith(
    expect.any(String),
    expect.stringContaining(reason),
  );
};

let consoleError: jest.SpyInstance;

beforeEach(() => {
  jest.mocked(showErrorMessage).mockClear();
  jest.spyOn(console, "debug").mockImplementation(() => {});
  jest.spyOn(console, "warn").mockImplementation(() => {});
  consoleError = jest.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe("registerGradeCommand failures", () => {
  describe("before grading", () => {
    it("should reject when a notebook cannot be saved", async () => {
      const panel = createPanel();
      const failure = new Error("disk full");
      panel.context.save.mockRejectedValue(failure);
      const { run, state } = setupGradeCommand({ widgets: [panel] });

      await expect(run()).rejects.toBe(failure);

      expectDialogWith("disk full");
      expect(state.getOtterKernel).not.toHaveBeenCalled();
    });

    it("should pass on the error of an unavailable otter kernel", async () => {
      const failure = new OtterKernelPreparationError(3, new Error("no pip"));
      const { run, state, events } = setupGradeCommand();
      state.getOtterKernel.mockRejectedValue(failure);

      await expect(run()).rejects.toBe(failure);

      expectDialogWith(failure.message);
      expect(events).toEqual([]);
    });

    it("should name the assign command in the dialog of a grading error (known bug)", async () => {
      const { run, state } = setupGradeCommand();
      state.getOtterKernel.mockRejectedValue(new Error("no kernel"));

      await expectError(run, Error);

      // control: exactly one dialog, carrying the reason of the failure
      expect(showErrorMessage).toHaveBeenCalledTimes(1);
      const [title, text] = jest.mocked(showErrorMessage).mock.calls[0];
      expect(text).toContain("no kernel");
      // known bug: neither should speak of assign when grading failed
      expect(`${title} ${text}`).toMatch(/assign/i);
    });

    it("should reject when the autograder cannot be read", async () => {
      const entries = gradeEntries();
      entries[autograderPath] = { error: new Error("gone") };
      const { run, runNotebook, kernel } = setupGradeCommand({ entries });

      const failure = (await expectError(run, Error)) as Error;

      expect(failure.message).toBe("Error reading autograder:Error: gone");
      expectDialogWith(failure.message);
      expect(kernel.requestExecute).not.toHaveBeenCalled();
      expect(runNotebook).not.toHaveBeenCalled();
    });

    it("should reject when the autograder cannot be unpacked", async () => {
      const { run, runNotebook, events } = setupGradeCommand({
        failures: [{ step: "unzip", ename: "BadZipFile", evalue: "no zip" }],
      });

      const failure = (await expectError(
        run,
        PythonExecutionError,
      )) as PythonExecutionError;

      expectDialogWith(failure.message);
      expect(runNotebook).not.toHaveBeenCalled();
      expect(events.slice(-1)[0]).toBe("unzip");
    });

    it("should reject when the notebook cannot be executed", async () => {
      const failure = new Error("no kernelspec");
      const { run, runNotebook, events } = setupGradeCommand();
      runNotebook.mockRejectedValue(failure);

      await expect(run()).rejects.toBe(failure);

      expectDialogWith("no kernelspec");
      expect(events).not.toContain(`get ${studentPath}`);
      expect(events).not.toContain("run");
    });

    it("should reject when the executed notebook cannot be read back", async () => {
      const entries = gradeEntries();
      entries[studentPath] = { error: new Error("boom") };
      const { run, events } = setupGradeCommand({ entries });

      const failure = (await expectError(run, Error)) as Error;

      expect(failure.message).toContain(
        `Error reading notebook at ${studentPath} when running otter grade:`,
      );
      expectDialogWith(failure.message);
      expect(events).not.toContain("run");
    });

    it("should name the reason when the executed notebook cannot be read (known bug)", async () => {
      const entries = gradeEntries();
      entries[studentPath] = { error: new Error("boom") };
      const { run } = setupGradeCommand({ entries });

      const failure = (await expectError(run, Error)) as Error;

      // control: the failure is the one of reading the executed notebook
      expect(failure.message).toContain(
        `Error reading notebook at ${studentPath} when running otter grade:`,
      );
      // known bug: the message should contain the reason "boom"
      expect(failure.message).not.toContain("boom");
    });

    it("should reject when a folder cannot be written into the kernel", async () => {
      const entries = gradeEntries();
      entries["/data"] = directory(fileItem("a.csv"));
      entries["/data/a.csv"] = fileModel("YSxi");
      const { run, state, events } = setupGradeCommand({
        entries,
        failures: [{ step: "write /data/a.csv", ename: "OSError" }],
      });

      const failure = (await expectError(
        run,
        PythonExecutionError,
      )) as PythonExecutionError;

      expectDialogWith(failure.message);
      expect(events).not.toContain("run");
      expect(state.readJsonFromVirtualFilesystem).not.toHaveBeenCalled();
    });
  });

  describe("after the grader", () => {
    // Quirk, to be decided: records the behavior that the known bug test below
    // describes, and fails once that is fixed.
    it("should resolve with the older results when the grader fails", async () => {
      const { run } = setupFailingGrader();

      await expect(run()).resolves.toBe(staleResults);

      expect(showErrorMessage).not.toHaveBeenCalled();
      expect(consoleError).toHaveBeenCalledWith(
        "[Jupyter][commands/grade] Error running notebook:",
        expect.any(PythonExecutionError),
      );
    });

    it("should not resolve with older results when the grader fails (known bug)", async () => {
      const { run, events } = setupFailingGrader();

      const outcome = await run().then(
        (results) => ({ results }),
        (error: unknown) => ({ error }),
      );

      // control: the grader ran and its failure was reported
      expect(events.slice(-1)[0]).toBe("run");
      expect(consoleError).toHaveBeenCalledTimes(1);
      // known bug: the old results should not be handed out as current ones
      expect(outcome).toEqual({ results: staleResults });
    });

    // Quirk, to be decided: the caller gets the read error, not the error of
    // the grader.
    it("should reject with the read error when a failed grader left no results", async () => {
      const readFailure = new Error("No such file: /results.json");
      const { run, state } = setupFailingGrader();
      state.readJsonFromVirtualFilesystem.mockRejectedValue(readFailure);

      await expect(run()).rejects.toBe(readFailure);

      expectDialogWith(readFailure.message);
    });

    it("should reject when the results cannot be read", async () => {
      const readFailure = new Error("Timeout waiting for reading");
      const { run, state } = setupGradeCommand();
      state.readJsonFromVirtualFilesystem.mockRejectedValue(readFailure);

      await expect(run()).rejects.toBe(readFailure);

      expectDialogWith(readFailure.message);
    });
  });
});
