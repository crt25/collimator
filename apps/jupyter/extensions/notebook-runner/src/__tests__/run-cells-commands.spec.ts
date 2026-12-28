import {
  INotebookTracker,
  NotebookActions,
  NotebookPanel,
} from "@jupyterlab/notebook";
import {
  CommandType,
  executeRunNotebookCommand,
  runAllCellsCommand,
  runAssignCommand,
  runGradingCommand,
  runUntilCellCommand,
} from "../command";
import { registerCommands } from "../commands";
import { registerAssignCommand } from "../commands/assign";
import { registerGradeCommand } from "../commands/grade";
import { registerRunAllCellsCommand } from "../commands/run-all-cells";
import { registerRunUntilCellCommand } from "../commands/run-until-cell";
import { waitForPackagesOrNotify } from "../commands/wait-for-packages";
import { NoKernelError, PythonExecutionError } from "../errors/kernel-errors";
import {
  resetKernelPreparation,
  setKernelIsPrepared,
} from "../kernel/kernel-preparation";
import { waitForKernelSpecs } from "../kernel/wait-for-kernel-specs";
import { NotebookRunnerState } from "../notebook-runner-state";
import { waitForPackagesReady } from "../packages";
import {
  createMockKernel,
  executedCode,
  flushMacrotask,
} from "./helpers/kernel";
import { expectError } from "./helpers/common";
import type { IKernelConnection } from "@jupyterlab/services/lib/kernel/kernel";
import type { ContentsManager } from "@jupyterlab/services";
import type { IDocumentManager } from "@jupyterlab/docmanager";
import type { JupyterFrontEnd } from "@jupyterlab/application";

jest.mock("@jupyterlab/notebook", () => ({
  NotebookActions: { runAll: jest.fn(), runCells: jest.fn() },
}));
jest.mock("../iframe-rpc/src", () => ({
  ToastType: { Success: "success", Error: "error", Info: "info" },
  Language: { en: "en", fr: "fr" },
}));
jest.mock("../packages", () => ({ waitForPackagesReady: jest.fn() }));
jest.mock("../kernel/wait-for-kernel-specs", () => ({
  waitForKernelSpecs: jest.fn(),
}));
jest.mock("../notebook-runner-state", () => ({
  NotebookRunnerState: jest.fn(),
}));
jest.mock("../commands/assign", () => ({ registerAssignCommand: jest.fn() }));
jest.mock("../commands/grade", () => ({ registerGradeCommand: jest.fn() }));

const notebookPath = "/student/task.ipynb";
const resultsPath = "/results.pkl";

const packageFailureToast = {
  title: "Package Installation Failed",
  message:
    "Cannot run cells because package installation failed. Please reload the page and try again.",
  type: "error",
};

const cellGoneToast = {
  title: "No Cells Run",
  message: "The selected cell no longer exists, so no cells were run.",
  type: "error",
};

const runAll = jest.mocked(NotebookActions.runAll);
const runCells = jest.mocked(NotebookActions.runCells);
const packagesReady = jest.mocked(waitForPackagesReady);
const kernelSpecs = jest.mocked(waitForKernelSpecs);

let warn: jest.SpyInstance;
let error: jest.SpyInstance;

beforeEach(() => {
  jest.clearAllMocks();
  runAll.mockReset().mockResolvedValue(true);
  runCells.mockReset().mockResolvedValue(true);
  packagesReady.mockReset().mockResolvedValue(undefined);
  kernelSpecs.mockReset().mockResolvedValue(undefined);
  warn = jest.spyOn(console, "warn").mockImplementation(() => {});
  error = jest.spyOn(console, "error").mockImplementation(() => {});
  jest.spyOn(console, "debug").mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
});

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason: unknown) => void;
}

const deferred = <T = void>(): Deferred<T> => {
  let resolve: (value: T) => void = () => {};
  let reject: (reason: unknown) => void = () => {};
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });

  return { promise, resolve, reject };
};

/**
 * Records whether a promise has resolved and with what.
 */
const track = <T>(
  promise: Promise<T>,
): { done: boolean; value: T | undefined } => {
  const result: { done: boolean; value: T | undefined } = {
    done: false,
    value: undefined,
  };
  void promise.then((value) => {
    result.done = true;
    result.value = value;
  });

  return result;
};

interface FakeCell {
  model: { id: string };
}

const createCell = (id: string): FakeCell => ({ model: { id } });

interface FakePanel {
  context: { ready: Promise<void>; path: string; sessionContext: object };
  sessionContext: {
    ready: Promise<void>;
    session: { kernel: IKernelConnection } | null;
  };
  content: { activeCell: FakeCell | null; widgets: FakeCell[] };
}

/**
 * A panel with three cells, the second one selected, whose kernel is prepared
 * unless stated otherwise.
 */
