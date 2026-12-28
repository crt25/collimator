import {
  createMockKernel,
  createMockSessionContext,
  createMockSignal,
  MockSignal,
} from "./kernel";
import type { MockSessionContext, KernelChangedArgs } from "./kernel";
import type { JupyterFrontEnd } from "@jupyterlab/application";
import type { ISessionContext } from "@jupyterlab/apputils";
import type { INotebookTracker, NotebookPanel } from "@jupyterlab/notebook";
import type { ContentsManager, KernelMessage } from "@jupyterlab/services";
import type { IKernelConnection } from "@jupyterlab/services/lib/kernel/kernel";
import type { LoadingStateManager } from "../../loading-state";

export const app = {} as JupyterFrontEnd;

export const studentPath = "/student/task.ipynb";

export interface InstallKernel {
  kernel: IKernelConnection;
  iopub: MockSignal<IKernelConnection, KernelMessage.IIOPubMessage>;
}

/**
 * A mock kernel that also has the IOPub signal the installation listens to.
 */
export const createInstallKernel = (
  id = "kernel",
  reply: Parameters<typeof createMockKernel>[1] = { status: "ok" },
): InstallKernel => {
  const kernel = createMockKernel(id, reply);
  const iopub = createMockSignal<
    IKernelConnection,
    KernelMessage.IIOPubMessage
  >(kernel);
  Object.assign(kernel, { iopubMessage: iopub });

  return { kernel, iopub };
};

export const failingKernel = (id = "failing"): InstallKernel =>
  createInstallKernel(id, {
    status: "error",
    ename: "ValueError",
    evalue: "no wheel",
  });

export interface Panel {
  panel: NotebookPanel;
  initialize: jest.Mock;
  kernelChanged: MockSignal<ISessionContext, KernelChangedArgs>;
  sessionContext: MockSessionContext["sessionContext"];
}

export const createPanel = (
  kernel: IKernelConnection,
  path = "/task.ipynb",
  ready: Promise<void> = Promise.resolve(),
): Panel => {
  const { sessionContext, kernelChanged } = createMockSessionContext(kernel);
  const initialize = jest.fn(() => Promise.resolve(false));
  Object.assign(sessionContext, { initialize });
  const panel = {
    context: { path, ready },
    sessionContext,
  } as unknown as NotebookPanel;

  return { panel, initialize, kernelChanged, sessionContext };
};

export interface Tracker {
  tracker: INotebookTracker;
  widgetAdded: MockSignal<INotebookTracker, NotebookPanel>;
  connect: jest.SpyInstance;
  forEach: jest.Mock;
}

export const createTracker = (...panels: NotebookPanel[]): Tracker => {
  const widgetAdded = createMockSignal<INotebookTracker, NotebookPanel>(
    {} as INotebookTracker,
  );
  const connect = jest.spyOn(widgetAdded, "connect");
  const forEach = jest.fn((callback: (panel: NotebookPanel) => void) =>
    panels.forEach(callback),
  );
  const tracker = { forEach, widgetAdded } as unknown as INotebookTracker;

  return { tracker, widgetAdded, connect, forEach };
};

export interface Contents {
  contentsManager: ContentsManager;
  get: jest.Mock<Promise<unknown>, [string, unknown]>;
}

export const createContentsManager = (): Contents => {
  const get = jest.fn(
    (_path: string, _options: unknown): Promise<unknown> =>
      Promise.resolve({ content: { cells: [] } }),
  );

  return { contentsManager: { get } as unknown as ContentsManager, get };
};

export interface LoadingState {
  manager: LoadingStateManager;
  calls: string[];
  startLoading: jest.Mock<Promise<void>, []>;
  recover: jest.Mock<Promise<void>, []>;
  finishLoading: jest.Mock<Promise<void>, [boolean]>;
}

export const createLoadingStateManager = (): LoadingState => {
  const calls: string[] = [];
  const startLoading = jest.fn(async (): Promise<void> => {
    calls.push("startLoading");
  });
  const recover = jest.fn(async (): Promise<void> => {
    calls.push("recover");
  });
  const finishLoading = jest.fn(async (success: boolean): Promise<void> => {
    calls.push(`finishLoading(${success})`);
  });
  const manager = {
    startLoading,
    recover,
    finishLoading,
  } as unknown as LoadingStateManager;

  return { manager, calls, startLoading, recover, finishLoading };
};
