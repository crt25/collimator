import { setupKernel } from "../utils";
import { waitForKernelToBePrepared } from "../kernel/kernel-preparation";
import { createMockKernel, flushMacrotask } from "./helpers/kernel";
import {
  createDeferred,
  createSession,
  createSetup,
  Deferred,
  expectPending,
  Mock,
  Outcome,
  track,
} from "./helpers/kernel-setup";
import type { IKernelConnection } from "@jupyterlab/services/lib/kernel/kernel";

const afterChangeMessage =
  "[Jupyter][utils] Error setting up the kernel after it changed:";

describe("setupKernel on kernel changes", () => {
  let warn: jest.SpyInstance;
  let error: jest.SpyInstance;

  beforeEach(() => {
    jest.spyOn(console, "debug").mockImplementation(() => {});
    warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    error = jest.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
    delete (window as unknown as { sessionCtx?: unknown }).sessionCtx;
  });

  describe("kernel change during the initial setup", () => {
    const startReplaced = async (): Promise<{
      initial: Deferred;
      replacement: Deferred;
      done: Outcome;
      waiting: Outcome;
    }> => {
      const { sessionContext, kernel, replace } = createSession();
      const initial = createDeferred();
      const replacement = createDeferred();
      const setup = createSetup()
        .mockReturnValueOnce(initial.promise)
        .mockReturnValueOnce(replacement.promise);
      const done = track(setupKernel(sessionContext, setup));
      const waiting = track(waitForKernelToBePrepared(kernel));
      await flushMacrotask();
      replace(createMockKernel("next"));
      await flushMacrotask();

      return { initial, replacement, done, waiting };
    };

    it("should resolve with the replacement although the replaced setup fails", async () => {
      const { initial, replacement, done, waiting } = await startReplaced();
      const failure = new Error("old failed");

      initial.reject(failure);
      await flushMacrotask();
      expectPending(done);
      expect(waiting.rejected).toHaveBeenCalledWith(failure);

      replacement.resolve();
      await flushMacrotask();

      expect(done.resolved).toHaveBeenCalled();
    });

    it("should reject with the replacement although the replaced setup succeeds", async () => {
      const { initial, replacement, done } = await startReplaced();
      const failure = new Error("new failed");

      initial.resolve();
      await flushMacrotask();
      expectPending(done);

      replacement.reject(failure);
      await flushMacrotask();

      expect(done.rejected).toHaveBeenCalledWith(failure);
    });

    const startLost = async (): Promise<{
      mock: Mock;
      initial: Deferred;
      done: Outcome;
    }> => {
      const mock = createSession();
      const initial = createDeferred();
      const done = track(
        setupKernel(mock.sessionContext, () => initial.promise),
      );
      await flushMacrotask();
      mock.replace(null);
      await flushMacrotask();

      return { mock, initial, done };
    };

    it("should not start a kernel when the kernel is lost", async () => {
      const { mock, done } = await startLost();

      expect(mock.session.changeKernel).not.toHaveBeenCalled();
      expectPending(done);
    });

    // Known bug: setupKernel is to settle with the outcome of the initial setup
    // unless a kernel replaced it. The inner assertion is the correct behavior;
    // this test fails once the bug is fixed.
    it("should settle when the kernel is lost and the initial setup finishes (known bug)", async () => {
      const { mock, initial, done } = await startLost();
      const waiting = track(waitForKernelToBePrepared(mock.kernel));

      initial.resolve();
      await flushMacrotask();

      // control: the setup did finish
      expect(waiting.resolved).toHaveBeenCalled();
      expect(() => expect(done.resolved).toHaveBeenCalled()).toThrow();
      expect(done.rejected).not.toHaveBeenCalled();
    });
  });

  describe("kernel lost after the initial setup", () => {
    const setUp = async (): Promise<{
      mock: Mock;
      setup: jest.Mock<Promise<void>, [IKernelConnection]>;
    }> => {
      const mock = createSession();
      const setup = createSetup();
      await setupKernel(mock.sessionContext, setup);

      return { mock, setup };
    };

    it("should start a python kernel and set it up once", async () => {
      const { mock, setup } = await setUp();
      const next = createMockKernel("restarted");
      mock.session.changeKernel.mockImplementation(async () => {
        mock.replace(next);
      });

      mock.replace(null);
      await flushMacrotask();

      expect(mock.session.changeKernel.mock.calls).toEqual([
        [{ name: "python" }],
      ]);
      expect(setup.mock.calls).toEqual([[mock.kernel], [next]]);
      await expect(waitForKernelToBePrepared(next)).resolves.toBeUndefined();
      expect(warn).toHaveBeenCalledWith(
        "[Jupyter][utils] Kernel is not available in session context, restarting...",
      );
    });

    it("should log a failing restart and still handle later changes", async () => {
      const { mock, setup } = await setUp();
      const failure = new Error("no kernel");
      mock.session.changeKernel.mockRejectedValue(failure);

      mock.replace(null);
      await flushMacrotask();

      expect(error).toHaveBeenCalledWith(
        "[Jupyter][utils] Error restarting kernel:",
        failure,
      );
      expect(setup).toHaveBeenCalledTimes(1);

      const next = createMockKernel("next");
      mock.replace(next);
      await flushMacrotask();

      expect(setup.mock.calls).toEqual([[mock.kernel], [next]]);
    });

    it("should report that there is still no kernel after the restart", async () => {
      const { mock, setup } = await setUp();

      mock.replace(null);
      await flushMacrotask();

      expect(error).toHaveBeenCalledWith(
        afterChangeMessage,
        new Error("Kernel is still not available after restart"),
      );
      expect(setup).toHaveBeenCalledTimes(1);
    });

    // records the current behavior, which looks like a debugging leftover
    it("should leave the session context on window when no kernel comes back", async () => {
      const { mock } = await setUp();

      mock.replace(null);
      await flushMacrotask();

      expect((window as unknown as { sessionCtx: unknown }).sessionCtx).toBe(
        mock.sessionContext,
      );
    });
  });

  // The three tests below record a known bug: the setup that a restart replaced
  // reports first and decides.
  describe("restart during the initial setup", () => {
    const startRestarted = async (): Promise<{
      before: Deferred;
      after: Deferred;
      done: Outcome;
      waiting: Outcome;
    }> => {
      const mock = createSession();
      const before = createDeferred();
      const after = createDeferred();
      const setup = createSetup()
        .mockReturnValueOnce(before.promise)
        .mockReturnValueOnce(after.promise);
      const done = track(setupKernel(mock.sessionContext, setup));
      await flushMacrotask();
      mock.statusChanged.emit("restarting");
      const waiting = track(waitForKernelToBePrepared(mock.kernel));
      mock.emit(mock.kernel);
      await flushMacrotask();
      expect(setup).toHaveBeenCalledTimes(2);

      return { before, after, done, waiting };
    };

    it("should resolve with the replaced setup while the new one is running", async () => {
      const { before, done, waiting } = await startRestarted();

      before.resolve();
      await flushMacrotask();

      expect(done.resolved).toHaveBeenCalled();
      expect(waiting.resolved).toHaveBeenCalled();
    });

    it("should stay resolved when the setup after the restart fails", async () => {
      const { before, after, done, waiting } = await startRestarted();
      const failure = new Error("new failed");

      before.resolve();
      await flushMacrotask();
      after.reject(failure);
      await flushMacrotask();

      expect(done.resolved).toHaveBeenCalled();
      expect(waiting.resolved).toHaveBeenCalled();
      expect(error).toHaveBeenCalledWith(afterChangeMessage, failure);
    });

    it("should reject with the replaced setup although the new one succeeds", async () => {
      const { before, after, done, waiting } = await startRestarted();
      const failure = new Error("old failed");

      before.reject(failure);
      after.resolve();
      await flushMacrotask();

      expect(done.rejected).toHaveBeenCalledWith(failure);
      expect(waiting.rejected).toHaveBeenCalledWith(failure);
    });
  });
});
