import {
  createDeferred,
  expectPending,
  Outcome,
  track,
} from "./helpers/kernel-setup";
import { executedCode, flushMacrotask } from "./helpers/kernel";
import {
  app,
  createContentsManager,
  createInstallKernel,
  createPanel,
  createTracker,
  failingKernel,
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

const nbConvertSteps = [
  `
import piplite

await piplite.install("nbconvert", deps=False)
await piplite.install("jupyter_client", deps=False)
      `,
  `
import piplite

await piplite.install([
  "beautifulsoup4",
  "bleach",
  "defusedxml",
  "importlib_metadata",
  "jinja2",
  "jupyter_core",
  "jupyterlab_pygments",
  "MarkupSafe",
  "mistune",
  "nbformat",
  "packaging",
  "pandocfilters",
  "pygments",
  "traitlets",
  "tinycss2"
])
`,
  `
import sys, types

noop = lambda *args, **kwargs: dict(args=args, kwargs=kwargs)
nbclient = types.ModuleType("nbclient")
nbclient.NotebookClient = nbclient.execute = noop
sys.modules["nbclient"] = nbclient
nbclient_exceptions = types.ModuleType("nbclient.exceptions")
nbclient_exceptions.CellExecutionError = noop
sys.modules["nbclient.exceptions"] = nbclient_exceptions
      `,
  `
from importlib.util import find_spec
from pathlib import Path

nbconvert_dir = Path(find_spec("nbconvert").submodule_search_locations[0])
preprocessors = nbconvert_dir / "preprocessors" / "__init__.py"
preprocessors.write_text(
  preprocessors.read_text().replace('\\nfrom .execute', '\\n# from .execute')
)
`,
];

// the packages-ready promise is module state, so every test loads a new module
let packages: typeof import("../packages");
let kernelErrors: typeof import("../errors/kernel-errors");
let consoleError: jest.SpyInstance;

beforeEach(() => {
  jest.resetModules();
  jest.spyOn(console, "debug").mockImplementation(() => {});
  consoleError = jest.spyOn(console, "error").mockImplementation(() => {});
  packages = jest.requireActual<typeof import("../packages")>("../packages");
  kernelErrors = jest.requireActual<typeof import("../errors/kernel-errors")>(
    "../errors/kernel-errors",
  );
});

afterEach(() => {
  jest.restoreAllMocks();
});

const readiness = (): Outcome => track(packages.waitForPackagesReady());

describe("installOtter", () => {
  it("should run one disposable piplite install that allows replacement", async () => {
    const { kernel } = createInstallKernel();

    await packages.installOtter(kernel);

    expect(jest.mocked(kernel.requestExecute).mock.calls).toEqual([
      [{ code: otterCode }, true],
    ]);
  });

  it("should fail when the kernel replies with an error", async () => {
    const { kernel } = failingKernel();

    await expect(packages.installOtter(kernel)).rejects.toThrow(
      kernelErrors.PythonExecutionError,
    );
  });
});

describe("installNbConvert", () => {
  it("should run its four disposable steps in order, one after the other", async () => {
    const { kernel } = createInstallKernel();
    const first = createDeferred();
    jest.mocked(kernel.requestExecute).mockImplementationOnce(
      () =>
        ({
          done: first.promise.then(() => ({ content: { status: "ok" } })),
        }) as never,
    );

    const install = packages.installNbConvert(kernel);
    await flushMacrotask();
    expect(kernel.requestExecute).toHaveBeenCalledTimes(1);

    first.resolve();
    await install;

    expect(jest.mocked(kernel.requestExecute).mock.calls).toEqual(
      nbConvertSteps.map((code) => [{ code }, true]),
    );
  });

  it("should not run the later steps after a failing step", async () => {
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
              content: { status: "error", ename: "ValueError", evalue: "x" },
            }),
          }) as never,
      );

    await expect(packages.installNbConvert(kernel)).rejects.toThrow(
      kernelErrors.PythonExecutionError,
    );
    expect(executedCode(kernel)).toEqual(nbConvertSteps.slice(0, 2));
  });
});

describe("waitForPackagesReady", () => {
  it("should be one pending promise while no kernel is set up", async () => {
    expect(packages.waitForPackagesReady()).toBe(
      packages.waitForPackagesReady(),
    );

    const outcome = readiness();
    await flushMacrotask();

    expectPending(outcome);
  });
});

