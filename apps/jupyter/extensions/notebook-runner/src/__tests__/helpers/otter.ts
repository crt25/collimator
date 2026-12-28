import { showErrorMessage } from "@jupyterlab/apputils";
import { registerAssignCommand } from "../../commands/assign";
import { createMockKernel, executedCode } from "./kernel";
import type { JupyterFrontEnd } from "@jupyterlab/application";
import type { INotebookTracker } from "@jupyterlab/notebook";
import type { NotebookRunnerState } from "../../notebook-runner-state";
import type { ContentsManager } from "@jupyterlab/services";
import type { IKernelConnection } from "@jupyterlab/services/lib/kernel/kernel";

type ContentsEntry = { model: unknown } | { error: unknown };

interface FakeContents {
  get: jest.Mock<Promise<unknown>, [string, unknown?]>;
  contentsManager: ContentsManager;
}

export const directory = (
  ...items: { name: string; type: "file" | "directory" }[]
): ContentsEntry => ({ model: { type: "directory", content: items } });

export const fileItem = (name: string): { name: string; type: "file" } => ({
  name,
  type: "file",
});

export const directoryItem = (
  name: string,
): { name: string; type: "directory" } => ({ name, type: "directory" });

export const fileModel = (content: unknown): ContentsEntry => ({
  model: { type: "file", content },
});

/**
 * A contents manager whose `get` answers by path. A path without an entry is
 * rejected with a 404.
 */
export const createFakeContents = (
  entries: Record<string, ContentsEntry>,
): FakeContents => {
  const get = jest.fn(async (path: string, _options?: unknown) => {
    const entry = entries[path] ?? { error: { response: { status: 404 } } };

    if ("error" in entry) {
      throw entry.error;
    }

    return entry.model;
  });

  return { get, contentsManager: { get } as unknown as ContentsManager };
};

/**
 * A kernel that replies with a Python error to the code matching one of the
 * patterns and succeeds for all other code.
 */
export const createFailingKernel = (
  failures: { pattern: RegExp; ename: string; evalue?: string }[] = [],
): IKernelConnection => {
  const kernel = createMockKernel();

  jest.mocked(kernel.requestExecute).mockImplementation((content) => {
    const failure = failures.find(({ pattern }) => pattern.test(content.code));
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

  return kernel;
};

/**
 * One short label per executed code, to compare the order of the kernel steps.
 */
export const executedSteps = (kernel: IKernelConnection): string[] =>
  executedCode(kernel).map((code) => {
    const made = code.match(/Path\("([^"]*)"\)\.mkdir\(parents=True/);
    const written = code.match(/open\("([^"]*)", "wb"\)/);

    if (made) {
      return `mkdir ${made[1]}`;
    }
    if (written) {
      return `write ${written[1]}`;
    }
    if (code.includes("assign(")) {
      return "assign";
    }
    if (code.includes("def first_file_with_extension")) {
      return "define";
    }
    if (code.includes("shutil.move(")) {
      return "move";
    }

    return "unknown";
  });

export const template = { cells: [], metadata: { title: "Übung" } };
export const studentNotebook = { cells: ["student"] };
type Entries = Parameters<typeof createFakeContents>[0];

export const templateOnly = (): Entries => ({
  "/task.ipynb": fileModel(template),
});

export const withData = (): Entries => ({
  ...templateOnly(),
  "/data": directory(fileItem("a.csv")),
  "/data/a.csv": fileModel("YSxi"),
});

interface Setup {
  id: string;
  options: {
    label: string;
    isVisible: () => boolean;
    execute: () => Promise<void>;
  };
  run: () => Promise<void>;
  addCommand: jest.Mock;
  get: jest.Mock;
  save: jest.Mock<Promise<unknown>, [string, unknown]>;
  shellWidgets: jest.Mock;
  state: Record<
    | "getOtterKernel"
    | "readBinaryFromVirtualFilesystem"
    | "readJsonFromVirtualFilesystem",
    jest.Mock
  >;
  kernel: ReturnType<typeof createFailingKernel>;
}

export const setupAssignCommand = ({
  entries = templateOnly(),
  kernel = createFailingKernel(),
  widgets = [] as unknown[],
}: {
  entries?: Entries;
  kernel?: ReturnType<typeof createFailingKernel>;
  widgets?: unknown[];
} = {}): Setup => {
  const { get, contentsManager } = createFakeContents(entries);
  const addCommand = jest.fn();
  const save = jest.fn(async (_path: string, _model: unknown) => ({}));
  const shellWidgets = jest.fn(() => widgets);
  const app = {
    commands: { addCommand },
    shell: { widgets: shellWidgets },
    serviceManager: { contents: { save } },
  } as unknown as JupyterFrontEnd;
  const state = {
    getOtterKernel: jest.fn(async () => kernel),
    readBinaryFromVirtualFilesystem: jest.fn(async () => "emlw"),
    readJsonFromVirtualFilesystem: jest.fn(async () => studentNotebook),
  };

  registerAssignCommand(
    state as unknown as NotebookRunnerState,
    app,
    {} as INotebookTracker,
    contentsManager,
  );

  const [id, options] = addCommand.mock.calls[0];

  return {
    id,
    options,
    run: (): Promise<void> => options.execute(),
    addCommand,
    get,
    save,
    shellWidgets,
    state,
    kernel,
  };
};

const genericTitle = "Error Running Assign";
const genericPrefix =
  "An unexpected error occurred while running the assign command: ";

export const savedPaths = (save: jest.Mock): string[] =>
  save.mock.calls.map(([path]) => path);

export const expectGenericDialog = (message: string): void => {
  expect(showErrorMessage).toHaveBeenCalledTimes(1);
  expect(showErrorMessage).toHaveBeenCalledWith(
    genericTitle,
    `${genericPrefix}${message}`,
  );
};
