import { Outcome, track } from "./helpers/kernel-setup";
import { executedCode, flushMacrotask } from "./helpers/kernel";
import {
  app,
  createContentsManager,
  createInstallKernel,
  createPanel,
  createTracker,
  studentPath,
} from "./helpers/packages";

jest.mock("../command", () => ({}));
jest.mock("../iframe-rpc/src", () => ({
  AppCrtIframeApi: class {},
  Language: { en: "en", fr: "fr" },
}));
jest.mock("../iframe-rpc/src/methods/export-task", () => ({}));
jest.mock("../iframe-rpc/src/methods/load-task", () => ({}));
jest.mock("../iframe-rpc/src/methods/import-task", () => ({}));
jest.mock("../ui-blocker", () => ({}));
jest.mock("../task-converter", () => ({}));
jest.mock("../format-detector", () => ({}));

const otterCode = `
import piplite
await piplite.install("otter-grader", reinstall=True)
      `;

// the packages-ready promise is module state, so every test loads a new module
let packages: typeof import("../packages");
let kernelErrors: typeof import("../errors/kernel-errors");

beforeEach(() => {
  jest.resetModules();
  jest.spyOn(console, "debug").mockImplementation(() => {});
  jest.spyOn(console, "error").mockImplementation(() => {});
  packages = jest.requireActual<typeof import("../packages")>("../packages");
  kernelErrors = jest.requireActual<typeof import("../errors/kernel-errors")>(
    "../errors/kernel-errors",
  );
});

afterEach(() => {
  jest.restoreAllMocks();
});

const readiness = (): Outcome => track(packages.waitForPackagesReady());

describe("preInstallPackages with the student notebook", () => {
  const start = (
    tracker: ReturnType<typeof createTracker>,
    onKernelPrepared = jest.fn(),
    contents = createContentsManager(),
  ): {
    outcome: Outcome;
    onKernelPrepared: jest.Mock;
    get: jest.Mock;
  } => {
    const outcome = readiness();
    packages.preInstallPackages(
      app,
      contents.contentsManager,
      tracker.tracker,
      onKernelPrepared,
    );

    return { outcome, onKernelPrepared, get: contents.get };
  };

  const writeCode = expect.stringContaining(
    `json_content = base64.b64decode("${btoa('{"cells":[]}')}")`,
  );

  it.each([studentPath, "student/task.ipynb"])(
    "should copy %s to the virtual filesystem after the install",
    async (path) => {
      const { kernel } = createInstallKernel();
      const executedWhenPrepared: number[] = [];
      const onKernelPrepared = jest.fn(() => {
        executedWhenPrepared.push(executedCode(kernel).length);
      });

      const { outcome, get } = start(
        createTracker(createPanel(kernel, path).panel),
        onKernelPrepared,
      );
      await flushMacrotask();

      expect(get.mock.calls).toEqual([[path, { content: true }]]);
      expect(executedCode(kernel)).toEqual([otterCode, writeCode]);
      const write = executedCode(kernel)[1];
      expect(write).toContain('with open("/student/task.ipynb", "wb") as f:');
      expect(write).toContain('os.chdir("/student")');
      expect(executedWhenPrepared).toEqual([2]);
      expect(outcome.resolved).toHaveBeenCalledTimes(1);
    },
  );

  it.each(["/task.ipynb", "/student/other.ipynb"])(
    "should not copy the notebook %s",
    async (path) => {
      const { kernel } = createInstallKernel();

      const { outcome, get } = start(
        createTracker(createPanel(kernel, path).panel),
      );
      await flushMacrotask();

      expect(outcome.resolved).toHaveBeenCalledTimes(1);
      expect(get).not.toHaveBeenCalled();
      expect(executedCode(kernel)).toEqual([otterCode]);
    },
  );

  it("should fail readiness when the notebook cannot be read", async () => {
    const { kernel } = createInstallKernel();
    const contents = createContentsManager();
    contents.get.mockRejectedValue({ status: 404 });

    const { outcome, onKernelPrepared } = start(
      createTracker(createPanel(kernel, studentPath).panel),
      jest.fn(),
      contents,
    );
    await flushMacrotask();

    expect(outcome.rejected).toHaveBeenCalledWith(
      expect.objectContaining({
        message:
          'Error reading notebook at /student/task.ipynb after auto-installing packages: {"status":404}',
      }),
    );
    expect(executedCode(kernel)).toEqual([otterCode]);
    expect(onKernelPrepared).not.toHaveBeenCalled();
  });

  it("should fail readiness when the notebook cannot be written", async () => {
    const { kernel } = createInstallKernel();
    jest
      .mocked(kernel.requestExecute)
      .mockImplementationOnce(
        () =>
          ({ done: Promise.resolve({ content: { status: "ok" } }) }) as never,
      )
      .mockImplementationOnce(
        () =>
          ({
            done: Promise.resolve({
              content: { status: "error", ename: "OSError", evalue: "full" },
            }),
          }) as never,
      );

    const { outcome, onKernelPrepared } = start(
      createTracker(createPanel(kernel, studentPath).panel),
    );
    await flushMacrotask();

    expect(kernel.requestExecute).toHaveBeenCalledTimes(2);
    expect(outcome.rejected).toHaveBeenCalledWith(
      expect.any(kernelErrors.PythonExecutionError),
    );
    expect(onKernelPrepared).not.toHaveBeenCalled();
  });

  it("should not report ready before the student notebook is copied (known bug)", async () => {
    const student = createPanel(
      createInstallKernel("student").kernel,
      studentPath,
      new Promise<void>(() => {}),
    ).panel;
    const other = createInstallKernel("other");
    const tracker = createTracker(student);
    const { outcome, get } = start(tracker);
    await flushMacrotask();
    // control: the student notebook alone leaves the packages pending
    expect(outcome.resolved).not.toHaveBeenCalled();

    tracker.widgetAdded.emit(createPanel(other.kernel).panel);
    await flushMacrotask();

    expect(executedCode(other.kernel)).toHaveLength(1);
    expect(get).not.toHaveBeenCalled();
    // inverted until the bug is fixed
    expect(() => expect(outcome.resolved).not.toHaveBeenCalled()).toThrow();
  });

  it("should report a read error that is an Error as an empty object", async () => {
    const contents = createContentsManager();
    contents.get.mockRejectedValue(new Error("disk gone"));

    const { outcome } = start(
      createTracker(
        createPanel(createInstallKernel().kernel, studentPath).panel,
      ),
      jest.fn(),
      contents,
    );
    await flushMacrotask();

    // the reason "disk gone" is lost
    expect(outcome.rejected).toHaveBeenCalledWith(
      expect.objectContaining({
        message:
          "Error reading notebook at /student/task.ipynb after auto-installing packages: {}",
      }),
    );
  });
});
