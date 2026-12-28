/**
 * Fakes for the session and locale requests of `EmbeddedPythonCallbacks`. A spec
 * that imports this file has to `jest.mock` the collaborators of
 * `../iframe-api`: iframe-rpc, command, ui-blocker, task-converter,
 * format-detector and `@jupyterlab/notebook`.
 */
import { JupyterFrontEnd } from "@jupyterlab/application";
import { IDocumentManager } from "@jupyterlab/docmanager";
import { FileBrowser } from "@jupyterlab/filebrowser";
import { ISettingRegistry } from "@jupyterlab/settingregistry";

import { EmbeddedPythonCallbacks } from "../../iframe-api";
import { Submission } from "../../iframe-rpc/src";
import { Mode } from "../../mode";
import { ContentsModel, notFound } from "./iframe-api";
import { FakeWidget } from "./iframe-task-transfer";

export const studentPath = "/student/task.ipynb";
export const autograderPath = "/autograder/autograder.zip";
export const startUrl = "http://localhost/lab/index.html?crtMode=solve&x=1";

export interface Report {
  solution: Blob;
  locale: string;
}

type Specs = { kernelspecs: Record<string, object> } | null;

export interface SessionOptions {
  mode?: Mode;
  /** The composite value of the `locale` setting. */
  locale?: unknown;
  widgets?: FakeWidget[];
  /** `null` leaves the kernelspecs unregistered. */
  specs?: Specs;
  /** `false` leaves the callbacks without a request sender. */
  sender?: boolean;
}

export interface Session {
  callbacks: EmbeddedPythonCallbacks;
  /** What happened on the fakes, in the order in which it happened. */
  events: string[];
  execute: jest.Mock<Promise<unknown>, [string]>;
  get: jest.Mock<Promise<ContentsModel>, [string, object?]>;
  save: jest.Mock<Promise<void>, [string, ContentsModel]>;
  /** The paths of the saved files, without the folders. */
  savedPaths: () => string[];
  openOrReveal: jest.Mock<void, [string]>;
  load: jest.Mock<Promise<object>, [string]>;
  set: jest.Mock<Promise<void>, [string, string]>;
  send: jest.Mock<Promise<void>, [string, Report]>;
  entries: Map<string, ContentsModel>;
  emitSpecs: () => void;
}

export const createSession = (options: SessionOptions = {}): Session => {
  const events: string[] = [];
  const widgets = options.widgets ?? [];
  const locale = "locale" in options ? options.locale : "en";
  const entries = new Map<string, ContentsModel>([
    [
      studentPath,
      { type: "file", format: "json", content: { cells: ["stored"] } },
    ],
  ]);

  const execute = jest.fn(async (command: string): Promise<unknown> => {
    events.push(`execute:${command}`);
    return { tests: [] };
  });
  const get = jest.fn(
    async (path: string, _options?: object): Promise<ContentsModel> => {
      events.push(`get:${path}`);
      const entry = entries.get(path);
      if (entry === undefined) {
        throw notFound;
      }
      return entry;
    },
  );
  const save = jest.fn(async (path: string, model: ContentsModel) => {
    entries.set(path, model);
    if (model.type === "file") {
      events.push(`save:${path}`);
    }
  });
  const openOrReveal = jest.fn((path: string) => {
    events.push(`open:${path}`);
  });
  const set = jest.fn(async (_key: string, value: string) => {
    events.push(`set:${value}`);
  });
  const load = jest.fn(async (_pluginId: string) => ({
    get: (): { composite: unknown } => ({ composite: locale }),
    set,
  }));
  const send = jest.fn(
    async (_method: string, _report: Report): Promise<void> => {
      events.push("report");
    },
  );

  const listeners: Array<(sender: unknown, specs: Specs) => void> = [];
  const specs =
    options.specs === undefined
      ? { kernelspecs: { python: {} } }
      : options.specs;
  const emitSpecs = (): void =>
    listeners.forEach((listener) =>
      listener(null, { kernelspecs: { python: {} } }),
    );

  const app = {
    commands: { execute },
    shell: { widgets: (): FakeWidget[] => [...widgets] },
    serviceManager: {
      contents: { get, save },
      kernelspecs: {
        ready: Promise.resolve(),
        specs,
        specsChanged: {
          connect: (
            listener: (sender: unknown, specs: Specs) => void,
          ): number => listeners.push(listener),
          disconnect: jest.fn(),
        },
      },
    },
  };

  const callbacks = new EmbeddedPythonCallbacks(
    options.mode ?? Mode.solve,
    app as unknown as JupyterFrontEnd,
    {
      openOrReveal,
      contextForWidget: (item: FakeWidget) => item.context,
    } as unknown as IDocumentManager,
    { model: { refresh: async () => {} } } as unknown as FileBrowser,
    { load } as unknown as ISettingRegistry,
  );
  if (options.sender ?? true) {
    callbacks.setSendRequest(
      send as unknown as Parameters<
        EmbeddedPythonCallbacks["setSendRequest"]
      >[0],
    );
  }

  const savedPaths = (): string[] =>
    save.mock.calls
      .filter(([, model]) => model.type === "file")
      .map(([path]) => path);

  return {
    callbacks,
    events,
    execute,
    get,
    save,
    savedPaths,
    openOrReveal,
    load,
    set,
    send,
    entries,
    emitSpecs,
  };
};

