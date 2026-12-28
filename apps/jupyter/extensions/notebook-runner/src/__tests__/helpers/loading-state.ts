import { NotebookActions } from "@jupyterlab/notebook";
import en from "../../content/locales/en.json";
import { LoadingStateManager } from "../../loading-state";

export const blockedActionNames = [
  "run",
  "runAll",
  "runAllAbove",
  "runAllBelow",
  "runAndAdvance",
  "runAndInsert",
] as const;

export type ActionName = (typeof blockedActionNames)[number] | "runCells";

const actionsObject = NotebookActions as unknown as Record<
  ActionName,
  () => Promise<boolean>
>;

export const currentAction = (name: ActionName): (() => Promise<boolean>) =>
  actionsObject[name];

export const installActions = (): Record<ActionName, jest.Mock> => {
  const originals = {} as Record<ActionName, jest.Mock>;

  for (const name of [...blockedActionNames, "runCells" as const]) {
    originals[name] = jest.fn().mockResolvedValue(true);
    actionsObject[name] = originals[name];
  }

  return originals;
};

export interface ToolbarItem {
  name: string;
  disabled?: boolean;
  rank?: number;
}

export const executionButtons = [
  "run",
  "advance",
  "run-all-cells",
  "run-until-cell",
];
export const lockedButtons = [
  "restart",
  "restart-and-run",
  "save",
  "interrupt",
];

export const otherItem: ToolbarItem = { name: "cellType", rank: 7 };

export const fullToolbar = (): ToolbarItem[] => [
  ...[...executionButtons, ...lockedButtons].map((name) => ({ name })),
  { ...otherItem },
];

export const toolbarWith = (executionDisabled: boolean): ToolbarItem[] => [
  ...executionButtons.map((name) => ({ name, disabled: executionDisabled })),
  ...lockedButtons.map((name) => ({ name, disabled: true })),
  { ...otherItem },
];

const toast = (
  key: "loadingTask" | "taskReady" | "taskSetupFailed",
  type: string,
): [string, { title: string; message: string; type: string }] => [
  "postMessage",
  {
    title: en[`crt.notebookRunner.${key}Title`].message,
    message: en[`crt.notebookRunner.${key}Body`].message,
    type,
  },
];

export const loadingToast = toast("loadingTask", "info");
export const readyToast = toast("taskReady", "success");
export const failedToast = toast("taskSetupFailed", "error");

export interface Setup {
  manager: LoadingStateManager;
  load: jest.Mock;
  set: jest.Mock;
  sendRequest: jest.Mock;
  toolbar: () => unknown;
  clearCalls: () => void;
}

export const createSetup = (composite: unknown = fullToolbar()): Setup => {
  let toolbar = composite;
  const set = jest.fn(async (_key: string, value: unknown): Promise<void> => {
    toolbar = value;
  });
  const settings = {
    get: (): { composite: unknown } => ({ composite: toolbar }),
    set,
  };
  const load = jest.fn(async (_plugin: string) => settings);
  const sendRequest = jest.fn().mockResolvedValue(undefined);
  const manager = new LoadingStateManager({ load } as never, sendRequest);

  return {
    manager,
    load,
    set,
    sendRequest,
    toolbar: (): unknown => toolbar,
    clearCalls: (): void => {
      load.mockClear();
      set.mockClear();
      sendRequest.mockClear();
    },
  };
};

export const flushMicrotasks = async (): Promise<void> => {
  for (let i = 0; i < 20; i++) {
    await Promise.resolve();
  }
};
