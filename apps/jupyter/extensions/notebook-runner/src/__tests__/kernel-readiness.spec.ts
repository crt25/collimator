import { NoKernelError, PythonExecutionError } from "../errors/kernel-errors";
import {
  AssignNotebookFormatException,
  CannotReadNotebookException,
  OtterError,
  OtterKernelPreparationError,
} from "../errors/otter-errors";
import {
  resetKernelPreparation,
  setKernelIsPrepared,
  waitForKernelToBePrepared,
} from "../kernel/kernel-preparation";
import {
  KernelSpecWaitTarget,
  waitForKernelSpecs,
} from "../kernel/wait-for-kernel-specs";
import { setupKernel } from "../utils";
import {
  createMockKernel,
  createMockSessionContext,
  createMockSignal,
  flushMacrotask,
} from "./helpers/kernel";

type Specs = KernelSpecWaitTarget["specs"];

interface Deferred {
  promise: Promise<void>;
  resolve: () => void;
  reject: (reason: unknown) => void;
}

const createDeferred = (): Deferred => {
  let resolve: () => void = () => {};
  let reject: (reason: unknown) => void = () => {};
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });

  return { promise, resolve, reject };
};

// records how a promise settles, so that "still pending" can be asserted
const track = (
  promise: Promise<unknown>,
): { resolved: jest.Mock; rejected: jest.Mock } => {
  const resolved = jest.fn();
  const rejected = jest.fn();
  void promise.then(resolved, rejected);

  return { resolved, rejected };
};

const expectPending = (outcome: ReturnType<typeof track>): void => {
  expect(outcome.resolved).not.toHaveBeenCalled();
  expect(outcome.rejected).not.toHaveBeenCalled();
};

describe("kernel preparation state", () => {
  const reason = new Error("preparation failed");

  it("should keep a waiter pending while nothing was reported", async () => {
    const waiting = track(waitForKernelToBePrepared(createMockKernel()));

    await flushMacrotask();

    expectPending(waiting);
  });

  it("should resolve a caller that waits after success was reported", async () => {
    const kernel = createMockKernel();
    setKernelIsPrepared(kernel);

    await expect(waitForKernelToBePrepared(kernel)).resolves.toBeUndefined();
  });

  // Jest fails a test that leaves a rejection unhandled
  it("should not leave a failure nobody waits for unhandled", async () => {
    const kernel = createMockKernel();

    expect(() => setKernelIsPrepared(kernel, false, reason)).not.toThrow();

    await flushMacrotask();
    await flushMacrotask();
  });

  it("should reject with undefined when no reason is given", async () => {
    const kernel = createMockKernel();
    const waiting = track(waitForKernelToBePrepared(kernel));

    setKernelIsPrepared(kernel, false);
    await flushMacrotask();

    expect(waiting.rejected).toHaveBeenCalledWith(undefined);
    expect(waiting.resolved).not.toHaveBeenCalled();
  });

  it("should give every waiter of a kernel the outcome", async () => {
    const kernel = createMockKernel();
    const first = track(waitForKernelToBePrepared(kernel));
    const second = track(waitForKernelToBePrepared(kernel));

    setKernelIsPrepared(kernel, false, reason);
    await flushMacrotask();

    expect(first.rejected).toHaveBeenCalledWith(reason);
    expect(second.rejected).toHaveBeenCalledWith(reason);
  });

  it("should keep the preparations of two kernels apart", async () => {
    const kernel = createMockKernel("one");
    const other = createMockKernel("two");
    const waiting = track(waitForKernelToBePrepared(kernel));
    const otherWaiting = track(waitForKernelToBePrepared(other));

    setKernelIsPrepared(kernel);
    await flushMacrotask();

    expect(waiting.resolved).toHaveBeenCalled();
    expectPending(otherWaiting);
  });

  it("should keep the success when a failure follows without a reset", async () => {
    const kernel = createMockKernel();
    setKernelIsPrepared(kernel);

    setKernelIsPrepared(kernel, false, reason);

    await expect(waitForKernelToBePrepared(kernel)).resolves.toBeUndefined();
  });

  it("should keep the failure when a success follows without a reset", async () => {
    const kernel = createMockKernel();
    setKernelIsPrepared(kernel, false, reason);

    setKernelIsPrepared(kernel);

    await expect(waitForKernelToBePrepared(kernel)).rejects.toBe(reason);
  });

  it("should hide an earlier failure after a reset until the next report", async () => {
    const kernel = createMockKernel();
    setKernelIsPrepared(kernel, false, reason);

    resetKernelPreparation(kernel);
    const waiting = track(waitForKernelToBePrepared(kernel));
    await flushMacrotask();

    expectPending(waiting);
  });

  it("should not change a promise that was handed out before a reset", async () => {
    const kernel = createMockKernel();
    setKernelIsPrepared(kernel);
    const before = waitForKernelToBePrepared(kernel);

    resetKernelPreparation(kernel);
    setKernelIsPrepared(kernel, false, reason);

    await expect(before).resolves.toBeUndefined();
    await expect(waitForKernelToBePrepared(kernel)).rejects.toBe(reason);
  });

  it("should allow a reset of a kernel that was never seen", async () => {
    const kernel = createMockKernel();

    resetKernelPreparation(kernel);
    const waiting = track(waitForKernelToBePrepared(kernel));
    await flushMacrotask();
    expectPending(waiting);

    setKernelIsPrepared(kernel);
    await flushMacrotask();

    expect(waiting.resolved).toHaveBeenCalled();
  });

  it("should let the first report decide when preparations overlap", async () => {
    const kernel = createMockKernel();
    const waiting = waitForKernelToBePrepared(kernel);

    resetKernelPreparation(kernel);
    setKernelIsPrepared(kernel, false, reason);
    setKernelIsPrepared(kernel);

    await expect(waiting).rejects.toBe(reason);
    await expect(waitForKernelToBePrepared(kernel)).rejects.toBe(reason);
  });

  describe("when a restart overlaps a running setup", () => {
    afterEach(() => {
      jest.restoreAllMocks();
    });

    // Known bug: waiters are to be told the outcome of the new preparation, but
    // the one that the restart replaced reports first and decides. The inner
    // assertion is the correct behavior; this test fails once the bug is fixed.
    it("should not let the replaced setup decide the outcome (known bug)", async () => {
      jest.spyOn(console, "debug").mockImplementation(() => undefined);
      jest.spyOn(console, "error").mockImplementation(() => undefined);
      const kernel = createMockKernel();
      const { sessionContext, statusChanged, kernelChanged } =
        createMockSessionContext(kernel);
      const replaced = createDeferred();
      const current = createDeferred();
      const setup = jest
        .fn<Promise<void>, []>()
        .mockReturnValueOnce(replaced.promise)
        .mockReturnValueOnce(current.promise);
      track(setupKernel(sessionContext, setup));
      await flushMacrotask();

      statusChanged.emit("restarting");
      const waiting = track(waitForKernelToBePrepared(kernel));
      kernelChanged.emit({
        name: "kernel",
        oldValue: kernel,
        newValue: kernel,
      });
      await flushMacrotask();

      // control: both setups are running and nothing was reported yet
      expect(setup).toHaveBeenCalledTimes(2);
      expectPending(waiting);

      replaced.reject(new Error("interrupted by the restart"));
      current.resolve();
      await flushMacrotask();

      expect(() => expect(waiting.resolved).toHaveBeenCalled()).toThrow();
    });
  });
});

