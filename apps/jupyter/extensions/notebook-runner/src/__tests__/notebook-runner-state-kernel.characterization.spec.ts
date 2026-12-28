import { OtterKernelPreparationError } from "../errors/otter-errors";
import { installOtter } from "../packages";
import { NotebookRunnerState } from "../notebook-runner-state";
import { expectError } from "./helpers/common";
import { createMockKernel, flushMacrotask } from "./helpers/kernel";
import { createDeferred, expectPending, track } from "./helpers/kernel-setup";
import { createState } from "./helpers/runner-state";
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
const installFailure = new Error("no matching distribution");

interface Up {
  state: NotebookRunnerState;
  context: MockSessionContext;
  kernel: IKernelConnection;
}

const stateUp = async (): Promise<Up> => {
  const state = createState();
  const kernel = await state.getOtterKernel();

  return { state, context: SessionContext.instances[0], kernel };
};

const replaceKernel = (
  context: MockSessionContext,
  replacement: IKernelConnection,
): void => {
  context.session = { kernel: replacement };
  context.signalKernel();
};

const withRejectedInfo = (reason: Error): IKernelConnection => {
  const info = Promise.reject(reason);
  info.catch(() => {});

  return Object.assign(createMockKernel("broken"), { info });
};

beforeEach(() => {
  SessionContext.reset();
  mockedInstallOtter.mockReset().mockResolvedValue(undefined);
  jest.spyOn(console, "debug").mockImplementation(() => {});
  jest.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe("NotebookRunnerState restart", () => {
  it("should restart the session once and settle when the restart does", async () => {
    const { state } = await stateUp();
    const restart = createDeferred();
    const restartKernel = jest
      .spyOn(SessionContext.prototype, "restartKernel")
      .mockReturnValue(restart.promise);

    const restarting = track(state.restartOtterKernel());
    await flushMacrotask();
    expectPending(restarting);
    restart.resolve();
    await flushMacrotask();

    expect(restarting.resolved).toHaveBeenCalled();
    expect(restartKernel).toHaveBeenCalledTimes(1);
  });

  it("should pass a failed restart on unwrapped", async () => {
    const { state } = await stateUp();
    const refused = new Error("restart refused");
    jest
      .spyOn(SessionContext.prototype, "restartKernel")
      .mockRejectedValue(refused);

    await expect(state.restartOtterKernel()).rejects.toBe(refused);
  });

  it("should withhold the kernel until a restart has prepared it again", async () => {
    const { state, kernel } = await stateUp();
    const install = createDeferred();
    mockedInstallOtter.mockReturnValueOnce(install.promise);

    const restarting = state.restartOtterKernel();
    const asked = track(state.getOtterKernel().then(() => {}));
    await restarting;
    await flushMacrotask();
    expectPending(asked);
    install.resolve();
    await flushMacrotask();

    expect(asked.resolved).toHaveBeenCalled();
    expect(mockedInstallOtter).toHaveBeenCalledTimes(2);
    expect(kernel.registerCommTarget).toHaveBeenCalledTimes(2);
  });

  it("should withhold a kernel that restarts on its own until it is prepared", async () => {
    const { state, context, kernel } = await stateUp();

    context.statusChanged.emit("autorestarting");
    const asked = state.getOtterKernel();
    const outcome = track(asked.then(() => {}));
    await flushMacrotask();
    expectPending(outcome);
    context.signalKernel();

    await expect(asked).resolves.toBe(kernel);
    expect(mockedInstallOtter).toHaveBeenCalledTimes(2);
  });
});

describe("NotebookRunnerState replaced kernel", () => {
  it("should hand out the replacement with the comm target on it", async () => {
    const { state, context } = await stateUp();
    const replacement = createMockKernel("replacement");

    replaceKernel(context, replacement);

    await expect(state.getOtterKernel()).resolves.toBe(replacement);
    expect(replacement.registerCommTarget).toHaveBeenCalledWith(
      "notebook-runner",
      expect.any(Function),
    );
  });

  it("should not retry or dispose if the replacement cannot be prepared", async () => {
    const { state, context } = await stateUp();
    mockedInstallOtter.mockRejectedValue(installFailure);

    replaceKernel(context, createMockKernel("replacement"));
    await flushMacrotask();
    const error = await expectError(
      () => state.getOtterKernel(),
      OtterKernelPreparationError,
    );

    expect(error.cause).toBe(installFailure);
    expect(error.attempts).toBe(1);
    expect(context.isDisposed).toBe(false);
    expect(SessionContext.instances).toHaveLength(1);
  });

  // Known bug: getOtterKernel is documented to reject with an
  // OtterKernelPreparationError, a rejected kernel info is passed on as it is.
  // The inner assertion is the correct behavior; this test fails once it holds.
  it("should reject with a preparation error if the replacement's info is rejected (known bug)", async () => {
    const { state, context } = await stateUp();
    const infoFailure = new Error("kernel died");

    replaceKernel(context, withRejectedInfo(infoFailure));
    await flushMacrotask();
    const error: unknown = await state.getOtterKernel().catch((e) => e);

    // control: the replacement was refused and never set up
    expect(mockedInstallOtter).toHaveBeenCalledTimes(1);
    expect(error).toBeInstanceOf(Error);
    expect(() =>
      expect(error).toBeInstanceOf(OtterKernelPreparationError),
    ).toThrow();
  });
});

describe("NotebookRunnerState session without a kernel", () => {
  it("should start a kernel and hand it out once it is prepared", async () => {
    const { state, context } = await stateUp();
    const startKernel = jest.spyOn(SessionContext.prototype, "startKernel");
    const install = createDeferred();
    mockedInstallOtter.mockReturnValueOnce(install.promise);
    context.session = null;

    const asked = state.getOtterKernel();
    const outcome = track(asked.then(() => {}));
    await flushMacrotask();
    expectPending(outcome);
    install.resolve();
    const kernel = await asked;

    expect(startKernel).toHaveBeenCalledTimes(1);
    expect(kernel.id).toBe("started");
  });

  // Quirk, to be decided: nothing limits how often a kernel is started.
  it("should ask again right away until a start yields a kernel", async () => {
    const { state, context } = await stateUp();
    const replacement = createMockKernel("third");
    const startKernel = jest
      .spyOn(SessionContext.prototype, "startKernel")
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce(undefined)
      .mockImplementationOnce(async () => replaceKernel(context, replacement));
    context.session = null;

    await expect(state.getOtterKernel()).resolves.toBe(replacement);
    expect(startKernel).toHaveBeenCalledTimes(3);
  });

  // Quirk, to be decided: the error is not an OtterKernelPreparationError.
  it("should pass on the error of a kernel that cannot be started", async () => {
    const { state, context } = await stateUp();
    const refused = new Error("start refused");
    jest
      .spyOn(SessionContext.prototype, "startKernel")
      .mockRejectedValue(refused);
    context.session = null;

    await expect(state.getOtterKernel()).rejects.toBe(refused);
  });
});
