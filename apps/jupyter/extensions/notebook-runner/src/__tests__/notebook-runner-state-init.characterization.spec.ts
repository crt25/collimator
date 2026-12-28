import { PythonExecutionError } from "../errors/kernel-errors";
import { OtterKernelPreparationError } from "../errors/otter-errors";
import { installNbConvert, installOtter } from "../packages";
import { expectError } from "./helpers/common";
import { createMockKernel } from "./helpers/kernel";
import { createApp, createState } from "./helpers/runner-state";
import { MockSessionContext } from "./helpers/session-context";
import type { IKernelConnection } from "@jupyterlab/services/lib/kernel/kernel";

jest.mock("../packages", () => ({
  installOtter: jest.fn(),
  installNbConvert: jest.fn(),
}));

jest.mock("@jupyterlab/apputils", () => ({
  SessionContext: jest.requireActual<
    typeof import("./helpers/session-context")
  >("./helpers/session-context").MockSessionContext,
}));

const { SessionContext } = jest.requireMock<{
  SessionContext: typeof MockSessionContext;
}>("@jupyterlab/apputils");

const mockedInstallOtter = jest.mocked(installOtter);
const mockedInstallNbConvert = jest.mocked(installNbConvert);

const installFailure = new Error("no matching distribution");
const temporaryFailure = new Error("Failed to fetch");

type Reply = { status: "ok" | "error"; ename?: string; evalue?: string };

const pythonError: Reply = {
  status: "error",
  ename: "ImportError",
  evalue: "no module",
};

/** Lets every session get a kernel that answers with the given replies. */
const useReplies = (...replies: Reply[]): void => {
  SessionContext.createKernel = (id): IKernelConnection => {
    const kernel = createMockKernel(id);
    for (const reply of replies) {
      jest.mocked(kernel.requestExecute).mockReturnValueOnce({
        done: Promise.resolve({ content: reply }),
      } as unknown as ReturnType<IKernelConnection["requestExecute"]>);
    }
    return kernel;
  };
};

const failure = (
  call: () => Promise<unknown>,
): Promise<OtterKernelPreparationError> =>
  expectError(call, OtterKernelPreparationError);