describe("waiting for a kernelspec", () => {
  const withSpec = {
    default: "python",
    kernelspecs: { python: { name: "python" } },
  } as unknown as Specs;
  const withoutSpec = {
    default: "python",
    kernelspecs: {},
  } as unknown as Specs;

  const createManager = (
    specs: Specs = null,
    ready: Promise<void> = Promise.resolve(),
  ): {
    manager: KernelSpecWaitTarget & { specs: Specs };
    announce: (emitted: Specs) => void;
    listeners: () => number;
  } => {
    const signal = createMockSignal<unknown, Specs>(null);
    const manager = { ready, specs, specsChanged: signal };

    return {
      manager,
      // only the signal: the specs property of the manager stays as it is
      announce: (emitted: Specs): void => signal.emit(emitted),
      listeners: (): number => signal.slots.size,
    };
  };

  const flush = async (): Promise<void> => {
    await jest.advanceTimersByTimeAsync(0);
  };

  let warn: jest.SpyInstance;

  beforeEach(() => {
    jest.useFakeTimers();
    warn = jest.spyOn(console, "warn").mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it("should resolve at once and leave nothing behind when a spec is registered", async () => {
    const { manager, listeners } = createManager(withSpec);

    const wait = track(waitForKernelSpecs(manager));
    await flush();

    expect(wait.resolved).toHaveBeenCalled();
    expect(listeners()).toBe(0);
    expect(jest.getTimerCount()).toBe(0);
    expect(warn).not.toHaveBeenCalled();
  });

  it("should not need readiness when a spec is already registered", async () => {
    const { manager } = createManager(withSpec, createDeferred().promise);

    const wait = track(waitForKernelSpecs(manager));
    await flush();

    expect(wait.resolved).toHaveBeenCalled();
  });

  it("should go by the announced specs, not the property of the manager", async () => {
    const { manager, announce } = createManager();
    const wait = track(waitForKernelSpecs(manager));

    announce(withSpec);
    await flush();

    expect(manager.specs).toBeNull();
    expect(wait.resolved).toHaveBeenCalled();
  });

  it("should keep waiting when the signal announces null", async () => {
    const { manager, announce, listeners } = createManager();
    const wait = track(waitForKernelSpecs(manager));

    expect(() => announce(null)).not.toThrow();
    await flush();

    expectPending(wait);
    expect(listeners()).toBe(1);
  });

  it("should keep waiting when the manager holds an empty spec list", async () => {
    const { manager, listeners } = createManager(withoutSpec);

    const wait = track(waitForKernelSpecs(manager));
    await flush();

    expectPending(wait);
    expect(listeners()).toBe(1);
  });

  it("should resolve when specs are there once the manager is ready", async () => {
    const ready = createDeferred();
    const { manager, listeners } = createManager(null, ready.promise);
    const wait = track(waitForKernelSpecs(manager));
    await flush();
    expectPending(wait);

    manager.specs = withSpec;
    ready.resolve();
    await flush();

    expect(wait.resolved).toHaveBeenCalled();
    expect(listeners()).toBe(0);
  });

  it("should give up exactly after the given time and warn once", async () => {
    const { manager, listeners } = createManager();
    const wait = track(waitForKernelSpecs(manager, 1_000));

    await jest.advanceTimersByTimeAsync(999);
    expectPending(wait);
    await jest.advanceTimersByTimeAsync(1);

    expect(wait.resolved).toHaveBeenCalled();
    expect(listeners()).toBe(0);
    expect(warn.mock.calls).toEqual([
      [
        "[Jupyter][kernel/wait-for-kernel-specs] No kernelspec registered after 1000ms; opening the notebook anyway (the kernel selection dialog may appear)",
      ],
    ]);
  });

  it("should give up after 15 seconds by default", async () => {
    const { manager } = createManager();
    const wait = track(waitForKernelSpecs(manager));

    await jest.advanceTimersByTimeAsync(14_999);
    expectPending(wait);
    await jest.advanceTimersByTimeAsync(1);

    expect(wait.resolved).toHaveBeenCalled();
  });

  it("should wait out the time when readiness rejects", async () => {
    const ready = createDeferred();
    const { manager } = createManager(null, ready.promise);
    const wait = track(waitForKernelSpecs(manager, 1_000));

    ready.reject(new Error("kernelspec manager failed"));
    await jest.advanceTimersByTimeAsync(999);
    expectPending(wait);
    await jest.advanceTimersByTimeAsync(1);

    expect(wait.resolved).toHaveBeenCalled();
    expect(wait.rejected).not.toHaveBeenCalled();
  });

  it("should still take a late spec after readiness rejected", async () => {
    const ready = createDeferred();
    const { manager, announce } = createManager(null, ready.promise);
    const wait = track(waitForKernelSpecs(manager));
    ready.reject(new Error("kernelspec manager failed"));
    await flush();

    announce(withSpec);
    await flush();

    expect(wait.resolved).toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });

  it("should not warn later after a spec was announced in time", async () => {
    const { manager, announce } = createManager();
    const wait = track(waitForKernelSpecs(manager, 1_000));

    announce(withSpec);
    await flush();
    expect(wait.resolved).toHaveBeenCalled();
    expect(jest.getTimerCount()).toBe(0);
    await jest.advanceTimersByTimeAsync(1_000);

    expect(warn).not.toHaveBeenCalled();
  });
});

describe("kernel errors", () => {
  it("should name the notebook that has no kernel", () => {
    const error = new NoKernelError("a/b.ipynb");

    expect(error).toBeInstanceOf(NoKernelError);
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(OtterError);
    expect(error.name).toBe("NoKernelError");
    expect(error.message).toBe("The notebook a/b.ipynb has no kernel");
    expect(error.notebookPath).toBe("a/b.ipynb");
  });

  it("should carry the Python exception raised in the kernel", () => {
    const error = new PythonExecutionError("ValueError", "bad");

    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(OtterError);
    expect(error.name).toBe("PythonExecutionError");
    expect(error.message).toBe("Error executing code: ValueError: bad");
    expect(error.ename).toBe("ValueError");
    expect(error.evalue).toBe("bad");
  });
});

describe("otter errors", () => {
  it("should pass the message of an assignment format error through", () => {
    const error = new AssignNotebookFormatException("cell 3 has no end");

    expect(error).toBeInstanceOf(OtterError);
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe("AssignNotebookFormatException");
    expect(error.message).toBe("cell 3 has no end");
  });

  it("should name the notebook that cannot be read", () => {
    const error = new CannotReadNotebookException("x.ipynb");

    expect(error).toBeInstanceOf(OtterError);
    expect(error.name).toBe("CannotReadNotebookException");
    expect(error.message).toBe("Cannot read notebook: x.ipynb");
  });

  it("should report the attempts and the error that stopped the preparation", () => {
    const cause = new Error("boom");

    const error = new OtterKernelPreparationError(2, cause);

    expect(error).toBeInstanceOf(OtterError);
    expect(error.name).toBe("OtterKernelPreparationError");
    expect(error.message).toBe(
      "The Otter kernel could not be prepared after 2 attempt(s): boom",
    );
    expect(error.attempts).toBe(2);
    expect(error.cause).toBe(cause);
  });

  it("should use a thrown string as the reason", () => {
    const error = new OtterKernelPreparationError(1, "offline");

    expect(error.message).toBe(
      "The Otter kernel could not be prepared after 1 attempt(s): offline",
    );
    expect(error.cause).toBe("offline");
  });

  it("should render a thrown object as [object Object]", () => {
    const cause = { message: "x" };

    const error = new OtterKernelPreparationError(1, cause);

    expect(error.message).toBe(
      "The Otter kernel could not be prepared after 1 attempt(s): [object Object]",
    );
    expect(error.cause).toBe(cause);
  });
});
