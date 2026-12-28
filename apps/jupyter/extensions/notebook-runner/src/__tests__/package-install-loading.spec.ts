import { createDeferred, expectPending, track } from "./helpers/kernel-setup";
import { flushMacrotask } from "./helpers/kernel";
import {
  app,
  createContentsManager,
  createInstallKernel,
  createLoadingStateManager,
  createPanel,
  createTracker,
  failingKernel,
} from "./helpers/packages";
import type { LoadingState } from "./helpers/packages";
import type { KernelMessage } from "@jupyterlab/services";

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

// the packages-ready promise is module state, so every test loads a new module
let packages: typeof import("../packages");
let consoleDebug: jest.SpyInstance;
let consoleError: jest.SpyInstance;

beforeEach(() => {
  jest.resetModules();
  consoleDebug = jest.spyOn(console, "debug").mockImplementation(() => {});
  consoleError = jest.spyOn(console, "error").mockImplementation(() => {});
  packages = jest.requireActual<typeof import("../packages")>("../packages");
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe("installPackagesWithLoadingState", () => {
  const install = async (
    tracker: ReturnType<typeof createTracker>,
    loading = createLoadingStateManager(),
  ): Promise<LoadingState> => {
    await packages.installPackagesWithLoadingState(
      app,
      createContentsManager().contentsManager,
      tracker.tracker,
      loading.manager,
    );
    await flushMacrotask();

    return loading;
  };

  it("should start loading before tracking and not wait for the packages", async () => {
    const { kernel } = createInstallKernel();
    jest
      .mocked(kernel.requestExecute)
      .mockImplementation(() => ({ done: createDeferred().promise }) as never);
    const tracker = createTracker(createPanel(kernel).panel);
    const loading = createLoadingStateManager();
    const started = createDeferred();
    loading.startLoading.mockReturnValue(started.promise);

    const call = track(
      packages.installPackagesWithLoadingState(
        app,
        createContentsManager().contentsManager,
        tracker.tracker,
        loading.manager,
      ),
    );
    await flushMacrotask();
    expect(tracker.forEach).not.toHaveBeenCalled();
    expectPending(call);

    started.resolve();
    await flushMacrotask();

    expect(kernel.requestExecute).toHaveBeenCalledTimes(1);
    expect(call.resolved).toHaveBeenCalledTimes(1);
    expect(loading.finishLoading).not.toHaveBeenCalled();
  });

  it("should recover and finish loading with success", async () => {
    const loading = await install(
      createTracker(createPanel(createInstallKernel().kernel).panel),
    );

    expect(loading.calls).toEqual([
      "startLoading",
      "recover",
      "finishLoading(true)",
    ]);
  });

  it("should finish loading with failure when the setup fails", async () => {
    const loading = await install(
      createTracker(createPanel(failingKernel().kernel).panel),
    );

    expect(loading.calls).toEqual(["startLoading", "finishLoading(false)"]);
    expect(consoleError).toHaveBeenCalledWith(
      "[Jupyter][packages] Error waiting for packages to be ready:",
      expect.objectContaining({ message: expect.stringContaining("no wheel") }),
    );
  });

  it("should recover when a kernel is set up after the failure", async () => {
    const failing = failingKernel();
    const replacement = createInstallKernel("replacement");
    const { panel, kernelChanged, sessionContext } = createPanel(
      failing.kernel,
    );
    const loading = await install(createTracker(panel));

    Object.assign(sessionContext, {
      session: { kernel: replacement.kernel },
    });
    kernelChanged.emit({
      name: "kernel",
      oldValue: failing.kernel,
      newValue: replacement.kernel,
    });
    await flushMacrotask();

    expect(loading.calls).toEqual([
      "startLoading",
      "finishLoading(false)",
      "recover",
    ]);
  });

  it("should log a failing recover and still finish loading", async () => {
    const loading = createLoadingStateManager();
    const error = new Error("no recovery");
    loading.recover.mockRejectedValue(error);

    await install(
      createTracker(createPanel(createInstallKernel().kernel).panel),
      loading,
    );

    expect(consoleError).toHaveBeenCalledWith(
      "[Jupyter][packages] Failed to restore the run buttons:",
      error,
    );
    expect(loading.finishLoading.mock.calls).toEqual([[true]]);
  });

  it("should treat a failing successful finish as a packages error", async () => {
    const loading = createLoadingStateManager();
    const error = new Error("no settings");
    loading.finishLoading.mockRejectedValueOnce(error);

    await install(
      createTracker(createPanel(createInstallKernel().kernel).panel),
      loading,
    );

    expect(loading.finishLoading.mock.calls).toEqual([[true], [false]]);
    expect(consoleError).toHaveBeenCalledWith(
      "[Jupyter][packages] Error waiting for packages to be ready:",
      error,
    );
  });

  it("should reject and install nothing when loading cannot start", async () => {
    const tracker = createTracker(
      createPanel(createInstallKernel().kernel).panel,
    );
    const loading = createLoadingStateManager();
    const error = new Error("no settings");
    loading.startLoading.mockRejectedValue(error);

    await expect(install(tracker, loading)).rejects.toBe(error);

    expect(tracker.forEach).not.toHaveBeenCalled();
    expect(tracker.connect).not.toHaveBeenCalled();
  });

  it("should leave loading open while there is no notebook panel", async () => {
    const loading = createLoadingStateManager();
    const outcome = track(packages.waitForPackagesReady());

    await install(createTracker(), loading);

    expect(loading.finishLoading).not.toHaveBeenCalled();
    expectPending(outcome);
  });
});

describe("kernel output during the installation", () => {
  const emit = async (
    msgType: string,
    content: Record<string, unknown>,
  ): Promise<KernelMessage.IIOPubMessage> => {
    const { kernel, iopub } = createInstallKernel();
    packages.preInstallPackages(
      app,
      createContentsManager().contentsManager,
      createTracker(createPanel(kernel).panel).tracker,
      jest.fn(),
    );
    await flushMacrotask();
    consoleDebug.mockClear();

    const message = {
      header: { msg_type: msgType },
      content,
    } as unknown as KernelMessage.IIOPubMessage;
    iopub.emit(message);

    return message;
  };

  it("should log stream output with the kernel id", async () => {
    await emit("stream", { text: "Collecting otter" });

    expect(consoleDebug.mock.calls).toEqual([
      ["[Jupyter][packages] [kernel]", "Collecting otter"],
    ]);
  });

  it("should not log status messages", async () => {
    await emit("status", { execution_state: "busy" });

    expect(consoleDebug).not.toHaveBeenCalled();
  });

  it("should log executed code with its count", async () => {
    await emit("execute_input", { execution_count: 3, code: "1 + 1" });

    expect(consoleDebug.mock.calls).toEqual([
      ["[Jupyter][packages] [kernel] Executing code (3):\n", "1 + 1"],
    ]);
  });

  it("should log execution results with their count", async () => {
    const data = { "text/plain": "2" };
    await emit("execute_result", { execution_count: 3, data });

    expect(consoleDebug.mock.calls).toEqual([
      ["[Jupyter][packages] [kernel] Finished executing code (3):", data],
    ]);
  });

  it("should log any other message as a whole", async () => {
    const message = await emit("error", { ename: "ValueError" });

    expect(consoleDebug.mock.calls).toEqual([
      ["[Jupyter][packages] [kernel] IOPub message:", message],
    ]);
  });
});