beforeEach(() => {
  SessionContext.reset();
  mockedInstallOtter.mockReset().mockResolvedValue(undefined);
  mockedInstallNbConvert.mockReset().mockResolvedValue(undefined);
  jest.spyOn(console, "debug").mockImplementation(() => {});
  jest.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe("NotebookRunnerState preparation", () => {
  it("should hand out the kernel and the one session context", async () => {
    const state = createState();

    const kernel = await state.getOtterKernel();
    const context = await state.otterSessionContext;

    expect(SessionContext.instances).toEqual([context]);
    expect(kernel).toBe(SessionContext.instances[0].session?.kernel);
    expect(SessionContext.instances[0].isDisposed).toBe(false);
  });

  it("should request a notebook session named otter-session from the app's managers", async () => {
    const sessions = { marker: "sessions" };
    const kernelspecs = { marker: "kernelspecs" };

    await createState(createApp({ sessions, kernelspecs })).getOtterKernel();

    const { options } = SessionContext.instances[0];
    expect(options.sessionManager).toBe(sessions);
    expect(options.specsManager).toBe(kernelspecs);
    expect(options).toMatchObject({ name: "otter-session", type: "notebook" });
    expect(options.kernelPreference).toEqual({
      shouldStart: true,
      canStart: true,
      autoStartDefault: true,
      shutdownOnDispose: true,
    });
  });

  it("should import Comm, install both packages and then import otter", async () => {
    const steps: string[] = [];
    SessionContext.createKernel = (id): IKernelConnection => {
      const kernel = createMockKernel(id);
      jest.mocked(kernel.requestExecute).mockImplementation(((
        { code }: { code: string },
        disposeOnDone?: boolean,
      ) => {
        steps.push(`run ${code.trim()} (dispose: ${disposeOnDone})`);
        return { done: Promise.resolve({ content: { status: "ok" } }) };
      }) as unknown as IKernelConnection["requestExecute"]);
      return kernel;
    };
    mockedInstallOtter.mockImplementation(async (kernel) => {
      steps.push(`otter ${kernel.id}`);
    });
    mockedInstallNbConvert.mockImplementation(async (kernel) => {
      steps.push(`nbconvert ${kernel.id}`);
    });

    await createState().getOtterKernel();

    expect(steps).toEqual([
      "run from ipykernel.comm import Comm (dispose: true)",
      "otter kernel-1",
      "nbconvert kernel-1",
      "run from otter.assign import main as assign\nfrom otter.run import main as run (dispose: true)",
    ]);
  });

  it("should give up without installing if the Comm import fails", async () => {
    useReplies(pythonError);

    const state = createState();
    const error = await failure(() => state.getOtterKernel());

    expect(error.attempts).toBe(1);
    expect(error.cause).toBeInstanceOf(PythonExecutionError);
    expect(mockedInstallOtter).not.toHaveBeenCalled();
    expect(SessionContext.instances).toHaveLength(1);
    expect(SessionContext.instances[0].isDisposed).toBe(true);
  });

  it.each([
    [
      "the nbconvert install",
      (): void => {
        mockedInstallNbConvert.mockRejectedValue(installFailure);
      },
    ],
    [
      "the final otter import",
      (): void => useReplies({ status: "ok" }, pythonError),
    ],
  ])("should give up after one attempt if %s fails", async (_, arrange) => {
    arrange();

    const state = createState();
    const error = await failure(() => state.getOtterKernel());

    expect(error.attempts).toBe(1);
    expect(SessionContext.instances).toHaveLength(1);
    expect(SessionContext.instances[0].isDisposed).toBe(true);
  });

  it("should refuse a restart with the same error after giving up", async () => {
    mockedInstallOtter.mockRejectedValue(installFailure);
    const restartKernel = jest.spyOn(SessionContext.prototype, "restartKernel");

    const state = createState();
    const error = await failure(() => state.getOtterKernel());

    await expect(state.restartOtterKernel()).rejects.toBe(error);
    expect(restartKernel).not.toHaveBeenCalled();
  });
});

describe("NotebookRunnerState session retries", () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  const neverInitialize = (): jest.SpyInstance =>
    jest
      .spyOn(SessionContext.prototype, "initialize")
      .mockRejectedValue(temporaryFailure);

  it("should give up after three sessions", async () => {
    neverInitialize();

    const state = createState();
    const rejection = failure(() => state.getOtterKernel());
    await jest.runAllTimersAsync();
    const error = await rejection;
    await jest.advanceTimersByTimeAsync(60_000);

    expect(error.attempts).toBe(3);
    expect(error.cause).toBe(temporaryFailure);
    expect(SessionContext.instances.map((c) => c.isDisposed)).toEqual([
      true,
      true,
      true,
    ]);
  });

  it("should wait 500 ms and then 1000 ms before the next session", async () => {
    neverInitialize();
    createState();

    await jest.advanceTimersByTimeAsync(499);
    expect(SessionContext.instances).toHaveLength(1);
    await jest.advanceTimersByTimeAsync(1);
    expect(SessionContext.instances).toHaveLength(2);
    await jest.advanceTimersByTimeAsync(999);
    expect(SessionContext.instances).toHaveLength(2);
    await jest.advanceTimersByTimeAsync(1);
    expect(SessionContext.instances).toHaveLength(3);
  });

  it("should log every failed attempt and whether it restarts", async () => {
    neverInitialize();
    createState();

    await jest.runAllTimersAsync();

    const prefix =
      "[Jupyter][notebook-runner-state] Error initializing otter context";
    expect(jest.mocked(console.error).mock.calls).toEqual([
      [`${prefix} (attempt 1/3):`, temporaryFailure, ". Restarting..."],
      [`${prefix} (attempt 2/3):`, temporaryFailure, ". Restarting..."],
      [`${prefix} (attempt 3/3):`, temporaryFailure, ". Giving up."],
    ]);
  });

  it("should retry a session whose kernel info is rejected", async () => {
    const infoFailure = new Error("kernel died");
    SessionContext.createKernel = (id): IKernelConnection => {
      const info = Promise.reject(infoFailure);
      info.catch(() => {});
      return Object.assign(createMockKernel(id), { info });
    };

    const state = createState();
    const rejection = failure(() => state.getOtterKernel());
    await jest.runAllTimersAsync();
    const error = await rejection;

    expect(error.attempts).toBe(3);
    expect(error.cause).toBe(infoFailure);
    expect(SessionContext.instances).toHaveLength(3);
    expect(mockedInstallOtter).not.toHaveBeenCalled();
  });

  it("should try three times if the session context cannot be constructed", async () => {
    const unavailable = new Error("no service manager");
    const read = jest.fn(() => {
      throw unavailable;
    });
    const dispose = jest.spyOn(SessionContext.prototype, "dispose");

    const state = createState(
      Object.defineProperty(createApp(), "serviceManager", { get: read }),
    );
    const rejection = failure(() => state.getOtterKernel());
    await jest.runAllTimersAsync();
    const error = await rejection;

    expect(error.attempts).toBe(3);
    expect(error.cause).toBe(unavailable);
    expect(read).toHaveBeenCalledTimes(3);
    expect(dispose).not.toHaveBeenCalled();
  });

  it("should not start the next session before the failed one is disposed", async () => {
    jest
      .spyOn(SessionContext.prototype, "initialize")
      .mockRejectedValueOnce(temporaryFailure);
    // the disposal is only signaled when the test says so
    const dispose = jest
      .spyOn(SessionContext.prototype, "dispose")
      .mockImplementation(() => {});
    createState();

    await jest.advanceTimersByTimeAsync(5_000);
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(SessionContext.instances).toHaveLength(1);

    SessionContext.instances[0].disposed.emit();
    await jest.advanceTimersByTimeAsync(499);
    expect(SessionContext.instances).toHaveLength(1);
    await jest.advanceTimersByTimeAsync(1);
    expect(SessionContext.instances).toHaveLength(2);
  });
});