const createPanel = (
  preparation: "prepared" | "pending" | "failed" = "prepared",
): {
  panel: NotebookPanel;
  fake: FakePanel;
  kernel: IKernelConnection;
  cells: FakeCell[];
} => {
  const kernel = createMockKernel();

  if (preparation === "prepared") {
    setKernelIsPrepared(kernel);
  } else if (preparation === "failed") {
    setKernelIsPrepared(kernel, false, new Error("installation broke"));
  }

  const cells = [createCell("c1"), createCell("c2"), createCell("c3")];
  const fake: FakePanel = {
    context: {
      ready: Promise.resolve(),
      path: "student/task.ipynb",
      sessionContext: { name: "context session" },
    },
    sessionContext: { ready: Promise.resolve(), session: { kernel } },
    content: { activeCell: cells[1], widgets: [...cells] },
  };

  return { panel: fake as unknown as NotebookPanel, fake, kernel, cells };
};

const createSendRequest = (): jest.Mock => jest.fn(() => Promise.resolve());

interface CommandOptions {
  iconClass?: string;
  caption?: string;
  execute: () => Promise<unknown>;
}

const createApp = (): {
  app: JupyterFrontEnd;
  addCommand: jest.Mock;
  activateById: jest.Mock;
  kernelspecs: object;
  command: (id: string) => CommandOptions;
} => {
  const addCommand = jest.fn();
  const activateById = jest.fn();
  const kernelspecs = {};
  const app = {
    commands: { addCommand },
    shell: { activateById },
    serviceManager: { kernelspecs },
  } as unknown as JupyterFrontEnd;

  return {
    app,
    addCommand,
    activateById,
    kernelspecs,
    command: (id): CommandOptions => {
      const call = addCommand.mock.calls.find(([name]) => name === id);

      if (!call) {
        throw new Error(`Command ${id} was not registered`);
      }

      return call[1] as CommandOptions;
    },
  };
};

const createTracker = (
  currentWidget: NotebookPanel | null,
): { currentWidget: NotebookPanel | null } => ({ currentWidget });

const asTracker = (tracker: {
  currentWidget: NotebookPanel | null;
}): INotebookTracker => tracker as unknown as INotebookTracker;

/**
 * Registers both cell commands for a tracker with the given current notebook.
 */
const registerCellCommands = (
  currentWidget: NotebookPanel | null,
): {
  tracker: { currentWidget: NotebookPanel | null };
  sendRequest: jest.Mock;
  runAllCommand: CommandOptions;
  runUntilCommand: CommandOptions;
} => {
  const { app, command } = createApp();
  const tracker = createTracker(currentWidget);
  const sendRequest = createSendRequest();

  registerRunAllCellsCommand(
    {} as NotebookRunnerState,
    app,
    asTracker(tracker),
    sendRequest,
  );
  registerRunUntilCellCommand(app, asTracker(tracker), sendRequest);

  return {
    tracker,
    sendRequest,
    runAllCommand: command(runAllCellsCommand),
    runUntilCommand: command(runUntilCellCommand),
  };
};

describe("command identifiers", () => {
  it("should expose the ids and the command type used by the callers", () => {
    expect([
      runAssignCommand,
      runGradingCommand,
      runAllCellsCommand,
      runUntilCellCommand,
    ]).toEqual([
      "notebook-runner:run-assign",
      "notebook-runner:run-grading",
      "notebook-runner:run-all-cells",
      "notebook-runner:run-until-cell",
    ]);
    expect(CommandType.RunNotebook).toBe("run_notebook");
  });
});

describe("registerCommands", () => {
  it("should register all commands with one shared runner state", () => {
    const { app, addCommand } = createApp();
    const tracker = asTracker(createTracker(null));
    const contentsManager = {} as ContentsManager;
    const documentManager = {} as IDocumentManager;

    registerCommands(
      app,
      tracker,
      contentsManager,
      documentManager,
      createSendRequest(),
    );

    const stateClass = jest.mocked(NotebookRunnerState);
    expect(stateClass).toHaveBeenCalledTimes(1);
    expect(stateClass).toHaveBeenCalledWith(app, documentManager, tracker);
    const state = stateClass.mock.instances[0];
    const assignArgs = jest.mocked(registerAssignCommand).mock.calls[0];
    const gradeArgs = jest.mocked(registerGradeCommand).mock.calls[0];
    expect(assignArgs).toHaveLength(4);
    expect(assignArgs[0]).toBe(state);
    expect(assignArgs[1]).toBe(app);
    expect(assignArgs[2]).toBe(tracker);
    expect(assignArgs[3]).toBe(contentsManager);
    expect(gradeArgs).toHaveLength(5);
    expect(gradeArgs[0]).toBe(state);
    expect(gradeArgs[1]).toBe(app);
    expect(gradeArgs[2]).toBe(tracker);
    expect(gradeArgs[3]).toBe(contentsManager);
    expect(gradeArgs[4]).toBe(documentManager);
    expect(addCommand.mock.calls.map(([id]) => id)).toEqual([
      "notebook-runner:run-all-cells",
      "notebook-runner:run-until-cell",
    ]);
  });
});

