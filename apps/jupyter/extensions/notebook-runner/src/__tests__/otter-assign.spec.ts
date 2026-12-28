import { showErrorMessage } from "@jupyterlab/apputils";
import { NotebookPanel } from "@jupyterlab/notebook";
import {
  CannotReadNotebookException,
  OtterKernelPreparationError,
} from "../errors/otter-errors";
import { expectError } from "./helpers/common";
import { executedCode, flushMacrotask } from "./helpers/kernel";
import {
  executedSteps,
  expectGenericDialog,
  savedPaths,
  setupAssignCommand,
  studentNotebook,
  template,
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

const createPanel = (
  save: () => Promise<void>,
): { context: { save: jest.Mock } } =>
  Object.assign(Object.create(NotebookPanel.prototype), {
    context: { save: jest.fn(save) },
  });

beforeEach(() => {
  jest.mocked(showErrorMessage).mockClear();
  jest.spyOn(console, "debug").mockImplementation(() => {});
  jest.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe("registerAssignCommand", () => {
  describe("registration", () => {
    it("should register the run-assign command with its label", () => {
      const { id, options, addCommand } = setupAssignCommand();

      expect(addCommand).toHaveBeenCalledTimes(1);
      expect(id).toBe("notebook-runner:run-assign");
      expect(options.label).toBe("Run Assign");
    });

    it("should hide the command in a production build", () => {
      const { options } = setupAssignCommand();

      expect(options.isVisible()).toBe(false);
    });
  });

  describe("before the kernel is used", () => {
    it("should save all open notebooks and no other widget", async () => {
      const first = createPanel(async () => {});
      const second = createPanel(async () => {});
      const other = { context: { save: jest.fn() } };
      const { run, shellWidgets } = setupAssignCommand({
        widgets: [first, other, second],
      });

      await run();

      expect(shellWidgets).toHaveBeenCalledWith("main");
      expect(first.context.save).toHaveBeenCalledTimes(1);
      expect(second.context.save).toHaveBeenCalledTimes(1);
      expect(other.context.save).not.toHaveBeenCalled();
    });

    it("should wait for every save before asking for the kernel", async () => {
      let finishSave: () => void = () => {};
      const pending = createPanel(
        () => new Promise<void>((resolve) => (finishSave = resolve)),
      );
      const done = createPanel(async () => {});
      const { run, state } = setupAssignCommand({ widgets: [pending, done] });

      const result = run();
      await flushMacrotask();

      expect(state.getOtterKernel).not.toHaveBeenCalled();

      finishSave();
      await result;

      expect(state.getOtterKernel).toHaveBeenCalledTimes(1);
    });

    it("should stop when a notebook cannot be saved", async () => {
      const failure = new Error("disk full");
      const panel = createPanel(async () => {
        throw failure;
      });
      const { run, kernel, save } = setupAssignCommand({ widgets: [panel] });

      await expect(run()).rejects.toBe(failure);

      expectGenericDialog("disk full");
      expect(executedCode(kernel)).toEqual([]);
      expect(save).not.toHaveBeenCalled();
    });

    it("should report a kernel that cannot be prepared", async () => {
      const failure = new OtterKernelPreparationError(
        3,
        new Error("pip failed"),
      );
      const { run, state, get } = setupAssignCommand();
      state.getOtterKernel.mockRejectedValue(failure);

      await expect(run()).rejects.toBe(failure);

      expectGenericDialog(failure.message);
      expect(get).not.toHaveBeenCalled();
    });
  });

  describe("template", () => {
    it("should fail when the template cannot be read", async () => {
      const { run, kernel, save } = setupAssignCommand({ entries: {} });

      await expectError(run, CannotReadNotebookException);

      expect(showErrorMessage).toHaveBeenCalledTimes(1);
      expect(showErrorMessage).toHaveBeenCalledWith(
        "Cannot Read Notebook",
        expect.stringContaining("/task.ipynb"),
      );
      expect(executedCode(kernel)).toEqual([]);
      expect(save).not.toHaveBeenCalled();
    });

    it("should write the template with its content into the kernel", async () => {
      const { run, kernel, get } = setupAssignCommand();

      await run();

      expect(get).toHaveBeenNthCalledWith(1, "/task.ipynb", { content: true });
      const code = executedCode(kernel)[0];
      expect(code).toContain('open("/task.ipynb", "wb")');
      const encoded = code.match(/b64decode\("([^"]*)"\)/)?.[1] ?? "";
      expect(Buffer.from(encoded, "base64").toString("utf8")).toBe(
        JSON.stringify(template),
      );
    });
  });

  describe("otter run", () => {
    it("should run assign on the template with its arguments", async () => {
      const { run, kernel } = setupAssignCommand();

      await run();

      const code = executedCode(kernel).find((c) => c.includes("assign("));
      expect(code?.trim()).toBe(
        [
          "assign(",
          '  master = "/task.ipynb",',
          '  result = "/",',
          "  no_pdfs = True,",
          "  debug = True,",
          "  no_run_tests = True,",
          ")",
        ].join("\n"),
      );
    });

    it("should run the kernel steps in order", async () => {
      const { run, kernel } = setupAssignCommand({ entries: withData() });

      await run();

      expect(executedSteps(kernel)).toEqual([
        "write /task.ipynb",
        "mkdir /data",
        "write /data/a.csv",
        "assign",
        "define",
        "move",
      ]);
    });

    it("should rename the zip in /autograder to autograder.zip", async () => {
      const { run, kernel } = setupAssignCommand();

      await run();

      const code = executedCode(kernel);
      expect(
        code.some((c) =>
          c.includes("def first_file_with_extension(directory, extension):"),
        ),
      ).toBe(true);
      expect(code[code.length - 1]).toMatch(
        /shutil\.move\(\s*first_file_with_extension\("\/autograder", "\.zip"\),\s*"\/autograder\/autograder\.zip"\s*\)/,
      );
    });
  });

  describe("results", () => {
    it("should create the output folders before saving the files", async () => {
      const { run, save } = setupAssignCommand();

      await run();

      expect(save.mock.calls.slice(0, 2)).toEqual([
        ["/autograder", { type: "directory", name: "autograder" }],
        ["/student", { type: "directory", name: "student" }],
      ]);
      expect(savedPaths(save).slice(2)).toEqual([
        "/autograder/autograder.zip",
        "/student/task.ipynb",
      ]);
    });

    it("should save the autograder of the kernel as a base64 file", async () => {
      const { run, save, state, kernel } = setupAssignCommand();

      await run();

      expect(state.readBinaryFromVirtualFilesystem).toHaveBeenCalledWith(
        kernel,
        "/autograder/autograder.zip",
      );
      expect(save).toHaveBeenCalledWith("/autograder/autograder.zip", {
        type: "file",
        format: "base64",
        content: "emlw",
      });
    });

    it("should save the student notebook of the kernel as a JSON file", async () => {
      const { run, save, state, kernel } = setupAssignCommand();

      await expect(run()).resolves.toBeUndefined();

      expect(state.readJsonFromVirtualFilesystem).toHaveBeenCalledWith(
        kernel,
        "/student/task.ipynb",
      );
      expect(save).toHaveBeenCalledWith("/student/task.ipynb", {
        type: "file",
        format: "json",
        content: studentNotebook,
      });
      expect(showErrorMessage).not.toHaveBeenCalled();
    });

    it("should not finish before the student notebook is saved", async () => {
      let finishSave: () => void = () => {};
      const { run, save } = setupAssignCommand();
      save.mockImplementation((path) =>
        path === "/student/task.ipynb"
          ? new Promise((resolve): void => {
              finishSave = (): void => resolve({});
            })
          : Promise.resolve({}),
      );
      const finished = jest.fn();

      const result = run().then(finished);
      await flushMacrotask();

      expect(savedPaths(save)).toContain("/student/task.ipynb");
      expect(finished).not.toHaveBeenCalled();

      finishSave();
      await result;

      expect(finished).toHaveBeenCalledTimes(1);
    });
  });
});
