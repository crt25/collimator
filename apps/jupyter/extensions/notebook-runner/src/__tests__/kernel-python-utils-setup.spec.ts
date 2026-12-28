import { setupKernel } from "../utils";
import { waitForKernelToBePrepared } from "../kernel/kernel-preparation";
import { createMockKernel, flushMacrotask } from "./helpers/kernel";
import {
  createDeferred,
  createSession,
  createSetup,
  expectPending,
  Mock,
  Outcome,
  track,
} from "./helpers/kernel-setup";
import type {
  IKernelConnection,
  Status,
} from "@jupyterlab/services/lib/kernel/kernel";

describe("setupKernel behavior", () => {
  let debug: jest.SpyInstance;

  beforeEach(() => {
    debug = jest.spyOn(console, "debug").mockImplementation(() => {});
    jest.spyOn(console, "warn").mockImplementation(() => {});
    jest.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe("initial setup", () => {
    it("should set up the session kernel after its info and mark it prepared", async () => {
      const { sessionContext, kernel } = createSession();
      const info = createDeferred();
      Object.assign(kernel, { info: info.promise });
      const setup = createSetup();

      const done = setupKernel(sessionContext, setup);
      await flushMacrotask();
      expect(setup).not.toHaveBeenCalled();

      info.resolve();
      await done;

      expect(setup.mock.calls).toEqual([[kernel]]);
      await expect(waitForKernelToBePrepared(kernel)).resolves.toBeUndefined();
    });

    it("should stay pending until the initial setup has finished", async () => {
      const { sessionContext, kernel } = createSession();
      const running = createDeferred();

      const done = track(setupKernel(sessionContext, () => running.promise));
      const waiting = track(waitForKernelToBePrepared(kernel));
      await flushMacrotask();
      expectPending(done);
      expectPending(waiting);

      running.resolve();
      await flushMacrotask();

      expect(done.resolved).toHaveBeenCalled();
      expect(waiting.resolved).toHaveBeenCalled();
    });

    it("should do nothing before the session context is ready", async () => {
      const { sessionContext, session, kernelChanged } = createSession();
      const ready = createDeferred();
      session.ready = ready.promise;
      const setup = createSetup();

      const done = setupKernel(sessionContext, setup);
      await flushMacrotask();
      expect(setup).not.toHaveBeenCalled();
      expect(kernelChanged.slots.size).toBe(0);

      ready.resolve();
      await done;

      expect(setup).toHaveBeenCalledTimes(1);
    });

    it.each([
      ["no session", null],
      ["a session without a kernel", { kernel: null }],
    ])("should wait for a kernel when there is %s", async (_, initial) => {
      const { sessionContext, session, kernelChanged, replace } =
        createSession();
      session.session = initial;
      const setup = createSetup();
      const kernel = createMockKernel("late");

      const done = setupKernel(sessionContext, setup);
      await flushMacrotask();
      expect(setup).not.toHaveBeenCalled();

      replace(kernel);
      await done;

      expect(setup.mock.calls).toEqual([[kernel]]);
      // only the listener of later changes stays connected
      expect(kernelChanged.slots.size).toBe(1);
    });

    it("should keep waiting when a change brings no kernel", async () => {
      const { sessionContext, session, emit, replace } = createSession();
      session.session = null;
      const setup = createSetup();
      const kernel = createMockKernel("late");

      const done = setupKernel(sessionContext, setup);
      await flushMacrotask();
      emit(null);
      await flushMacrotask();
      expect(setup).not.toHaveBeenCalled();

      replace(kernel);
      await done;

      expect(setup.mock.calls).toEqual([[kernel]]);
    });

    it("should reject when the session context fails to become ready", async () => {
      const { sessionContext, session, kernelChanged, statusChanged } =
        createSession();
      const failure = new Error("not ready");
      session.ready = Promise.reject(failure);
      session.ready.catch(() => {});
      const setup = createSetup();

      await expect(setupKernel(sessionContext, setup)).rejects.toBe(failure);

      expect(setup).not.toHaveBeenCalled();
      expect(kernelChanged.slots.size).toBe(0);
      expect(statusChanged.slots.size).toBe(0);
    });

    it("should reject, fail the waiters and log when the initial setup fails", async () => {
      const { sessionContext, kernel } = createSession();
      const failure = new Error("setup failed");
      const waiting = waitForKernelToBePrepared(kernel);

      await expect(
        setupKernel(sessionContext, () => Promise.reject(failure)),
      ).rejects.toBe(failure);
      await expect(waiting).rejects.toBe(failure);

      expect(debug).toHaveBeenCalledWith(
        "[Jupyter][utils] Initial kernel setup failed:",
        failure,
      );
    });

    it("should reject without a setup when the kernel info is rejected", async () => {
      const { sessionContext, kernel } = createSession();
      const failure = new Error("kernel died");
      const info = Promise.reject(failure);
      info.catch(() => {});
      Object.assign(kernel, { info });
      const setup = createSetup();

      await expect(setupKernel(sessionContext, setup)).rejects.toBe(failure);
      await expect(waitForKernelToBePrepared(kernel)).rejects.toBe(failure);
      expect(setup).not.toHaveBeenCalled();
    });
  });

  describe("later kernels", () => {
    it("should set up a replacement kernel", async () => {
      const { sessionContext, replace } = createSession();
      const setup = createSetup();
      await setupKernel(sessionContext, setup);
      const next = createMockKernel("next");

      replace(next);

      await expect(waitForKernelToBePrepared(next)).resolves.toBeUndefined();
      expect(setup).toHaveBeenLastCalledWith(next);
    });
  });

  describe("kernel status", () => {
    const setUp = async (): Promise<{
      mock: Mock;
      setup: jest.Mock<Promise<void>, [IKernelConnection]>;
    }> => {
      const mock = createSession();
      const setup = createSetup();
      await setupKernel(mock.sessionContext, setup);

      return { mock, setup };
    };

    const waitAfter = async (mock: Mock, status: Status): Promise<Outcome> => {
      mock.statusChanged.emit(status);
      const waiting = track(waitForKernelToBePrepared(mock.kernel));
      await flushMacrotask();

      return waiting;
    };

    it("should not be prepared from a restart until it is set up again", async () => {
      const { mock, setup } = await setUp();
      const waiting = await waitAfter(mock, "restarting");
      expectPending(waiting);

      mock.emit(mock.kernel);
      await flushMacrotask();

      expect(waiting.resolved).toHaveBeenCalled();
      expect(setup).toHaveBeenCalledTimes(2);
    });

    it("should not be prepared after an automatic restart started", async () => {
      const { mock } = await setUp();

      expectPending(await waitAfter(mock, "autorestarting"));
    });

    it.each(["busy", "idle", "dead"] as Status[])(
      "should stay prepared on the status %s",
      async (status) => {
        const { mock } = await setUp();

        const waiting = await waitAfter(mock, status);

        expect(waiting.resolved).toHaveBeenCalled();
      },
    );

    it("should ignore a restart without a kernel in the session", async () => {
      const { mock } = await setUp();
      mock.session.session = null;

      expect(() => mock.statusChanged.emit("restarting")).not.toThrow();

      await expect(
        waitForKernelToBePrepared(mock.kernel),
      ).resolves.toBeUndefined();
    });
  });
});