describe("run-all-cells command", () => {
  it("should be registered with its icon without running anything", () => {
    const { panel } = createPanel();

    const { runAllCommand } = registerCellCommands(panel);

    expect(runAllCommand.iconClass).toBe("fa fa-play-circle");
    expect(runAll).not.toHaveBeenCalled();
  });

  it("should run every cell of the current notebook", async () => {
    const { panel, fake } = createPanel();
    const { runAllCommand } = registerCellCommands(panel);

    await runAllCommand.execute();

    expect(runAll).toHaveBeenCalledTimes(1);
    expect(runAll.mock.calls[0]).toHaveLength(2);
    expect(runAll.mock.calls[0][0]).toBe(fake.content);
    expect(runAll.mock.calls[0][1]).toBe(fake.context.sessionContext);
  });

  it("should only warn when there is no notebook", async () => {
    const { runAllCommand, sendRequest } = registerCellCommands(null);

    await runAllCommand.execute();

    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("No active notebook to run cells in."),
    );
    expect(runAll).not.toHaveBeenCalled();
    expect(sendRequest).not.toHaveBeenCalled();
  });

  it("should wait for the packages before running", async () => {
    const packages = deferred();
    packagesReady.mockReturnValue(packages.promise);
    const { panel } = createPanel();
    const { runAllCommand } = registerCellCommands(panel);

    const run = runAllCommand.execute();
    await flushMacrotask();
    expect(runAll).not.toHaveBeenCalled();

    packages.resolve();
    await run;
    expect(runAll).toHaveBeenCalledTimes(1);
  });

  it("should run nothing when the kernel could not be prepared", async () => {
    const { panel } = createPanel("failed");
    const { runAllCommand, sendRequest } = registerCellCommands(panel);

    await expect(runAllCommand.execute()).resolves.toBeUndefined();

    expect(runAll).not.toHaveBeenCalled();
    expect(sendRequest.mock.calls).toEqual([
      ["postMessage", packageFailureToast],
    ]);
  });

  it("should pass a failure of the run on to the caller", async () => {
    const failure = new Error("run failed");
    runAll.mockRejectedValue(failure);
    const { panel } = createPanel();
    const { runAllCommand } = registerCellCommands(panel);

    await expect(runAllCommand.execute()).rejects.toBe(failure);
  });
});

