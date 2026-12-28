import { FailedToSendMessageError } from "../errors/task-errors";
import { createDeferred } from "./helpers/kernel-setup";
import {
  blockedActionNames,
  createSetup,
  currentAction,
  failedToast,
  flushMicrotasks,
  installActions,
  loadingToast,
  readyToast,
  Setup,
  toolbarWith,
} from "./helpers/loading-state";

jest.mock("@jupyterlab/notebook", () => ({ NotebookActions: {} }));
jest.mock("../iframe-rpc/src", () => ({
  ToastType: { Success: "success", Error: "error", Info: "info" },
  Language: { en: "en", fr: "fr" },
}));

describe("LoadingStateManager after loading", () => {
  let originals: ReturnType<typeof installActions>;
  let consoleError: jest.SpyInstance;

  beforeEach(() => {
    originals = installActions();
    consoleError = jest.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    consoleError.mockRestore();
  });

  const expectOriginalActions = (): void => {
    for (const name of blockedActionNames) {
      expect(currentAction(name)).toBe(originals[name]);
    }
  };

  const loading = async (): Promise<Setup> => {
    const setup = createSetup();
    await setup.manager.startLoading();
    setup.clearCalls();
    return setup;
  };

  const failed = async (): Promise<Setup> => {
    const setup = await loading();
    await setup.manager.finishLoading(false);
    setup.clearCalls();
    return setup;
  };

  describe("finishLoading with success", () => {
    it("should restore the run actions", async () => {
      const { manager } = await loading();

      await manager.finishLoading(true);

      expectOriginalActions();
      await currentAction("run")();
      expect(originals.run).toHaveBeenCalledTimes(1);
    });

    it("should enable the run buttons only", async () => {
      const { manager, toolbar } = await loading();

      await manager.finishLoading(true);

      expect(toolbar()).toStrictEqual(toolbarWith(false));
    });

    it("should send the ready toast once the buttons are saved", async () => {
      const { manager, set, sendRequest } = await loading();
      const saved = createDeferred();
      set.mockReturnValueOnce(saved.promise);

      const finishing = manager.finishLoading(true);
      await flushMicrotasks();

      expect(set).toHaveBeenCalledTimes(1);
      expect(sendRequest).not.toHaveBeenCalled();
      saved.resolve();
      await finishing;
      expect(sendRequest.mock.calls).toEqual([readyToast]);
    });

    it("should restore the actions when the buttons cannot be enabled", async () => {
      const { manager, set, sendRequest } = await loading();
      const failure = new Error("settings unavailable");
      set.mockRejectedValueOnce(failure);

      await expect(manager.finishLoading(true)).rejects.toBe(failure);

      expectOriginalActions();
      expect(sendRequest).not.toHaveBeenCalled();
    });

    it("should log and carry on when the ready toast cannot be sent", async () => {
      const { manager, set, sendRequest, toolbar, clearCalls } =
        await loading();
      sendRequest.mockRejectedValue(new Error("no platform"));

      await expect(manager.finishLoading(true)).resolves.toBeUndefined();

      expect(toolbar()).toEqual(toolbarWith(false));
      expect(consoleError).toHaveBeenCalledWith(
        '[Jupyter][loading-state] Failed to show "crt.notebookRunner.taskReadyTitle" notification:',
        expect.any(FailedToSendMessageError),
      );
      clearCalls();
      await manager.recover();
      expect(set).not.toHaveBeenCalled();
      expect(sendRequest).not.toHaveBeenCalled();
    });
  });

  describe("finishLoading with a failure", () => {
    it("should send the failed toast", async () => {
      const { manager, sendRequest } = await loading();

      await manager.finishLoading(false);

      expect(sendRequest.mock.calls).toEqual([failedToast]);
    });

    it("should leave all buttons disabled", async () => {
      const { manager, set, toolbar } = await loading();

      await manager.finishLoading(false);

      expect(set).not.toHaveBeenCalled();
      expect(toolbar()).toEqual(toolbarWith(true));
    });

    // The buttons stay disabled, but shortcuts and palette entries work again.
    it("should restore the run actions although the buttons stay disabled", async () => {
      const { manager, toolbar } = await loading();

      await manager.finishLoading(false);

      expect(toolbar()).toEqual(toolbarWith(true));
      expectOriginalActions();
      await currentAction("run")();
      expect(originals.run).toHaveBeenCalledTimes(1);
    });

    it("should log and still allow recovery when the failed toast cannot be sent", async () => {
      const { manager, sendRequest, toolbar } = await loading();
      sendRequest.mockRejectedValue(new Error("no platform"));

      await expect(manager.finishLoading(false)).resolves.toBeUndefined();

      expect(consoleError).toHaveBeenCalledWith(
        '[Jupyter][loading-state] Failed to show "crt.notebookRunner.taskSetupFailedTitle" notification:',
        expect.any(FailedToSendMessageError),
      );
      await manager.recover();
      expect(toolbar()).toEqual(toolbarWith(false));
    });
  });

  describe("finishLoading outside a loading", () => {
    it.each([true, false])(
      "should do nothing without a start (success: %s)",
      async (success) => {
        const { manager, load, sendRequest } = createSetup();

        await manager.finishLoading(success);

        expect(load).not.toHaveBeenCalled();
        expect(sendRequest).not.toHaveBeenCalled();
        expectOriginalActions();
      },
    );

    it("should ignore a second finish", async () => {
      const { manager, load, sendRequest, toolbar, clearCalls } =
        await loading();
      await manager.finishLoading(true);
      clearCalls();

      await manager.finishLoading(false);

      expect(load).not.toHaveBeenCalled();
      expect(sendRequest).not.toHaveBeenCalled();
      expect(toolbar()).toEqual(toolbarWith(false));
    });
  });

  describe("recover", () => {
    it("should enable the run buttons and send the ready toast after a failure", async () => {
      const { manager, sendRequest, toolbar } = await failed();

      await manager.recover();

      expect(toolbar()).toStrictEqual(toolbarWith(false));
      expect(sendRequest.mock.calls).toEqual([readyToast]);
    });

    it("should do nothing on a new manager", async () => {
      const { manager, load, sendRequest } = createSetup();

      await manager.recover();

      expect(load).not.toHaveBeenCalled();
      expect(sendRequest).not.toHaveBeenCalled();
    });

    it("should do nothing after a success", async () => {
      const { manager, load, sendRequest, clearCalls } = await loading();
      await manager.finishLoading(true);
      clearCalls();

      await manager.recover();

      expect(load).not.toHaveBeenCalled();
      expect(sendRequest).not.toHaveBeenCalled();
    });

    it("should change nothing while still loading", async () => {
      const { manager, load, sendRequest, toolbar } = await loading();

      await manager.recover();

      expect(load).not.toHaveBeenCalled();
      expect(sendRequest).not.toHaveBeenCalled();
      expect(toolbar()).toEqual(toolbarWith(true));
      expect(currentAction("run")).not.toBe(originals.run);
    });

    it("should work only once", async () => {
      const { manager, load, sendRequest, clearCalls } = await failed();
      await manager.recover();
      clearCalls();

      await manager.recover();

      expect(load).not.toHaveBeenCalled();
      expect(sendRequest).not.toHaveBeenCalled();
    });

    it("should send one toast for two calls at the same time", async () => {
      const { manager, set, sendRequest } = await failed();

      await Promise.all([manager.recover(), manager.recover()]);

      expect(set).toHaveBeenCalledTimes(1);
      expect(sendRequest.mock.calls).toEqual([readyToast]);
    });

    it("should be retryable after it failed", async () => {
      const { manager, set, sendRequest, toolbar } = await failed();
      const failure = new Error("settings unavailable");
      set.mockRejectedValueOnce(failure);

      await expect(manager.recover()).rejects.toBe(failure);
      expect(sendRequest).not.toHaveBeenCalled();
      await manager.recover();

      expect(toolbar()).toEqual(toolbarWith(false));
      expect(sendRequest.mock.calls).toEqual([readyToast]);
    });

    it("should retry enabling the buttons that failed after a success", async () => {
      const { manager, set, sendRequest, toolbar } = await loading();
      set.mockRejectedValueOnce(new Error("settings unavailable"));
      await expect(manager.finishLoading(true)).rejects.toThrow(
        "settings unavailable",
      );

      await manager.recover();

      expect(toolbar()).toEqual(toolbarWith(false));
      expect(sendRequest.mock.calls).toEqual([readyToast]);
    });
  });

  describe("a second loading", () => {
    it("should block and restore again after a success", async () => {
      const { manager, sendRequest, toolbar, clearCalls } = await loading();
      await manager.finishLoading(true);
      clearCalls();

      await manager.startLoading();

      expect(toolbar()).toEqual(toolbarWith(true));
      expect(sendRequest.mock.calls).toEqual([loadingToast]);
      await expect(currentAction("run")()).resolves.toBe(false);
      expect(originals.run).not.toHaveBeenCalled();
      await manager.finishLoading(true);
      expectOriginalActions();
    });

    // The failure of the earlier loading is still remembered during the new one.
    it("should let recover enable the buttons if the earlier loading failed", async () => {
      const { manager, sendRequest, toolbar, clearCalls } = await failed();
      await manager.startLoading();
      clearCalls();

      await manager.recover();

      expect(toolbar()).toEqual(toolbarWith(false));
      expect(currentAction("run")).not.toBe(originals.run);
      expect(sendRequest.mock.calls).toEqual([readyToast]);
    });
  });
});
