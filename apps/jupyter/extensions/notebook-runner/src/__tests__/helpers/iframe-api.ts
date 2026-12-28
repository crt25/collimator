/**
 * Fakes for `EmbeddedPythonCallbacks` and its contents manager. A spec that
 * imports this file has to `jest.mock` the modules `../iframe-api` cannot load
 * in Jest (iframe-rpc, command, ui-blocker).
 */
import { JupyterFrontEnd } from "@jupyterlab/application";
import { IDocumentManager } from "@jupyterlab/docmanager";
import { FileBrowser } from "@jupyterlab/filebrowser";
import { ISettingRegistry } from "@jupyterlab/settingregistry";

import { EmbeddedPythonCallbacks } from "../../iframe-api";
import { Language } from "../../iframe-rpc/src";
import { Mode } from "../../mode";
import * as TaskConverter from "../../task-converter";

export interface ContentsModel {
  type?: string;
  name?: string;
  format?: string;
  content?: unknown;
  mimetype?: string | null;
}

export type ContentsGet = (path: string) => Promise<ContentsModel>;
export type ContentsSave = (
  path: string,
  model: ContentsModel,
) => Promise<void>;

export const notFound = { status: 404 };

/** Answers per path; an unknown path is missing, an `Error` or status rejects. */
export const answerFrom =
  (answers: Record<string, ContentsModel | { reject: unknown }>): ContentsGet =>
  async (path) => {
    const answer = answers[path];

    if (answer === undefined) {
      throw notFound;
    }
    if ("reject" in answer) {
      throw answer.reject;
    }
    return answer;
  };

export const textFile = (content: string): ContentsModel => ({
  type: "file",
  format: "text",
  content,
});

export const folder = (
  ...items: Array<[name: string, type: string]>
): ContentsModel => ({
  type: "directory",
  format: "json",
  content: items.map(([name, type]) => ({ name, type })),
});

/** A contents manager that keeps what is saved and lists it back. */
export const memoryContents = (): { get: ContentsGet; save: ContentsSave } => {
  const entries = new Map<string, ContentsModel>();

  return {
    save: async (path, model): Promise<void> => {
      entries.set(path, model);
    },
    get: async (path): Promise<ContentsModel> => {
      const entry = entries.get(path);

      if (entry === undefined) {
        throw notFound;
      }
      if (entry.type !== "directory") {
        return entry;
      }
      const children = Array.from(entries)
        .filter(([key]) => key.slice(0, key.lastIndexOf("/")) === path)
        .map(([key, model]): [string, string] => [
          key.slice(path.length + 1),
          model.type ?? "file",
        ]);

      return folder(...children);
    },
  };
};

export interface Fakes {
  callbacks: EmbeddedPythonCallbacks;
  get: jest.Mock<Promise<ContentsModel>, [string, object?]>;
  save: jest.Mock<Promise<void>, [string, ContentsModel]>;
  refresh: jest.Mock<Promise<void>, []>;
  /** Finished saves and refreshes, in the order in which they happened. */
  events: string[];
  /** The saved models of files, without the folders. */
  savedFiles: () => Array<[string, ContentsModel]>;
  savedFolders: () => string[];
  savedFile: (path: string) => ContentsModel | undefined;
}

export const createCallbacks = (
  options: {
    mode?: Mode;
    get?: ContentsGet;
    save?: ContentsSave;
  } = {},
): Fakes => {
  const events: string[] = [];

  const get = jest.fn((path: string, _options?: object) =>
    (options.get ?? answerFrom({}))(path),
  );
  const save = jest.fn(async (path: string, model: ContentsModel) => {
    await options.save?.(path, model);
    events.push(`save:${path}`);
  });
  const refresh = jest.fn(async () => {
    events.push("refresh");
  });

  const app = {
    commands: { execute: jest.fn(async () => ({ tests: [] })) },
    shell: { widgets: (): unknown[] => [] },
    serviceManager: {
      contents: { get, save },
      kernelspecs: {
        ready: Promise.resolve(),
        specs: { kernelspecs: { python: {} } },
        specsChanged: { connect: jest.fn(), disconnect: jest.fn() },
      },
    },
  };

  const callbacks = new EmbeddedPythonCallbacks(
    options.mode ?? Mode.show,
    app as unknown as JupyterFrontEnd,
    {
      openOrReveal: jest.fn(),
      contextForWidget: jest.fn(),
    } as unknown as IDocumentManager,
    { model: { refresh } } as unknown as FileBrowser,
    {
      load: async () => ({
        get: (): { composite: string } => ({ composite: "en" }),
        set: jest.fn(),
      }),
    } as unknown as ISettingRegistry,
  );

  const savedFiles = (): Array<[string, ContentsModel]> =>
    save.mock.calls.filter(([, model]) => model.type === "file");

  const savedFolders = (): string[] =>
    save.mock.calls
      .filter(([, model]) => model.type === "directory")
      .map(([path]) => path);

  const savedFile = (path: string): ContentsModel | undefined =>
    savedFiles().find(([saved]) => saved === path)?.[1];

  return {
    callbacks,
    get,
    save,
    refresh,
    events,
    savedFiles,
    savedFolders,
    savedFile,
  };
};

export const blob = (content: string | number[], type = ""): File =>
  new Blob([typeof content === "string" ? content : new Uint8Array(content)], {
    type,
  }) as unknown as File;

export const loadSubmission = (
  callbacks: EmbeddedPythonCallbacks,
  files: { submission?: Blob; autograder?: Blob } = {},
): Promise<undefined> => {
  jest.spyOn(TaskConverter, "importCrtInternalTask").mockResolvedValue({
    autograderFile: files.autograder ?? blob([1, 2, 3]),
  } as TaskConverter.CrtInternalTask);

  return callbacks.loadSubmission({
    method: "loadSubmission",
    params: {
      task: blob("task"),
      submission: files.submission ?? blob("{}"),
      language: Language.en,
    },
  } as unknown as Parameters<EmbeddedPythonCallbacks["loadSubmission"]>[0]);
};

export const loadTask = (
  callbacks: EmbeddedPythonCallbacks,
  task: Partial<TaskConverter.CrtInternalTask> = {},
): Promise<undefined> => {
  jest.spyOn(TaskConverter, "importCrtInternalTask").mockResolvedValue({
    taskTemplateFile: blob("{}"),
    studentTaskFile: blob("{}"),
    autograderFile: blob([1, 2, 3]),
    data: new Map(),
    gradingData: new Map(),
    src: new Map(),
    gradingSrc: new Map(),
    ...task,
  });

  return callbacks.loadTask({
    method: "loadTask",
    params: { task: blob("task"), language: Language.en },
  } as unknown as Parameters<EmbeddedPythonCallbacks["loadTask"]>[0]);
};

/** Exports the task and returns what was handed to the archive builder. */
export const exportTask = async (
  callbacks: EmbeddedPythonCallbacks,
): Promise<TaskConverter.GenericNotebookTask> => {
  const build = jest
    .spyOn(TaskConverter, "exportExternalCustomTask")
    .mockResolvedValue(blob("archive"));

  await callbacks.exportTask({
    method: "exportTask",
  } as unknown as Parameters<EmbeddedPythonCallbacks["exportTask"]>[0]);

  return build.mock.calls[build.mock.calls.length - 1][0];
};
