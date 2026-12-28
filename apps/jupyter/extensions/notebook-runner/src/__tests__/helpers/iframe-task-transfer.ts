/**
 * Fakes for the task transfer requests of `EmbeddedPythonCallbacks`. A spec
 * that imports this file has to `jest.mock` the collaborators of
 * `../iframe-api`: iframe-rpc, task-converter, format-detector, ui-blocker,
 * wait-for-kernel-specs and `@jupyterlab/notebook`.
 */
import { JupyterFrontEnd } from "@jupyterlab/application";
import { IDocumentManager } from "@jupyterlab/docmanager";
import { FileBrowser } from "@jupyterlab/filebrowser";
import { ISettingRegistry } from "@jupyterlab/settingregistry";

import { EmbeddedPythonCallbacks } from "../../iframe-api";
import { Task } from "../../iframe-rpc/src";
import { ExportTaskResult } from "../../iframe-rpc/src/methods/export-task";
import { Mode } from "../../mode";
import { CrtInternalTask, GenericNotebookTask } from "../../task-converter";
import {
  answerFrom,
  blob,
  ContentsModel,
  folder,
  textFile,
} from "./iframe-api";

type Entries = Record<string, ContentsModel | { reject: unknown }>;

export interface FakeWidget {
  disposed: { connect: (listener: () => void) => void };
  dispose: jest.Mock<void, []>;
  emitDisposed: () => void;
  context: { model: { dirty: boolean }; save: jest.Mock; path: string } | null;
}

/** A widget of the main area; without `document` it has no document context. */
export const widget = (
  options: { document?: boolean; dirty?: boolean; emits?: boolean } = {},
): FakeWidget => {
  const listeners: Array<() => void> = [];
  const emitDisposed = (): void => listeners.forEach((listener) => listener());

  return {
    disposed: { connect: (listener) => listeners.push(listener) },
    dispose: jest.fn(() => {
      if (options.emits ?? true) {
        emitDisposed();
      }
    }),
    emitDisposed,
    context:
      (options.document ?? true)
        ? {
            model: { dirty: options.dirty ?? false },
            save: jest.fn(async () => {}),
            path: "open.ipynb",
          }
        : null,
  };
};

/** A workspace with the three notebooks and one file in each task folder. */
export const taskEntries = (): Entries => ({
  "/task.ipynb": textFile("template"),
  "/student/task.ipynb": textFile("student"),
  "/autograder/autograder.zip": textFile("autograder"),
  "/data": folder(["d.txt", "file"]),
  "/data/d.txt": textFile("data"),
  "/grading_data": folder(["gd.txt", "file"]),
  "/grading_data/gd.txt": textFile("grading data"),
  "/src": folder(["s.py", "file"]),
  "/src/s.py": textFile("source"),
  "/grading_src": folder(["gs.py", "file"]),
  "/grading_src/gs.py": textFile("grading source"),
});

export interface Transfer {
  callbacks: EmbeddedPythonCallbacks;
  app: object;
  execute: jest.Mock<Promise<unknown>, [string]>;
  get: jest.Mock<Promise<ContentsModel>, [string]>;
  save: jest.Mock<Promise<void>, [string, ContentsModel]>;
  remove: jest.Mock<Promise<void>, [string]>;
  openOrReveal: jest.Mock<void, [string]>;
  set: jest.Mock<Promise<void>, [string, string]>;
  kernelspecs: object;
  /** The saved files by path, without the folders. */
  savedFiles: () => Record<string, ContentsModel>;
}