describe("waitForPackagesOrNotify", () => {
  it("should allow the run of a notebook with a prepared kernel", async () => {
    const { panel } = createPanel();
    const sendRequest = createSendRequest();

    await expect(waitForPackagesOrNotify(panel, sendRequest)).resolves.toBe(
      true,
    );
    expect(sendRequest).not.toHaveBeenCalled();
  });

  it("should ignore that the first setup failed", async () => {
    packagesReady.mockRejectedValue(new Error("first setup failed"));
    const { panel } = createPanel();
    const sendRequest = createSendRequest();

    await expect(waitForPackagesOrNotify(panel, sendRequest)).resolves.toBe(
      true,
    );
    expect(sendRequest).not.toHaveBeenCalled();
  });

  it("should only look at the kernel once the first setup has settled", async () => {
    const packages = deferred();
    packagesReady.mockReturnValue(packages.promise);
    const { panel, fake } = createPanel("prepared");
    const sendRequest = createSendRequest();

    const result = track(waitForPackagesOrNotify(panel, sendRequest));
    await flushMacrotask();
    expect(result.done).toBe(false);

    const replacement = createMockKernel("replacement");
    setKernelIsPrepared(replacement, false, new Error("broken"));
    fake.sessionContext.session = { kernel: replacement };
    packages.resolve();
    await flushMacrotask();

    expect(result).toEqual({ done: true, value: false });
  });

  it("should await the notebook context and then the session", async () => {
    const contextReady = deferred();
    const sessionReady = deferred();
    const { panel, fake, kernel } = createPanel();
    fake.context.ready = contextReady.promise;
    fake.sessionContext.ready = sessionReady.promise;
    fake.sessionContext.session = null;
    const sendRequest = createSendRequest();

    const result = track(waitForPackagesOrNotify(panel, sendRequest));
    await flushMacrotask();
    expect(result.done).toBe(false);

    contextReady.resolve();
    await flushMacrotask();
    expect(result.done).toBe(false);

    fake.sessionContext.session = { kernel };
    sessionReady.resolve();
    await flushMacrotask();

    expect(result).toEqual({ done: true, value: true });
    expect(sendRequest).not.toHaveBeenCalled();
  });

  it("should wait for a kernel that is still being prepared", async () => {
    const { panel, kernel } = createPanel("pending");

    const result = track(waitForPackagesOrNotify(panel, createSendRequest()));
    await flushMacrotask();
    expect(result.done).toBe(false);

    setKernelIsPrepared(kernel);
    await flushMacrotask();

    expect(result).toEqual({ done: true, value: true });
  });

  it("should refuse and report a notebook without a kernel", async () => {
    const { panel, fake } = createPanel();
    fake.sessionContext.session = null;
    const sendRequest = createSendRequest();

    await expect(waitForPackagesOrNotify(panel, sendRequest)).resolves.toBe(
      false,
    );

    const logged = error.mock.calls[0][1] as NoKernelError;
    expect(logged).toBeInstanceOf(NoKernelError);
    expect(logged.notebookPath).toBe("student/task.ipynb");
    expect(sendRequest).toHaveBeenCalledTimes(1);
    expect(sendRequest).toHaveBeenCalledWith(
      "postMessage",
      expect.objectContaining({ type: "error" }),
    );
  });

  it("should blame the package installation for a missing kernel (quirk)", async () => {
    const { panel, fake } = createPanel();
    fake.sessionContext.session = null;
    const sendRequest = createSendRequest();

    await waitForPackagesOrNotify(panel, sendRequest);

    expect(sendRequest.mock.calls).toEqual([
      ["postMessage", packageFailureToast],
    ]);
  });

  it("should report a failed kernel preparation", async () => {
    const reason = new Error("installation broke");
    const { panel, kernel } = createPanel("pending");
    setKernelIsPrepared(kernel, false, reason);
    const sendRequest = createSendRequest();

    await expect(waitForPackagesOrNotify(panel, sendRequest)).resolves.toBe(
      false,
    );

    expect(sendRequest.mock.calls).toEqual([
      ["postMessage", packageFailureToast],
    ]);
    expect(error).toHaveBeenCalledWith(
      expect.stringContaining("package installation failed"),
      reason,
    );
  });

  it("should refuse and report a notebook that fails to load", async () => {
    const reason = new Error("load failed");
    const { panel, fake } = createPanel();
    const contextReady = deferred();
    fake.context.ready = contextReady.promise;
    contextReady.reject(reason);
    const sendRequest = createSendRequest();

    await expect(waitForPackagesOrNotify(panel, sendRequest)).resolves.toBe(
      false,
    );

    expect(error).toHaveBeenCalledWith(expect.any(String), reason);
    expect(sendRequest).toHaveBeenCalledTimes(1);
    expect(sendRequest).toHaveBeenCalledWith(
      "postMessage",
      expect.objectContaining({ type: "error" }),
    );
  });

  it("should blame the package installation for a notebook that fails to load (quirk)", async () => {
    const { panel, fake } = createPanel();
    const contextReady = deferred();
    fake.context.ready = contextReady.promise;
    contextReady.reject(new Error("load failed"));
    const sendRequest = createSendRequest();

    await waitForPackagesOrNotify(panel, sendRequest);

    expect(sendRequest.mock.calls).toEqual([
      ["postMessage", packageFailureToast],
    ]);
  });

  it("should still resolve false when the toast cannot be sent", async () => {
    const { panel } = createPanel("failed");
    const sendRequest = jest.fn(() => Promise.reject(new Error("no parent")));

    await expect(waitForPackagesOrNotify(panel, sendRequest)).resolves.toBe(
      false,
    );

    expect(error).toHaveBeenCalledTimes(2);
    expect(error.mock.calls[1][0]).toContain(
      "Failed to show error notification:",
    );
  });

  it("should silently drop a second run while one is waiting", async () => {
    const { panel, kernel } = createPanel("pending");
    const sendRequest = createSendRequest();

    const first = track(waitForPackagesOrNotify(panel, sendRequest));
    const second = track(waitForPackagesOrNotify(panel, sendRequest));
    await flushMacrotask();

    expect(second).toEqual({ done: true, value: false });
    expect(first.done).toBe(false);
    expect(sendRequest).not.toHaveBeenCalled();

    setKernelIsPrepared(kernel);
    await flushMacrotask();
    expect(first).toEqual({ done: true, value: true });
  });

  it("should not let a waiting notebook block another one", async () => {
    const a = createPanel("pending");
    const b = createPanel();

    const first = track(waitForPackagesOrNotify(a.panel, createSendRequest()));

    await expect(
      waitForPackagesOrNotify(b.panel, createSendRequest()),
    ).resolves.toBe(true);
    expect(first.done).toBe(false);

    setKernelIsPrepared(a.kernel);
    await flushMacrotask();
    expect(first).toEqual({ done: true, value: true });
  });

  it("should allow the same notebook to be run again after a success", async () => {
    const { panel } = createPanel();

    await expect(
      waitForPackagesOrNotify(panel, createSendRequest()),
    ).resolves.toBe(true);
    await expect(
      waitForPackagesOrNotify(panel, createSendRequest()),
    ).resolves.toBe(true);
  });

  it("should allow the same notebook to be tried again after a failure", async () => {
    const { panel, kernel } = createPanel("failed");

    await expect(
      waitForPackagesOrNotify(panel, createSendRequest()),
    ).resolves.toBe(false);

    resetKernelPreparation(kernel);
    setKernelIsPrepared(kernel);

    await expect(
      waitForPackagesOrNotify(panel, createSendRequest()),
    ).resolves.toBe(true);
  });

  it("should be shared between run-all and run-until", async () => {
    const { panel, kernel } = createPanel("pending");
    const { runAllCommand, runUntilCommand, sendRequest } =
      registerCellCommands(panel);

    const all = runAllCommand.execute();
    const until = track(runUntilCommand.execute());
    await flushMacrotask();
    expect(until.done).toBe(true);

    setKernelIsPrepared(kernel);
    await all;

    expect(runAll).toHaveBeenCalledTimes(1);
    expect(runCells).not.toHaveBeenCalled();
    expect(sendRequest).not.toHaveBeenCalled();
  });
});