describe("preInstallPackages", () => {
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

  describe("tracking", () => {
    it("should install Otter for an existing panel, then report it ready", async () => {
      const { kernel } = createInstallKernel();

      const { outcome, onKernelPrepared } = start(
        createTracker(createPanel(kernel).panel),
      );
      await flushMacrotask();

      expect(executedCode(kernel)).toEqual([otterCode]);
      expect(onKernelPrepared).toHaveBeenCalledTimes(1);
      expect(outcome.resolved).toHaveBeenCalledTimes(1);
    });

    it("should track a panel that is added later", async () => {
      const { kernel } = createInstallKernel();
      const tracker = createTracker();

      const { outcome, onKernelPrepared } = start(tracker);
      await flushMacrotask();
      expect(executedCode(kernel)).toEqual([]);
      expectPending(outcome);

      tracker.widgetAdded.emit(createPanel(kernel).panel);
      await flushMacrotask();

      expect(executedCode(kernel)).toEqual([otterCode]);
      expect(onKernelPrepared).toHaveBeenCalledTimes(1);
      expect(outcome.resolved).toHaveBeenCalledTimes(1);
    });

    it("should wait for the notebook context before starting the session", async () => {
      const { kernel } = createInstallKernel();
      const ready = createDeferred();
      const { panel, initialize } = createPanel(
        kernel,
        "/task.ipynb",
        ready.promise,
      );

      start(createTracker(panel));
      await flushMacrotask();
      expect(initialize).not.toHaveBeenCalled();
      expect(kernel.requestExecute).not.toHaveBeenCalled();

      ready.resolve();
      await flushMacrotask();

      expect(initialize).toHaveBeenCalledTimes(1);
      expect(executedCode(kernel)).toEqual([otterCode]);
    });

    it("should fail readiness when the notebook context does not load", async () => {
      const { kernel } = createInstallKernel();
      const ready = createDeferred();
      const error = new Error("no context");
      const { panel, initialize } = createPanel(
        kernel,
        "/task.ipynb",
        ready.promise,
      );

      const { outcome, onKernelPrepared } = start(createTracker(panel));
      ready.reject(error);
      await flushMacrotask();

      expect(outcome.rejected).toHaveBeenCalledWith(error);
      expect(consoleError).toHaveBeenCalledWith(
        "[Jupyter][packages] Failed to load notebook context for",
        "/task.ipynb",
        error,
      );
      expect(initialize).not.toHaveBeenCalled();
      expect(kernel.requestExecute).not.toHaveBeenCalled();
      expect(onKernelPrepared).not.toHaveBeenCalled();
    });

    it("should set up the kernel although the session initialization fails", async () => {
      const { kernel } = createInstallKernel();
      const error = new Error("no init");
      const { panel, initialize } = createPanel(kernel);
      initialize.mockRejectedValue(error);

      const { outcome } = start(createTracker(panel));
      await flushMacrotask();

      expect(consoleError).toHaveBeenCalledWith(
        "[Jupyter][packages] Failed to initialize session for",
        "/task.ipynb",
        error,
      );
      expect(executedCode(kernel)).toEqual([otterCode]);
      expect(outcome.resolved).toHaveBeenCalledTimes(1);
    });

    it("should fail readiness and log when the installation fails", async () => {
      const { kernel } = failingKernel();

      const { outcome, onKernelPrepared } = start(
        createTracker(createPanel(kernel).panel),
      );
      await flushMacrotask();

      const error = expect.any(kernelErrors.PythonExecutionError);
      expect(outcome.rejected).toHaveBeenCalledWith(error);
      expect(consoleError).toHaveBeenCalledWith(
        "[Jupyter][packages] Failed to set up the kernel of",
        "/task.ipynb",
        error,
      );
      expect(onKernelPrepared).not.toHaveBeenCalled();
    });
  });

  describe("several setups", () => {
    it("should stay resolved when a later panel fails", async () => {
      const tracker = createTracker(
        createPanel(createInstallKernel().kernel).panel,
      );
      const { outcome } = start(tracker);
      await flushMacrotask();

      tracker.widgetAdded.emit(
        createPanel(failingKernel().kernel, "/second.ipynb").panel,
      );
      await flushMacrotask();

      expect(consoleError).toHaveBeenCalledWith(
        "[Jupyter][packages] Failed to set up the kernel of",
        "/second.ipynb",
        expect.any(kernelErrors.PythonExecutionError),
      );
      expect(outcome.rejected).not.toHaveBeenCalled();
      await expect(packages.waitForPackagesReady()).resolves.toBeUndefined();
    });

    it("should stay rejected when a later panel succeeds", async () => {
      const tracker = createTracker(createPanel(failingKernel().kernel).panel);
      const { outcome, onKernelPrepared } = start(tracker);
      await flushMacrotask();

      tracker.widgetAdded.emit(createPanel(createInstallKernel().kernel).panel);
      await flushMacrotask();

      expect(onKernelPrepared).toHaveBeenCalledTimes(1);
      expect(outcome.resolved).not.toHaveBeenCalled();
      await expect(packages.waitForPackagesReady()).rejects.toThrow(
        kernelErrors.PythonExecutionError,
      );
    });

    it("should install and copy again on a replaced kernel", async () => {
      const first = createInstallKernel("first");
      const second = createInstallKernel("second");
      const { panel, kernelChanged, sessionContext } = createPanel(
        first.kernel,
        studentPath,
      );
      const { onKernelPrepared, get } = start(createTracker(panel));
      await flushMacrotask();

      Object.assign(sessionContext, { session: { kernel: second.kernel } });
      kernelChanged.emit({
        name: "kernel",
        oldValue: first.kernel,
        newValue: second.kernel,
      });
      await flushMacrotask();

      expect(executedCode(second.kernel)).toEqual(executedCode(first.kernel));
      expect(executedCode(second.kernel)).toHaveLength(2);
      expect(get).toHaveBeenCalledTimes(2);
      expect(onKernelPrepared).toHaveBeenCalledTimes(2);
    });
  });
});
