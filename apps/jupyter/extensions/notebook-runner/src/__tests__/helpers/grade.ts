import { NotebookPanel } from "@jupyterlab/notebook";
import { executeRunNotebookCommand } from "../../command";
import { registerGradeCommand } from "../../commands/grade";
import { createMockKernel } from "./kernel";
import { createFakeContents, fileModel } from "./otter";
import type { JupyterFrontEnd } from "@jupyterlab/application";
import type { IDocumentManager } from "@jupyterlab/docmanager";
import type { INotebookTracker } from "@jupyterlab/notebook";
import type { IKernelConnection } from "@jupyterlab/services/lib/kernel/kernel";
import type { NotebookRunnerState } from "../../notebook-runner-state";

type Entries = Parameters<typeof createFakeContents>[0];

export const autograderPath = "/autograder/autograder.zip";
export const studentPath = "/student/task.ipynb";
export const executedNotebook = { cells: ["executed"], metadata: "Übung" };
export const gradingResults = {
  tests: [
    { name: "Public Tests", output: "all passed" },
    { name: "q1", score: 1, max_score: 2, output: "partly" },
  ],
};

export const gradeEntries = (): Entries => ({
  [autograderPath]: fileModel("QUJD"),
  [studentPath]: fileModel(executedNotebook),
});

export interface KernelFailure {
  step: string;
  ename: string;
  evalue?: string;
}

/**
 * One short label per kernel execution, to compare the order of the steps.
 */
const stepOf = (code: string): string => {
  const made = code.match(/Path\("([^"]*)"\)\.mkdir\(parents=True/);
  const written = code.match(/open\("([^"]*)", "wb"\)/);

  if (code.includes("zipfile")) {
    return "unzip";
  }
  if (/^run\($/m.test(code)) {
    return "run";
  }
  if (made) {
    return `mkdir ${made[1]}`;
  }

  return written ? `write ${written[1]}` : "unknown";
};

export interface FakePanel {
  context: { save: jest.Mock<Promise<void>, []> };
  sessionContext: { shutdown: jest.Mock<Promise<void>, []> };
  close: jest.Mock<void, []>;
}

/**
 * A panel that passes `instanceof NotebookPanel` and records its calls.
 */
export const createPanel = (
  name = "panel",
  events: string[] = [],
): FakePanel => {
  const record = (event: string) => async (): Promise<void> => {
    events.push(`${event} ${name}`);
  };

  return Object.assign(Object.create(NotebookPanel.prototype), {
    context: { save: jest.fn(record("save")) },
    sessionContext: { shutdown: jest.fn(record("shutdown")) },
    close: jest.fn(() => {
      events.push(`close ${name}`);
    }),
  });
};

export interface GradeSetup {
  id: string;
  options: {
    label: string;
    isVisible: () => boolean;
    execute: () => Promise<unknown>;
  };
  run: () => Promise<unknown>;
  /** calls the listener that was connected to `widgetAdded` */
  openNotebook: (panel: FakePanel) => Promise<void>;
  addCommand: jest.Mock;
  connect: jest.Mock;
  app: JupyterFrontEnd;
  state: {
    allowNextNotebookInParallel: boolean;
    getOtterKernel: jest.Mock<Promise<IKernelConnection>, []>;
    readJsonFromVirtualFilesystem: jest.Mock<
      Promise<unknown>,
      [IKernelConnection, string]
    >;
  };
  kernel: IKernelConnection;
  get: ReturnType<typeof createFakeContents>["get"];
  contentsManager: ReturnType<typeof createFakeContents>["contentsManager"];
  documentManager: IDocumentManager;
  currentWidget: FakePanel;
  runNotebook: jest.MockedFunction<typeof executeRunNotebookCommand>;
  shellWidgets: jest.Mock;
  events: string[];
}

/**
 * Registers the grade command on fakes. By default every step succeeds and
 * the data and source folders are missing.
 */
export const setupGradeCommand = ({
  entries = gradeEntries(),
  failures = [] as KernelFailure[],
  widgets = [] as unknown[],
  allowNextNotebookInParallel = false,
} = {}): GradeSetup => {
  /** contents reads, kernel steps and the notebook execution, in order */
  const events: string[] = [];
  const kernel: IKernelConnection = createMockKernel();

  jest.mocked(kernel.requestExecute).mockImplementation((content) => {
    const step = stepOf(content.code);
    events.push(step);

    const failure = failures.find((candidate) => candidate.step === step);
    const reply = failure
      ? {
          status: "error",
          ename: failure.ename,
          evalue: failure.evalue ?? "failed",
        }
      : { status: "ok" };

    return {
      done: Promise.resolve({ content: reply }),
    } as unknown as ReturnType<IKernelConnection["requestExecute"]>;
  });

  const { get, contentsManager } = createFakeContents(entries);
  const answer = get.getMockImplementation()!;
  get.mockImplementation((path, options) => {
    events.push(`get ${path}`);
    return answer(path, options);
  });

  const runNotebook = jest.mocked(executeRunNotebookCommand);
  runNotebook.mockReset();
  runNotebook.mockImplementation(async () => {
    events.push("execute notebook");
  });

  const addCommand = jest.fn();
  const shellWidgets = jest.fn((_area: string) => [...widgets].values());
  const app = {
    commands: { addCommand },
    shell: { widgets: shellWidgets },
  } as unknown as JupyterFrontEnd;
  const currentWidget = createPanel("current");
  const connect = jest.fn();
  const tracker = {
    currentWidget,
    widgetAdded: { connect },
  } as unknown as INotebookTracker;
  const state = {
    allowNextNotebookInParallel,
    getOtterKernel: jest.fn(async () => kernel),
    readJsonFromVirtualFilesystem: jest.fn(
      async (_kernel: IKernelConnection, _path: string): Promise<unknown> =>
        gradingResults,
    ),
  };
  const documentManager = {} as IDocumentManager;

  registerGradeCommand(
    state as unknown as NotebookRunnerState,
    app,
    tracker,
    contentsManager,
    documentManager,
  );

  const [id, options] = addCommand.mock.calls[0];

  return {
    id,
    options,
    run: (): Promise<unknown> => options.execute(),
    /** calls the listener that was connected to `widgetAdded` */
    openNotebook: (panel: FakePanel): Promise<void> =>
      connect.mock.calls[0][0](tracker, panel),
    addCommand,
    connect,
    app,
    state,
    kernel,
    get,
    contentsManager,
    documentManager,
    currentWidget,
    runNotebook,
    shellWidgets,
    events,
  };
};
