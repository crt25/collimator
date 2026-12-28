import { NotebookRunnerState } from "../../notebook-runner-state";
import type { JupyterFrontEnd } from "@jupyterlab/application";
import type { IDocumentManager } from "@jupyterlab/docmanager";
import type { INotebookTracker } from "@jupyterlab/notebook";
import type { KernelMessage } from "@jupyterlab/services";
import type {
  IComm,
  IKernelConnection,
} from "@jupyterlab/services/lib/kernel/kernel";

export const createApp = (
  serviceManager: unknown = { sessions: {}, kernelspecs: {} },
): JupyterFrontEnd => ({ serviceManager }) as unknown as JupyterFrontEnd;

export const createState = (
  app: JupyterFrontEnd = createApp(),
): NotebookRunnerState =>
  new NotebookRunnerState(app, {} as IDocumentManager, {} as INotebookTracker);

export type CommMessage = KernelMessage.ICommMsgMsg<"iopub">;

export const commMessage = (data: unknown): CommMessage =>
  ({ content: { data } }) as unknown as CommMessage;

/** A message that records every time somebody reads its data. */
export const watchedMessage = (
  data: unknown,
): { message: CommMessage; read: jest.Mock } => {
  const read = jest.fn();
  const message = {
    content: {
      get data(): unknown {
        read();
        return data;
      },
    },
  } as unknown as CommMessage;

  return { message, read };
};

export interface OpenedComm {
  comm: IComm;
  deliver: (message: CommMessage) => Promise<void>;
}

/** Opens a comm on the target that was registered last on the mock kernel. */
export const openComm = (kernel: IKernelConnection): OpenedComm => {
  const calls = jest.mocked(kernel.registerCommTarget).mock.calls;
  const [, onOpen] = calls[calls.length - 1];
  const comm = {} as IComm;
  onOpen(comm, {} as KernelMessage.ICommOpenMsg);

  return {
    comm,
    deliver: async (message): Promise<void> => {
      await comm.onMsg(message);
    },
  };
};