describe("run-until-cell command", () => {
  it("should be registered with its icon and caption", () => {
    const { runUntilCommand } = registerCellCommands(null);

    expect(runUntilCommand.iconClass).toBe("fa fa-step-forward");
    expect(runUntilCommand.caption).toBe(
      "Run all cells up to and including the selected one",
    );
  });

  it("should run the cells up to and including the selected one", async () => {
    const { panel, fake, cells } = createPanel();
    const { runUntilCommand } = registerCellCommands(panel);

    await runUntilCommand.execute();

    expect(runCells).toHaveBeenCalledTimes(1);
    const [notebook, run, sessionContext] = runCells.mock.calls[0];
    expect(notebook).toBe(fake.content);
    expect(run).toEqual([cells[0], cells[1]]);
    expect(sessionContext).toBe(fake.context.sessionContext);
    expect(runAll).not.toHaveBeenCalled();
  });

  it("should run just the first cell when it is selected", async () => {
    const { panel, fake, cells } = createPanel();
    fake.content.activeCell = cells[0];
    const { runUntilCommand, sendRequest } = registerCellCommands(panel);

    await runUntilCommand.execute();

    expect(runCells.mock.calls[0][1]).toEqual([cells[0]]);
    expect(sendRequest).not.toHaveBeenCalled();
  });

  it("should only warn when there is no notebook", async () => {
    const { runUntilCommand, sendRequest } = registerCellCommands(null);

    await runUntilCommand.execute();

    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("No selected cell to run until."),
    );
    expect(packagesReady).not.toHaveBeenCalled();
    expect(runCells).not.toHaveBeenCalled();
    expect(sendRequest).not.toHaveBeenCalled();
  });

  it("should only warn when no cell is selected", async () => {
    const { panel, fake } = createPanel();
    fake.content.activeCell = null;
    const { runUntilCommand, sendRequest } = registerCellCommands(panel);

    await runUntilCommand.execute();

    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("No selected cell to run until."),
    );
    expect(packagesReady).not.toHaveBeenCalled();
    expect(runCells).not.toHaveBeenCalled();
    expect(sendRequest).not.toHaveBeenCalled();
  });

  it("should keep the target when the selection changes during the wait", async () => {
    const { panel, fake, kernel, cells } = createPanel("pending");
    const { runUntilCommand } = registerCellCommands(panel);

    const run = runUntilCommand.execute();
    await flushMacrotask();
    fake.content.activeCell = cells[2];
    setKernelIsPrepared(kernel);
    await run;

    expect(runCells.mock.calls[0][1]).toEqual([cells[0], cells[1]]);
  });

  it("should follow the selected cell when it is moved during the wait", async () => {
    const { panel, fake, kernel, cells } = createPanel("pending");
    const { runUntilCommand } = registerCellCommands(panel);

    const run = runUntilCommand.execute();
    await flushMacrotask();
    const moved = createCell("c2");
    fake.content.widgets = [cells[0], cells[2], moved];
    setKernelIsPrepared(kernel);
    await run;

    expect(runCells).toHaveBeenCalledTimes(1);
    const ran = runCells.mock.calls[0][1];
    expect(ran).toHaveLength(3);
    expect(ran[2]).toBe(moved);
  });

  it("should run nothing and say so when the selected cell was deleted", async () => {
    const { panel, fake, kernel, cells } = createPanel("pending");
    const { runUntilCommand, sendRequest } = registerCellCommands(panel);

    const run = runUntilCommand.execute();
    await flushMacrotask();
    fake.content.widgets = [cells[0], cells[2]];
    setKernelIsPrepared(kernel);
    await run;

    expect(runCells).not.toHaveBeenCalled();
    expect(sendRequest.mock.calls).toEqual([["postMessage", cellGoneToast]]);
  });

  it("should resolve when the deleted-cell toast cannot be sent", async () => {
    const { panel, fake, kernel } = createPanel("pending");
    const { runUntilCommand, sendRequest } = registerCellCommands(panel);
    sendRequest.mockRejectedValue(new Error("no parent"));

    const run = runUntilCommand.execute();
    await flushMacrotask();
    fake.content.widgets = [];
    setKernelIsPrepared(kernel);

    await expect(run).resolves.toBeUndefined();
    expect(sendRequest).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalledWith(
      expect.stringContaining("Failed to show error notification:"),
      expect.objectContaining({
        message: "Failed to send message: no parent",
      }),
    );
  });

  it("should run nothing when the packages failed", async () => {
    const { panel } = createPanel("failed");
    const { runUntilCommand, sendRequest } = registerCellCommands(panel);

    await runUntilCommand.execute();

    expect(runCells).not.toHaveBeenCalled();
    expect(sendRequest.mock.calls).toEqual([
      ["postMessage", packageFailureToast],
    ]);
  });

  it("should pass a failure of the run on to the caller", async () => {
    const failure = new Error("run failed");
    runCells.mockRejectedValue(failure);
    const { panel } = createPanel();
    const { runUntilCommand } = registerCellCommands(panel);

    await expect(runUntilCommand.execute()).rejects.toBe(failure);
  });
});

