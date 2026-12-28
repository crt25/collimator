import { NotebookRunnerState } from "../notebook-runner-state";
import { createMockKernel, flushMacrotask } from "./helpers/kernel";
import { createDeferred, expectPending, track } from "./helpers/kernel-setup";
import {
  commMessage,
  createApp,
  createState,
  openComm,
  OpenedComm,
} from "./helpers/runner-state";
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

interface Up extends OpenedComm {
  state: NotebookRunnerState;
  kernel: IKernelConnection;
}

const stateUp = async (): Promise<Up> => {
  const state = createState();
  const kernel = await state.getOtterKernel();

  return { state, kernel, ...openComm(kernel) };
};

const message = commMessage({ results: "x" });

beforeEach(() => {
  SessionContext.reset();
  jest.spyOn(console, "debug").mockImplementation(() => {});
  jest.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe("NotebookRunnerState comm listeners", () => {
  it("should register the target before it runs any Python", async () => {
    const kernel = createMockKernel("watched");
    SessionContext.createKernel = (): IKernelConnection => kernel;

    await createState().getOtterKernel();

    expect(kernel.registerCommTarget).toHaveBeenCalledWith(
      "notebook-runner",
      expect.any(Function),
    );
    expect(
      jest.mocked(kernel.registerCommTarget).mock.invocationCallOrder[0],
    ).toBeLessThan(
      jest.mocked(kernel.requestExecute).mock.invocationCallOrder[0],
    );
  });

  it("should give every listener the comm and the message", async () => {
    const { state, comm, deliver } = await stateUp();
    const first = jest.fn();
    const second = jest.fn();
    state.addCommListener(first);
    state.addCommListener(second);

    await deliver(message);

    expect(first.mock.calls).toEqual([[comm, message]]);
    expect(second.mock.calls).toEqual([[comm, message]]);
    expect(first.mock.calls[0][0]).toBe(comm);
  });

  it("should finish a delivery only after the asynchronous listeners", async () => {
    const { state, deliver } = await stateUp();
    const work = createDeferred();
    state.addCommListener(() => work.promise);

    const delivery = track(deliver(message));
    await flushMacrotask();
    expectPending(delivery);
    work.resolve();
    await flushMacrotask();

    expect(delivery.resolved).toHaveBeenCalled();
  });

  it("should call only the listeners that were not removed", async () => {
    const { state, deliver } = await stateUp();
    const removed = jest.fn();
    const kept = jest.fn();
    state.addCommListener(removed);
    state.addCommListener(kept);

    state.removeCommListener(removed);
    state.removeCommListener(jest.fn());
    await deliver(message);

    expect(removed).not.toHaveBeenCalled();
    expect(kept).toHaveBeenCalledTimes(1);
  });

  it("should call a listener once per addition and drop all of them on removal", async () => {
    const { state, deliver } = await stateUp();
    const listener = jest.fn();
    state.addCommListener(listener);
    state.addCommListener(listener);

    await deliver(message);
    expect(listener).toHaveBeenCalledTimes(2);
    state.removeCommListener(listener);
    await deliver(message);

    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("should accept a message when nothing listens", async () => {
    const { deliver } = await stateUp();

    await expect(deliver(message)).resolves.toBeUndefined();
  });

  it("should reject a delivery whose listener rejects, after calling the others", async () => {
    const { state, deliver } = await stateUp();
    const broken = new Error("listener rejected");
    const next = jest.fn();
    state.addCommListener(() => Promise.reject(broken));
    state.addCommListener(next);

    await expect(deliver(message)).rejects.toBe(broken);
    expect(next).toHaveBeenCalledTimes(1);
  });

  // Known bug: every registered listener is to be called for a message, one that
  // throws right away keeps the later ones from it. The inner assertion is the
  // correct behavior; this test fails once the bug is fixed.
  it("should call the other listeners if one throws synchronously (known bug)", async () => {
    const { state, deliver } = await stateUp();
    const broken = new Error("listener threw");
    const next = jest.fn();
    state.addCommListener(() => {
      throw broken;
    });
    state.addCommListener(next);

    // control: the delivery fails with the listener's error
    await expect(deliver(message)).rejects.toBe(broken);
    expect(() => expect(next).toHaveBeenCalled()).toThrow();
  });

  it.each(["restart", "replacement"])(
    "should keep the listeners across a kernel %s",
    async (change) => {
      const { state, kernel } = await stateUp();
      const listener = jest.fn();
      state.addCommListener(listener);

      let current = kernel;
      if (change === "restart") {
        await state.restartOtterKernel();
      } else {
        current = createMockKernel("replacement");
        SessionContext.instances[0].session = { kernel: current };
        SessionContext.instances[0].signalKernel();
      }
      await state.getOtterKernel();
      await openComm(current).deliver(message);

      expect(current.registerCommTarget).toHaveBeenCalledTimes(
        change === "restart" ? 2 : 1,
      );
      expect(listener).toHaveBeenCalledTimes(1);
    },
  );
});

describe("NotebookRunnerState construction", () => {
  it("should not allow the next notebook in parallel by default", () => {
    expect(createState().allowNextNotebookInParallel).toBe(false);
  });

  it("should take over and let callers change the parallel flag", () => {
    const state = new NotebookRunnerState(
      createApp(),
      {} as ConstructorParameters<typeof NotebookRunnerState>[1],
      {} as ConstructorParameters<typeof NotebookRunnerState>[2],
      true,
    );
    expect(state.allowNextNotebookInParallel).toBe(true);

    state.allowNextNotebookInParallel = false;

    expect(state.allowNextNotebookInParallel).toBe(false);
  });
});