export interface LocationStub {
  assigned: string[];
  /** Also writes each navigation into the given event log. */
  logTo: (log: string[]) => void;
  restore: () => void;
}

/**
 * Replaces `window.location`, which cannot navigate in jsdom, with an object
 * that records what is assigned to `href`.
 */
export const stubLocation = (href: string = startUrl): LocationStub => {
  const original = Object.getOwnPropertyDescriptor(
    window,
    "location",
  ) as PropertyDescriptor;
  const assigned: string[] = [];
  const events: { push: (event: string) => void }[] = [];

  Object.defineProperty(window, "location", {
    configurable: true,
    value: {
      get href(): string {
        return assigned.length > 0 ? assigned[assigned.length - 1] : href;
      },
      set href(value: string) {
        assigned.push(value);
        events.forEach((log) => log.push("navigate"));
      },
    },
  });

  return {
    assigned,
    logTo: (log: string[]): void => {
      events.push(log);
    },
    restore: (): void => {
      Object.defineProperty(window, "location", original);
    },
  };
};

type Callbacks = EmbeddedPythonCallbacks;

export const setLocale = (
  callbacks: Callbacks,
  language: string,
): Promise<undefined> =>
  callbacks.setLocale({
    method: "setLocale",
    params: language,
  } as unknown as Parameters<Callbacks["setLocale"]>[0]);

export const loadDefaultTask = (
  callbacks: Callbacks,
  language: string = "en",
): Promise<undefined> =>
  callbacks.loadTask({
    method: "loadTask",
    params: { useDefaultTask: true, language },
  } as unknown as Parameters<Callbacks["loadTask"]>[0]);

export const loadGivenTask = (
  callbacks: Callbacks,
  task: Blob,
  language: string = "en",
): Promise<undefined> =>
  callbacks.loadTask({
    method: "loadTask",
    params: { task, language },
  } as unknown as Parameters<Callbacks["loadTask"]>[0]);

export const loadSavedSubmission = (
  callbacks: Callbacks,
  task: Blob,
  submission: Blob,
  language: string = "en",
): Promise<undefined> =>
  callbacks.loadSubmission({
    method: "loadSubmission",
    params: { task, submission, language },
  } as unknown as Parameters<Callbacks["loadSubmission"]>[0]);

export const getSubmission = (callbacks: Callbacks): Promise<Submission> =>
  callbacks.getSubmission();

export const jsonOf = async (blob: Blob): Promise<unknown> =>
  JSON.parse(await blob.text());