describe("the notebook the cell commands act on", () => {
  it("should be the one that is current when the command runs", async () => {
    const { panel, fake } = createPanel();
    const { tracker, runAllCommand, runUntilCommand } =
      registerCellCommands(null);
    tracker.currentWidget = panel;

    await runAllCommand.execute();
    await runUntilCommand.execute();

    expect(runAll.mock.calls[0][0]).toBe(fake.content);
    expect(runCells.mock.calls[0][0]).toBe(fake.content);
  });

  it.each(["runAllCommand", "runUntilCommand"] as const)(
    "should not change when another notebook is opened during the wait of %s",
    async (name) => {
      const first = createPanel("pending");
      const second = createPanel();
      const commands = registerCellCommands(first.panel);

      const run = commands[name].execute();
      await flushMacrotask();
      commands.tracker.currentWidget = second.panel;
      setKernelIsPrepared(first.kernel);
      await run;

      const action = name === "runAllCommand" ? runAll : runCells;
      expect(action).toHaveBeenCalledTimes(1);
      expect(action.mock.calls[0][0]).toBe(first.fake.content);
    },
  );
});

interface RunSetup {
  activateById: jest.Mock;
  kernelspecs: object;
  newPanel: {
    hide: jest.Mock;
    content: object;
    context: {
      ready: Promise<void>;
      save: jest.Mock;
      sessionContext: object;
    };
    sessionContext: { ready: Promise<void>; changeKernel: jest.Mock };
    close: jest.Mock;
  };
  state: {
    allowNextNotebookInParallel: boolean;
    getOtterKernel: jest.Mock;
  };
  otterKernel: IKernelConnection;
  notebook: object;
  contentsManager: { get: jest.Mock };
  documentManager: { open: jest.Mock };
  parallelAtOpen: () => boolean | undefined;
  dispose: () => void;
  run: () => Promise<void>;
}

