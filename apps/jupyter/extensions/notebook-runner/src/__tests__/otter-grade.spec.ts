import { showErrorMessage } from "@jupyterlab/apputils";
import { executedCode, flushMacrotask } from "./helpers/kernel";
import {
  autograderPath,
  createPanel,
  executedNotebook,
  gradeEntries,
  gradingResults,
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

const deferred = (): { promise: Promise<void>; resolve: () => void } => {
  let resolve: () => void = () => {};
  const promise = new Promise<void>((done) => {
    resolve = done;
  });

  return { promise, resolve };
};

beforeEach(() => {
  jest.mocked(showErrorMessage).mockClear();
  jest.spyOn(console, "debug").mockImplementation(() => {});
  jest.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe("registerGradeCommand", () => {
  describe("registration", () => {
    it("should register a hidden Run Grading command and run nothing", () => {
      const { id, options, addCommand, events, state } = setupGradeCommand();

      expect(addCommand).toHaveBeenCalledTimes(1);
      expect(id).toBe("notebook-runner:run-grading");
      expect(options.label).toBe("Run Grading");
      expect(options.isVisible()).toBe(false);
      expect(state.getOtterKernel).not.toHaveBeenCalled();
      expect(events).toEqual([]);
    });
  });

  describe("when a notebook is opened", () => {
    it("should save, shut down and close every other notebook in turn", async () => {
      const events: string[] = [];
      const opened = createPanel("opened", events);
      const first = createPanel("first", events);
      const second = createPanel("second", events);
      const other = { context: { save: jest.fn() }, close: jest.fn() };
      const { openNotebook, shellWidgets } = setupGradeCommand({
        widgets: [first, opened, other, second],
      });
      const save = deferred();
      const shutdown = deferred();
      first.context.save.mockImplementation(() => {
        events.push("save first");
        return save.promise;
      });
      first.sessionContext.shutdown.mockImplementation(() => {
        events.push("shutdown first");
        return shutdown.promise;
      });

      const closing = openNotebook(opened);
      await flushMacrotask();

      expect(events).toEqual(["save first"]);

      save.resolve();
      await flushMacrotask();

      expect(events).toEqual(["save first", "shutdown first"]);

      shutdown.resolve();
      await closing;

      expect(shellWidgets).toHaveBeenCalledWith("main");
      expect(events).toEqual([
        "save first",
        "shutdown first",
        "close first",
        "save second",
        "shutdown second",
        "close second",
      ]);
      expect(other.context.save).not.toHaveBeenCalled();
      expect(other.close).not.toHaveBeenCalled();
    });

    it("should use the parallel permission only once", async () => {
      const events: string[] = [];
      const opened = createPanel("opened", events);
      const first = createPanel("first", events);
      const { openNotebook } = setupGradeCommand({
        widgets: [first, opened],
        allowNextNotebookInParallel: true,
      });

      await openNotebook(opened);
      expect(events).toEqual([]);

      await openNotebook(opened);
      expect(events).toEqual(["save first", "shutdown first", "close first"]);
    });

    it("should stop closing when another notebook cannot be saved", async () => {
      const events: string[] = [];
      const opened = createPanel("opened", events);
      const first = createPanel("first", events);
      const second = createPanel("second", events);
      const failure = new Error("disk full");
      first.context.save.mockRejectedValue(failure);
      const { openNotebook } = setupGradeCommand({
        widgets: [first, second, opened],
      });

      await expect(openNotebook(opened)).rejects.toBe(failure);

      expect(events).toEqual([]);
      expect(first.sessionContext.shutdown).not.toHaveBeenCalled();
      expect(first.close).not.toHaveBeenCalled();
      expect(second.context.save).not.toHaveBeenCalled();
    });
  });

  describe("grading", () => {
    it("should save all open notebooks before asking for the kernel", async () => {
      const first = createPanel("first");
      const second = createPanel("second");
      const other = { context: { save: jest.fn() } };
      const firstSave = deferred();
      const secondSave = deferred();
      first.context.save.mockReturnValue(firstSave.promise);
      second.context.save.mockReturnValue(secondSave.promise);
      const { run, state, shellWidgets } = setupGradeCommand({
        widgets: [first, other, second],
      });

      const grading = run();
      await flushMacrotask();

      expect(shellWidgets).toHaveBeenCalledWith("main");
      expect(first.context.save).toHaveBeenCalledTimes(1);
      expect(second.context.save).toHaveBeenCalledTimes(1);
      expect(state.getOtterKernel).not.toHaveBeenCalled();

      secondSave.resolve();
      await flushMacrotask();
      expect(state.getOtterKernel).not.toHaveBeenCalled();

      firstSave.resolve();
      await grading;

      expect(state.getOtterKernel).toHaveBeenCalledTimes(1);
      expect(other.context.save).not.toHaveBeenCalled();
    });

    it("should resolve with the results the kernel wrote", async () => {
      const { run, state, kernel } = setupGradeCommand();

      await expect(run()).resolves.toBe(gradingResults);

      expect(state.readJsonFromVirtualFilesystem).toHaveBeenCalledWith(
        kernel,
        "/results.json",
      );
      expect(showErrorMessage).not.toHaveBeenCalled();
    });

    it("should write the autograder into the kernel", async () => {
      const { run, get, kernel, events } = setupGradeCommand();

      await run();

      expect(get).toHaveBeenCalledWith(autograderPath, { content: true });
      expect(events.slice(0, 2)).toEqual([
        `get ${autograderPath}`,
        `write ${autograderPath}`,
      ]);
      expect(executedCode(kernel)[0]).toContain('base64_content = "QUJD"');
    });

    it("should unpack the tests next to the student task", async () => {
      const { run, kernel, events } = setupGradeCommand();

      await run();

      expect(events.indexOf("unzip")).toBe(
        events.indexOf(`write ${autograderPath}`) + 1,
      );
      const unzip = executedCode(kernel)[1];
      expect(unzip).toContain(`autograder_path = "${autograderPath}"`);
      expect(unzip).toContain('student_path = "/student"');
      expect(unzip).toContain("zipfile.ZipFile(autograder_path, 'r')");
      expect(unzip).toContain("zip_ref.extractall(student_path)");
    });

    it("should execute the student notebook after unpacking", async () => {
      const setup = setupGradeCommand();

      await setup.run();

      expect(setup.runNotebook).toHaveBeenCalledTimes(1);
      expect(setup.runNotebook).toHaveBeenCalledWith(
        setup.app,
        setup.state,
        setup.currentWidget,
        setup.contentsManager,
        setup.documentManager,
        studentPath,
        "/results.pkl",
      );
      expect(setup.events.indexOf("execute notebook")).toBe(
        setup.events.indexOf("unzip") + 1,
      );
    });

    it("should grade the notebook as it is after the execution", async () => {
      const { run, get, kernel, events } = setupGradeCommand();

      await run();

      expect(get).toHaveBeenCalledWith(studentPath, { content: true });
      const executed = events.indexOf("execute notebook");
      expect(events.slice(executed + 1, executed + 3)).toEqual([
        `get ${studentPath}`,
        `write ${studentPath}`,
      ]);

      const write = executedCode(kernel).find((code) =>
        code.includes(`open("${studentPath}", "wb")`),
      );
      const encoded = write!.match(/b64decode\("([^"]*)"\)/)![1];
      expect(JSON.parse(Buffer.from(encoded, "base64").toString())).toEqual(
        executedNotebook,
      );
    });

    // Quirk, to be decided: the folders reach the kernel only after the student
    // notebook has been executed.
    it("should copy the data and source folders after the execution and before the grader", async () => {
      const folders = ["/data", "/src", "/grading_data", "/grading_src"];
      const entries = gradeEntries();
      for (const folder of folders) {
        entries[folder] = directory(fileItem("f"));
        entries[`${folder}/f`] = fileModel("Zg==");
      }
      const { run, events } = setupGradeCommand({ entries });

      await run();

      const copied = folders.flatMap((folder) => [
        `mkdir ${folder}`,
        `write ${folder}/f`,
      ]);
      const kernelSteps = events.filter((event) => !event.startsWith("get "));
      expect(kernelSteps).toEqual([
        `write ${autograderPath}`,
        "unzip",
        "execute notebook",
        `write ${studentPath}`,
        ...copied,
        "run",
      ]);
    });

    it("should grade without data and source folders", async () => {
      const { run, events } = setupGradeCommand();

      await expect(run()).resolves.toBe(gradingResults);

      expect(events).toContain("get /grading_src");
      expect(events.filter((event) => event.startsWith("mkdir"))).toEqual([]);
      expect(events).toContain("run");
    });

    it("should run the grader on the student task with the precomputed results", async () => {
      const { run, kernel } = setupGradeCommand();

      await run();

      const code = executedCode(kernel).slice(-1)[0];
      expect(code.trim()).toBe(
        [
          "run(",
          `  "${studentPath}",`,
          `  autograder="${autograderPath}",`,
          "  no_logo=True,",
          "  debug=True,",
          "  log_server=False,",
          '  precomputed_results="/results.pkl",',
          '  output_dir="/"',
          ")",
        ].join("\n"),
      );
    });

    it("should read the results only after the grader has finished", async () => {
      const { run, state, kernel } = setupGradeCommand();
      const grader = deferred();
      const reply = jest.mocked(kernel.requestExecute).getMockImplementation()!;
      jest.mocked(kernel.requestExecute).mockImplementation((content) => {
        const future = reply(content);
        if (!/^run\($/m.test(content.code)) {
          return future;
        }

        return {
          done: grader.promise.then(() => future.done),
        } as unknown as typeof future;
      });

      const grading = run();
      await flushMacrotask();

      expect(executedCode(kernel).slice(-1)[0]).toContain("run(");
      expect(state.readJsonFromVirtualFilesystem).not.toHaveBeenCalled();

      grader.resolve();
      await grading;

      expect(state.readJsonFromVirtualFilesystem).toHaveBeenCalledTimes(1);
    });
  });
});