export const createTransfer = (
  options: {
    mode?: Mode;
    entries?: Entries;
    widgets?: FakeWidget[];
    locale?: string;
  } = {},
): Transfer => {
  const execute = jest.fn(
    async (_command: string): Promise<unknown> => ({ tests: [] }),
  );
  const get = jest.fn(answerFrom(options.entries ?? {}));
  const save = jest.fn(async (_path: string, _model: ContentsModel) => {});
  const remove = jest.fn(async (_path: string) => {});
  const openOrReveal = jest.fn((_path: string) => {});
  const set = jest.fn(async (_key: string, _value: string) => {});
  const kernelspecs = {};
  const widgets = options.widgets ?? [];

  const app = {
    commands: { execute },
    shell: { widgets: (): FakeWidget[] => widgets },
    serviceManager: {
      contents: { get, save, delete: remove },
      kernelspecs,
    },
  };

  const callbacks = new EmbeddedPythonCallbacks(
    options.mode ?? Mode.edit,
    app as unknown as JupyterFrontEnd,
    {
      openOrReveal,
      contextForWidget: (item: FakeWidget) => item.context,
    } as unknown as IDocumentManager,
    { model: { refresh: async () => {} } } as unknown as FileBrowser,
    {
      load: async () => ({
        get: (): { composite: string } => ({
          composite: options.locale ?? "en",
        }),
        set,
      }),
    } as unknown as ISettingRegistry,
  );

  const savedFiles = (): Record<string, ContentsModel> =>
    Object.fromEntries(
      save.mock.calls.filter(([, model]) => model.type === "file"),
    );

  return {
    callbacks,
    app,
    execute,
    get,
    save,
    remove,
    openOrReveal,
    set,
    kernelspecs,
    savedFiles,
  };
};

export const getTask = (callbacks: EmbeddedPythonCallbacks): Promise<Task> =>
  callbacks.getTask({
    method: "getTask",
  } as unknown as Parameters<EmbeddedPythonCallbacks["getTask"]>[0]);

export const exportTask = (
  callbacks: EmbeddedPythonCallbacks,
): Promise<ExportTaskResult> =>
  callbacks.exportTask({
    method: "exportTask",
  } as unknown as Parameters<EmbeddedPythonCallbacks["exportTask"]>[0]);

export const importTask = (
  callbacks: EmbeddedPythonCallbacks,
  task: Blob = blob("archive"),
  language: string = "en",
): Promise<undefined> =>
  callbacks.importTask({
    method: "importTask",
    params: { task, language },
  } as unknown as Parameters<EmbeddedPythonCallbacks["importTask"]>[0]);

const notebook = (name: string): File =>
  blob(JSON.stringify({ name }), "application/json");

const files = (name: string, content: string): Map<string, File> =>
  new Map([[name, blob(content, "text/plain")]]);

export const internalTask = (
  parts: Partial<CrtInternalTask> = {},
): CrtInternalTask => ({
  taskTemplateFile: notebook("template"),
  studentTaskFile: notebook("student"),
  autograderFile: blob([1, 2, 3]),
  data: files("d.txt", "data"),
  gradingData: files("gd.txt", "grading data"),
  src: files("s.py", "source"),
  gradingSrc: files("gs.py", "grading source"),
  ...parts,
});

export const genericTask = (): GenericNotebookTask => ({
  taskFile: notebook("task"),
  data: files("d.txt", "data"),
  gradingData: files("gd.txt", "grading data"),
  src: files("s.py", "source"),
  gradingSrc: files("gs.py", "grading source"),
});

export const savedText = (content: string): ContentsModel => ({
  type: "file",
  format: "text",
  content,
});

export const savedNotebook = (name: string): ContentsModel => ({
  type: "file",
  format: "json",
  content: { name },
});

export const rejectionOf = async (promise: Promise<unknown>): Promise<Error> =>
  promise.then(
    () => {
      throw new Error("Expected a rejection");
    },
    (error: Error) => error,
  );

/** Lets every pending promise chain that needs no I/O run to its end. */
export const settle = async (): Promise<void> => {
  for (let i = 0; i < 200; i++) {
    await Promise.resolve();
  }
};

export const deferred = <T = void>(): {
  promise: Promise<T>;
  resolve: (value: T) => void;
} => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });

  return { promise, resolve };
};