describe("executeRunNotebookCommand", () => {
  const createRun = (
    options: { previousPanel?: NotebookPanel | null; path?: string } = {},
  ): RunSetup => {
    const { app, activateById, kernelspecs } = createApp();
    const contextReady = Promise.resolve();
    let disposedSlot: (() => void) | undefined;
    const newPanel = {
      id: "run-panel",
      title: { label: "task.ipynb" },
      hide: jest.fn(),
      content: { name: "run content" },
      context: {
        ready: contextReady,
        save: jest.fn(() => Promise.resolve()),
        sessionContext: { name: "run session context" },
      },
      sessionContext: {
        ready: Promise.resolve(),
        changeKernel: jest.fn(() => Promise.resolve()),
      },
      disposed: {
        connect: jest.fn((slot: () => void) => {
          disposedSlot = slot;
        }),
      },
      close: jest.fn(() => {
        disposedSlot?.();
      }),
    };
    const state = {
      allowNextNotebookInParallel: false,
      getOtterKernel: jest.fn(),
    };
    const otterKernel = createMockKernel("otter");
    state.getOtterKernel.mockResolvedValue(otterKernel);
    const notebook = { cells: [{ source: "print('é')" }] };
    const contentsManager = {
      get: jest.fn(() => Promise.resolve({ content: notebook })),
    };
    let parallelAtOpen: boolean | undefined;
    const documentManager = {
      open: jest.fn((): unknown => {
        parallelAtOpen = state.allowNextNotebookInParallel;
        return newPanel;
      }),
    };
    const previousPanel =
      options.previousPanel === undefined
        ? ({ id: "previous-panel" } as unknown as NotebookPanel)
        : options.previousPanel;

    return {
      activateById,
      kernelspecs,
      newPanel,
      state,
      otterKernel,
      notebook,
      contentsManager,
      documentManager,
      parallelAtOpen: (): boolean | undefined => parallelAtOpen,
      dispose: (): void => disposedSlot?.(),
      run: (): Promise<void> =>
        executeRunNotebookCommand(
          app,
          state as unknown as NotebookRunnerState,
          previousPanel,
          contentsManager as unknown as ContentsManager,
          documentManager as unknown as IDocumentManager,
          options.path ?? notebookPath,
          resultsPath,
        ),
    };
  };

  const replyWithErrorFor = (
    kernel: IKernelConnection,
    marker: string,
  ): void => {
    jest.mocked(kernel.requestExecute).mockImplementation(
      ({ code }) =>
        ({
          done: Promise.resolve({
            content: code.includes(marker)
              ? { status: "error", ename: "OSError", evalue: "nope" }
              : { status: "ok" },
          }),
        }) as unknown as ReturnType<IKernelConnection["requestExecute"]>,
    );
  };

  const order = (mock: unknown, call = 0): number =>
    (mock as jest.Mock).mock.invocationCallOrder[call];

  it("should open the notebook only once a kernelspec is registered", async () => {
    const specs = deferred();
    kernelSpecs.mockReturnValue(specs.promise);
    const setup = createRun();

    const run = setup.run();
    await flushMacrotask();

    expect(kernelSpecs).toHaveBeenCalledTimes(1);
    expect(kernelSpecs.mock.calls[0][0]).toBe(setup.kernelspecs);
    expect(setup.documentManager.open).not.toHaveBeenCalled();

    specs.resolve();
    await run;
    expect(setup.documentManager.open).toHaveBeenCalledTimes(1);
  });

  it("should open its own notebook widget in the background", async () => {
    const setup = createRun();

    await setup.run();

    expect(setup.documentManager.open).toHaveBeenCalledWith(
      notebookPath,
      "Notebook",
      {},
      { activate: false, ref: null },
    );
    expect(setup.parallelAtOpen()).toBe(true);
  });

  it("should reject when the notebook cannot be opened", async () => {
    const setup = createRun();
    setup.documentManager.open.mockReturnValue(undefined);

    await expect(setup.run()).rejects.toThrow(
      "Notebook at path /student/task.ipynb could not be opened",
    );
    expect(setup.state.getOtterKernel).not.toHaveBeenCalled();
    expect(runAll).not.toHaveBeenCalled();
  });

  it("should leave parallel notebooks allowed when the notebook cannot be opened (quirk)", async () => {
    const setup = createRun();
    setup.documentManager.open.mockReturnValue(undefined);

    await expectError(setup.run, Error);

    expect(setup.state.allowNextNotebookInParallel).toBe(true);
  });

  it("should keep the focus on the previous notebook and hide the new one", async () => {
    const setup = createRun();

    await setup.run();

    expect(setup.activateById.mock.calls).toEqual([["previous-panel"]]);
    expect(setup.newPanel.hide).toHaveBeenCalledTimes(1);
  });

  it("should activate nothing without a previous notebook", async () => {
    const setup = createRun({ previousPanel: null });

    await setup.run();

    expect(setup.activateById).not.toHaveBeenCalled();
    expect(setup.newPanel.close).toHaveBeenCalledTimes(1);
  });

  it("should await the new notebook before using the kernel", async () => {
    const contextReady = deferred();
    const sessionReady = deferred();
    const setup = createRun();
    setup.newPanel.context.ready = contextReady.promise;
    setup.newPanel.sessionContext.ready = sessionReady.promise;

    const run = setup.run();
    await flushMacrotask();
    expect(setup.state.getOtterKernel).not.toHaveBeenCalled();

    contextReady.resolve();
    await flushMacrotask();
    expect(setup.state.getOtterKernel).not.toHaveBeenCalled();

    sessionReady.resolve();
    await run;
    expect(setup.state.getOtterKernel).toHaveBeenCalledTimes(1);
  });

  it("should copy the notebook into the otter kernel before changing kernels", async () => {
    const setup = createRun();

    await setup.run();

    expect(setup.contentsManager.get).toHaveBeenCalledWith(notebookPath, {
      content: true,
    });
    const [write] = executedCode(setup.otterKernel);
    expect(write).toContain('with open("/student/task.ipynb", "wb") as f:');
    const encoded = /b64decode\("([^"]*)"\)/.exec(write)?.[1] ?? "";
    expect(JSON.parse(Buffer.from(encoded, "base64").toString("utf8"))).toEqual(
      setup.notebook,
    );
    expect(order(setup.otterKernel.requestExecute)).toBeLessThan(
      order(setup.newPanel.sessionContext.changeKernel),
    );
  });

  it("should stop when the notebook cannot be read", async () => {
    const setup = createRun();
    setup.contentsManager.get.mockRejectedValue(new Error("boom"));

    await expect(setup.run()).rejects.toThrow(
      "Error reading notebook at /student/task.ipynb before executing all cells:",
    );
    expect(setup.newPanel.sessionContext.changeKernel).not.toHaveBeenCalled();
    expect(setup.otterKernel.requestExecute).not.toHaveBeenCalled();
    expect(runAll).not.toHaveBeenCalled();
  });

  it("should name the reason when the notebook cannot be read (known bug)", async () => {
    const setup = createRun();
    setup.contentsManager.get.mockRejectedValue(new Error("boom"));

    const failure = (await expectError(setup.run, Error)) as Error;

    // control: the failure is the one of reading the notebook
    expect(failure.message).toContain(
      "Error reading notebook at /student/task.ipynb before executing all cells:",
    );
    // known bug: the message should contain the reason "boom"
    expect(failure.message).not.toContain("boom");
  });

  it("should leave the hidden notebook open when it cannot be read (quirk)", async () => {
    const setup = createRun();
    setup.contentsManager.get.mockRejectedValue(new Error("boom"));

    await expectError(setup.run, Error);

    expect(setup.newPanel.hide).toHaveBeenCalledTimes(1);
    expect(setup.newPanel.close).not.toHaveBeenCalled();
  });

  it("should switch the new notebook to the otter kernel", async () => {
    const setup = createRun();

    await setup.run();

    // today the kernel is changed once and never changed back
    expect(setup.newPanel.sessionContext.changeKernel.mock.calls).toEqual([
      [{ id: "otter", name: "python" }],
    ]);
  });

  it("should put the kernel into grading mode in the notebook folder before the run", async () => {
    const setup = createRun();

    await setup.run();

    const grading = executedCode(setup.otterKernel)[1];
    expect(grading).toContain('os.chdir("/student")');
    expect(grading).toContain('nb.init_grading_mode("./tests")');
    expect(order(setup.otterKernel.requestExecute, 1)).toBeLessThan(
      order(runAll),
    );
  });

  it("should use an empty working directory for a notebook without a folder (quirk)", async () => {
    const setup = createRun({ path: "task.ipynb" });

    await setup.run();

    expect(executedCode(setup.otterKernel)[1]).toContain('os.chdir("")');
  });

  it("should run all cells of the new notebook", async () => {
    const setup = createRun();

    await setup.run();

    expect(runAll).toHaveBeenCalledTimes(1);
    expect(runAll.mock.calls[0][0]).toBe(setup.newPanel.content);
    expect(runAll.mock.calls[0][1]).toBe(setup.newPanel.context.sessionContext);
  });

  it("should check the remaining tests and pickle the results after the cells", async () => {
    const setup = createRun();

    await setup.run();

    const results = executedCode(setup.otterKernel)[2];
    expect(results).toContain('for t in glob("./tests/*.py"):');
    expect(results).toContain("Checker.check_if_not_already_checked(t)");
    expect(results).toContain('with open("/results.pkl", "wb") as f:');
    expect(order(runAll)).toBeLessThan(
      order(setup.otterKernel.requestExecute, 2),
    );
  });

  it("should grade a run that reports failure all the same (quirk)", async () => {
    runAll.mockResolvedValue(false);
    const setup = createRun();

    await expect(setup.run()).resolves.toBeUndefined();

    expect(executedCode(setup.otterKernel)).toHaveLength(3);
    expect(setup.newPanel.context.save).toHaveBeenCalledTimes(1);
  });

  it("should save, close and end only once the notebook is disposed", async () => {
    const setup = createRun();
    setup.newPanel.close.mockImplementation(() => {});

    const run = track(setup.run());
    await flushMacrotask();

    expect(setup.newPanel.close).toHaveBeenCalledTimes(1);
    expect(order(setup.otterKernel.requestExecute, 2)).toBeLessThan(
      order(setup.newPanel.context.save),
    );
    expect(order(setup.newPanel.context.save)).toBeLessThan(
      order(setup.newPanel.close),
    );
    expect(run.done).toBe(false);

    setup.dispose();
    await flushMacrotask();
    expect(run.done).toBe(true);
  });

  it("should reject when the otter kernel is not available", async () => {
    const failure = new Error("no otter kernel");
    const setup = createRun();
    setup.state.getOtterKernel.mockRejectedValue(failure);

    await expect(setup.run()).rejects.toBe(failure);

    expect(runAll).not.toHaveBeenCalled();
    // today the hidden notebook is left open after the failure
    expect(setup.newPanel.close).not.toHaveBeenCalled();
  });

  it("should stop when the kernel cannot be put into grading mode", async () => {
    const setup = createRun();
    replyWithErrorFor(setup.otterKernel, "os.chdir");

    await expect(setup.run()).rejects.toThrow(PythonExecutionError);

    expect(runAll).not.toHaveBeenCalled();
    expect(setup.newPanel.context.save).not.toHaveBeenCalled();
    // today the hidden notebook is left open after the failure
    expect(setup.newPanel.close).not.toHaveBeenCalled();
  });

  it("should stop when the run of the cells fails", async () => {
    const failure = new Error("run failed");
    runAll.mockRejectedValue(failure);
    const setup = createRun();

    await expect(setup.run()).rejects.toBe(failure);

    expect(executedCode(setup.otterKernel)).toHaveLength(2);
    expect(setup.newPanel.context.save).not.toHaveBeenCalled();
    // today the hidden notebook is left open after the failure
    expect(setup.newPanel.close).not.toHaveBeenCalled();
  });
});
