import { ICommandPalette } from "@jupyterlab/apputils";
import { IDocumentManager } from "@jupyterlab/docmanager";
import { IFileBrowserFactory } from "@jupyterlab/filebrowser";
import { INotebookTracker } from "@jupyterlab/notebook";
import { IPropertyInspectorProvider } from "@jupyterlab/property-inspector";
import { IRunningSessionSidebar } from "@jupyterlab/running";
import { IContentsManager } from "@jupyterlab/services";
import { ISettingRegistry } from "@jupyterlab/settingregistry";
import { IStatusBar } from "@jupyterlab/statusbar";
import { TaskAutoSaver } from "../auto-save/task-auto-saver";
import { registerCommands } from "../commands";
import en from "../content/locales/en.json";
import fr from "../content/locales/fr.json";
import { FailedToSendMessageError } from "../errors/task-errors";
import { setIntlLocale } from "../i18n/intl";
import { EmbeddedPythonCallbacks, setupIframeApi } from "../iframe-api";
import { Language } from "../iframe-rpc/src";
import plugin from "../index";
import { LoadingStateManager } from "../loading-state";
import { Mode } from "../mode";
import { installPackagesWithLoadingState } from "../packages";
import { simplifyUserInterface } from "../user-interface";
import { createDeferred } from "./helpers/kernel-setup";
import { flushMicrotasks } from "./helpers/loading-state";

jest.mock("@jupyterlab/application", () => ({}));
jest.mock("@jupyterlab/apputils", () => ({
  ICommandPalette: "ICommandPalette",
}));
jest.mock("@jupyterlab/services", () => ({
  IContentsManager: "IContentsManager",
}));
jest.mock("@jupyterlab/statusbar", () => ({ IStatusBar: "IStatusBar" }));
jest.mock("@jupyterlab/running", () => ({
  IRunningSessionSidebar: "IRunningSessionSidebar",
}));
jest.mock("@jupyterlab/docmanager", () => ({
  IDocumentManager: "IDocumentManager",
}));
jest.mock("@jupyterlab/notebook", () => ({
  INotebookTracker: "INotebookTracker",
  NotebookActions: {},
}));
jest.mock("@jupyterlab/property-inspector", () => ({
  IPropertyInspectorProvider: "IPropertyInspectorProvider",
}));
jest.mock("@jupyterlab/settingregistry", () => ({
  ISettingRegistry: "ISettingRegistry",
}));
jest.mock("@jupyterlab/filebrowser", () => ({
  IFileBrowserFactory: "IFileBrowserFactory",
}));
jest.mock("../iframe-rpc/src", () => ({
  ToastType: { Success: "success", Error: "error", Info: "info" },
  Language: { en: "en", fr: "fr" },
}));
jest.mock("../iframe-api", () => ({
  EmbeddedPythonCallbacks: Object.assign(jest.fn(), {
    pluginId: "@jupyterlab/translation-extension:plugin",
  }),
  setupIframeApi: jest.fn(),
}));
jest.mock("../user-interface", () => ({ simplifyUserInterface: jest.fn() }));
jest.mock("../commands", () => ({ registerCommands: jest.fn() }));
jest.mock("../packages", () => ({
  installPackagesWithLoadingState: jest.fn(),
}));
jest.mock("../auto-save/task-auto-saver", () => ({
  TaskAutoSaver: { trackNotebook: jest.fn() },
}));
jest.mock("../sentry", () => ({ enableSentry: jest.fn() }));
jest.mock("../loading-state", () => ({ LoadingStateManager: jest.fn() }));

const callbacksClass = EmbeddedPythonCallbacks as unknown as jest.Mock;
const setupApi = setupIframeApi as unknown as jest.Mock;
const simplify = simplifyUserInterface as unknown as jest.Mock;
const commands = registerCommands as unknown as jest.Mock;
const install = installPackagesWithLoadingState as unknown as jest.Mock;
const trackNotebook = TaskAutoSaver.trackNotebook as unknown as jest.Mock;
const loadingManagerClass = LoadingStateManager as unknown as jest.Mock;

const localeFailedToast = (catalog: typeof en): Record<string, string> => ({
  title: catalog["crt.notebookRunner.localeReadFailedTitle"].message,
  message: catalog["crt.notebookRunner.localeReadFailedBody"].message,
  type: "error",
});

const initFailedToast = (catalog: typeof en): Record<string, string> => ({
  title: catalog["crt.notebookRunner.initFailedTitle"].message,
  message: catalog["crt.notebookRunner.initFailedBody"].message,
  type: "error",
});

// The fixture's type is inferred from the fakes it builds.
// eslint-disable-next-line @typescript-eslint/explicit-function-return-type
const createFixture = () => {
  const receivers: unknown[] = [];
  const platform = {
    sendRequest: jest.fn(function (
      this: unknown,
      _procedure: string,
      _parameters?: unknown,
    ): Promise<unknown> {
      receivers.push(this);
      return Promise.resolve(undefined);
    }),
  };
  const callbacks = { addBeforeReloadCallback: jest.fn() };
  const autoSaver = { saveAllNotebooks: jest.fn() };
  const loadingManager = { name: "loading manager" };

  const fileBrowser = { id: "filebrowser" };
  const widgets = [{ id: "other" }, fileBrowser];
  const factory = {
    tracker: {
      find: jest.fn((predicate: (widget: { id: string }) => boolean) =>
        widgets.find(predicate),
      ),
    },
  };
  const settings = { get: jest.fn(() => ({ composite: "en" as unknown })) };
  const settingRegistry = {
    load: jest.fn((_id: string): Promise<unknown> => Promise.resolve(settings)),
  };

  const app = { name: "app" };
  const notebookTracker = { name: "notebook tracker" };
  const contentsManager = { name: "contents manager" };
  const documentManager = { name: "document manager" };
  const statusBar = { name: "status bar" };
  const runningSessions = { name: "running sessions" };
  const commandPalette = { name: "command palette" };
  const propertyInspectorProvider = { name: "property inspector" };

  callbacksClass.mockImplementation(() => callbacks);
  setupApi.mockReturnValue(platform);
  trackNotebook.mockReturnValue(autoSaver);
  loadingManagerClass.mockImplementation(() => loadingManager);
  install.mockResolvedValue(undefined);
  simplify.mockResolvedValue(undefined);

  const activate = (): Promise<void> =>
    (plugin.activate as (...args: unknown[]) => Promise<void>)(
      app,
      notebookTracker,
      contentsManager,
      documentManager,
      statusBar,
      runningSessions,
      commandPalette,
      propertyInspectorProvider,
      factory,
      settingRegistry,
    );

  return {
    activate,
    platform,
    receivers,
    callbacks,
    autoSaver,
    loadingManager,
    fileBrowser,
    widgets,
    factory,
    settings,
    settingRegistry,
    app,
    notebookTracker,
    contentsManager,
    documentManager,
    runningSessions,
    propertyInspectorProvider,
  };
};

type Fixture = ReturnType<typeof createFixture>;

const setUrl = (search: string): void => {
  window.history.pushState({}, "", `/lab${search}`);
};

/** Calls a sender the plugin handed on and checks that it reaches the platform. */
const expectBoundSender = async (
  fixture: Fixture,
  sender: (procedure: string, parameters: unknown) => Promise<unknown>,
): Promise<void> => {
  fixture.platform.sendRequest.mockClear();
  fixture.receivers.length = 0;

  await sender("postTaskSolution", "payload");

  expect(fixture.platform.sendRequest.mock.calls).toEqual([
    ["postTaskSolution", "payload"],
  ]);
  expect(fixture.receivers).toHaveLength(1);
  expect(fixture.receivers[0]).toBe(fixture.platform);
};

const expectRestOfActivation = (): void => {
  expect(simplify).toHaveBeenCalledTimes(1);
  expect(commands).toHaveBeenCalledTimes(1);
  expect(loadingManagerClass).toHaveBeenCalledTimes(1);
  expect(install).toHaveBeenCalledTimes(1);
};

describe("plugin activation", () => {
  let consoleDebug: jest.SpyInstance;
  let consoleWarn: jest.SpyInstance;
  let consoleError: jest.SpyInstance;

  beforeEach(() => {
    jest.resetAllMocks();
    setIntlLocale(Language.en);
    setUrl("?crtMode=solve");
    consoleDebug = jest.spyOn(console, "debug").mockImplementation(() => {});
    consoleWarn = jest.spyOn(console, "warn").mockImplementation(() => {});
    consoleError = jest.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    consoleDebug.mockRestore();
    consoleWarn.mockRestore();
    consoleError.mockRestore();
    setIntlLocale(Language.en);
    setUrl("");
  });

  describe("plugin registration", () => {
    it("should register under its id and start by itself", () => {
      expect(plugin.id).toBe("notebook-runner:plugin");
      expect(plugin.autoStart).toBe(true);
      expect(plugin.description).toBe(
        "A JupyterLab extension that exposes javascript functions to run notebook cells to the pyodide kernel.",
      );
    });

    it("should require its services in the order activate takes them", () => {
      expect(plugin.requires).toEqual([
        INotebookTracker,
        IContentsManager,
        IDocumentManager,
        IStatusBar,
        IRunningSessionSidebar,
        ICommandPalette,
        IPropertyInspectorProvider,
        IFileBrowserFactory,
        ISettingRegistry,
      ]);
      expect(new Set(plugin.requires).size).toBe(9);
    });

    it("should switch error reporting on when loaded and not again on activation", async () => {
      let isolatedPlugin: typeof plugin | undefined;
      let isolatedSentry: jest.Mock | undefined;
      let isolatedSetup: jest.Mock | undefined;
      jest.isolateModules(() => {
        isolatedSentry = jest.requireMock("../sentry").enableSentry;
        isolatedSetup = jest.requireMock("../iframe-api").setupIframeApi;
        isolatedPlugin = jest.requireActual("../index").default;
      });

      expect(isolatedSentry).toHaveBeenCalledTimes(1);

      setUrl("?crtMode=show");
      const platform = { sendRequest: jest.fn().mockResolvedValue(undefined) };
      isolatedSetup?.mockReturnValue(platform);
      await (isolatedPlugin?.activate as (...args: unknown[]) => Promise<void>)(
        {},
        {},
        {},
        {},
        {},
        {},
        {},
        {},
        { tracker: { find: () => ({ id: "filebrowser" }) } },
        {
          load: () =>
            Promise.resolve({ get: () => ({ composite: "en" as unknown }) }),
        },
      );

      expect(isolatedSetup).toHaveBeenCalledTimes(1);
      expect(isolatedSentry).toHaveBeenCalledTimes(1);
    });
  });

  describe("start of activation", () => {
    it("should announce the activation in the console", async () => {
      const fixture = createFixture();

      await fixture.activate();

      expect(consoleDebug).toHaveBeenCalledWith(
        "[Jupyter][index] JupyterLab extension notebook-runner is activated!",
      );
    });

    it("should set nothing up without a default file browser", async () => {
      const fixture = createFixture();
      fixture.widgets.splice(0, fixture.widgets.length, { id: "other" });

      await expect(fixture.activate()).resolves.toBeUndefined();

      expect(consoleWarn).toHaveBeenCalledWith(
        "[Jupyter][index] No default file browser found",
      );
      for (const untouched of [
        callbacksClass,
        setupApi,
        fixture.settingRegistry.load,
        trackNotebook,
        simplify,
        commands,
        loadingManagerClass,
        install,
        fixture.platform.sendRequest,
      ]) {
        expect(untouched).not.toHaveBeenCalled();
      }
    });

    it("should create the callbacks with the default file browser and the services", async () => {
      const fixture = createFixture();

      await fixture.activate();

      expect(callbacksClass).toHaveBeenCalledTimes(1);
      const args = callbacksClass.mock.calls[0];
      expect(args).toHaveLength(5);
      expect(args[0]).toBe(Mode.solve);
      expect(args[1]).toBe(fixture.app);
      expect(args[2]).toBe(fixture.documentManager);
      expect(args[3]).toBe(fixture.fileBrowser);
      expect(args[4]).toBe(fixture.settingRegistry);
    });

    it.each([
      ["?crtMode=edit", Mode.edit],
      ["?crtMode=solve", Mode.solve],
      ["?crtMode=show", Mode.show],
      ["", Mode.show],
    ])("should use the mode of the URL '%s'", async (search, mode) => {
      const fixture = createFixture();
      setUrl(search);

      await fixture.activate();

      expect(callbacksClass.mock.calls[0][0]).toBe(mode);
      expect(simplify.mock.calls[0][0]).toBe(mode);
    });

    it("should set up the iframe API before the settings are read", async () => {
      const fixture = createFixture();
      fixture.settingRegistry.load.mockReturnValue(new Promise(() => {}));

      void fixture.activate();
      await flushMicrotasks();

      expect(setupApi).toHaveBeenCalledTimes(1);
      expect(setupApi.mock.calls[0][0]).toBe(fixture.callbacks);
      expect(fixture.settingRegistry.load).toHaveBeenCalledTimes(1);
      expect(setupApi.mock.invocationCallOrder[0]).toBeLessThan(
        fixture.settingRegistry.load.mock.invocationCallOrder[0],
      );
      expect(trackNotebook).not.toHaveBeenCalled();
      expect(simplify).not.toHaveBeenCalled();
      expect(commands).not.toHaveBeenCalled();
      expect(install).not.toHaveBeenCalled();
    });
  });

  describe("locale", () => {
    const failPackageSetup = (): void => {
      install.mockRejectedValue(new Error("no packages"));
    };

    it("should read the locale from the translation extension settings", async () => {
      const fixture = createFixture();

      await fixture.activate();

      expect(fixture.settingRegistry.load.mock.calls).toEqual([
        ["@jupyterlab/translation-extension:plugin"],
      ]);
      expect(fixture.settings.get.mock.calls).toEqual([["locale"]]);
    });

    it("should use French messages for a French Jupyter locale", async () => {
      const fixture = createFixture();
      fixture.settings.get.mockReturnValue({ composite: "fr_FR" });
      failPackageSetup();

      await fixture.activate();

      expect(fixture.platform.sendRequest.mock.calls).toEqual([
        ["postMessage", initFailedToast(fr)],
      ]);
    });

    it.each(["en", "default", "de_DE"])(
      "should use English messages for the Jupyter locale '%s'",
      async (locale) => {
        const fixture = createFixture();
        setIntlLocale(Language.fr);
        fixture.settings.get.mockReturnValue({ composite: locale });
        failPackageSetup();

        await fixture.activate();

        expect(fixture.platform.sendRequest.mock.calls).toEqual([
          ["postMessage", initFailedToast(en)],
        ]);
      },
    );

    it.each([undefined, null, 5])(
      "should keep the current language when the locale is %p",
      async (locale) => {
        const fixture = createFixture();
        setIntlLocale(Language.fr);
        fixture.settings.get.mockReturnValue({ composite: locale });
        failPackageSetup();

        await fixture.activate();

        expect(fixture.platform.sendRequest.mock.calls).toEqual([
          ["postMessage", initFailedToast(fr)],
        ]);
        expect(consoleError).not.toHaveBeenCalledWith(
          "[Jupyter][index] Failed to read locale for notebook-runner i18n:",
          expect.anything(),
        );
      },
    );

    const expectLocaleFailureReported = (
      fixture: Fixture,
      error: Error,
    ): void => {
      expect(consoleError.mock.calls).toEqual([
        [
          "[Jupyter][index] Failed to read locale for notebook-runner i18n:",
          error,
        ],
      ]);
      expect(fixture.platform.sendRequest.mock.calls).toEqual([
        ["postMessage", localeFailedToast(en)],
      ]);
      expect(fixture.receivers[0]).toBe(fixture.platform);
      expect(trackNotebook).toHaveBeenCalledTimes(1);
      expectRestOfActivation();
    };

    it("should tell the user when the settings cannot be loaded and go on", async () => {
      const fixture = createFixture();
      const error = new Error("no settings");
      fixture.settingRegistry.load.mockRejectedValue(error);

      await fixture.activate();

      expectLocaleFailureReported(fixture, error);
    });

    it("should tell the user when the locale setting cannot be read and go on", async () => {
      const fixture = createFixture();
      const error = new Error("no locale");
      fixture.settings.get.mockImplementation(() => {
        throw error;
      });

      await fixture.activate();

      expectLocaleFailureReported(fixture, error);
    });

    it("should only log when the locale error toast cannot be sent", async () => {
      const fixture = createFixture();
      fixture.settingRegistry.load.mockRejectedValue(new Error("no settings"));
      fixture.platform.sendRequest.mockRejectedValue(new Error("no origin"));

      await expect(fixture.activate()).resolves.toBeUndefined();

      expect(consoleError).toHaveBeenCalledWith(
        "[Jupyter][index] Failed to show locale read error notification",
        expect.any(FailedToSendMessageError),
      );
      expect(consoleError.mock.calls[1][1].message).toBe(
        "Failed to send message: no origin",
      );
      expectRestOfActivation();
    });

    it("should wait for the platform to answer the locale error toast", async () => {
      const fixture = createFixture();
      const answer = createDeferred();
      fixture.settingRegistry.load.mockRejectedValue(new Error("no settings"));
      fixture.platform.sendRequest.mockReturnValue(answer.promise);

      const activation = fixture.activate();
      await flushMicrotasks();

      expect(fixture.platform.sendRequest).toHaveBeenCalledTimes(1);
      expect(trackNotebook).not.toHaveBeenCalled();
      expect(simplify).not.toHaveBeenCalled();
      expect(commands).not.toHaveBeenCalled();
      expect(install).not.toHaveBeenCalled();

      answer.resolve();
      await activation;

      expect(trackNotebook).toHaveBeenCalledTimes(1);
      expectRestOfActivation();
    });
  });

  describe("auto-save", () => {
    it("should track the notebooks in solve mode", async () => {
      const fixture = createFixture();

      await fixture.activate();

      expect(trackNotebook).toHaveBeenCalledTimes(1);
      expect(trackNotebook.mock.calls[0][0]).toBe(fixture.notebookTracker);
      await expectBoundSender(fixture, trackNotebook.mock.calls[0][1]);
    });

    it("should save all notebooks before a reload in solve mode", async () => {
      const fixture = createFixture();
      const save = createDeferred();
      fixture.autoSaver.saveAllNotebooks.mockReturnValue(save.promise);

      await fixture.activate();

      expect(fixture.callbacks.addBeforeReloadCallback).toHaveBeenCalledTimes(
        1,
      );
      expect(fixture.autoSaver.saveAllNotebooks).not.toHaveBeenCalled();

      const hook = fixture.callbacks.addBeforeReloadCallback.mock.calls[0][0];
      const settled = jest.fn();
      const running: Promise<void> = hook();
      void running.then(settled);
      await flushMicrotasks();

      expect(fixture.autoSaver.saveAllNotebooks).toHaveBeenCalledTimes(1);
      expect(settled).not.toHaveBeenCalled();

      save.resolve();
      await running;
      await flushMicrotasks();

      expect(settled).toHaveBeenCalledTimes(1);
    });

    it.each(["edit", "show"])(
      "should neither auto-save nor hook the reload in %s mode",
      async (mode) => {
        const fixture = createFixture();
        setUrl(`?crtMode=${mode}`);

        await fixture.activate();

        expect(trackNotebook).not.toHaveBeenCalled();
        expect(
          fixture.callbacks.addBeforeReloadCallback,
        ).not.toHaveBeenCalled();
        expectRestOfActivation();
      },
    );
  });

  describe("user interface, commands and packages", () => {
    it("should simplify the interface with the mode and services", async () => {
      const fixture = createFixture();

      await fixture.activate();

      expect(simplify).toHaveBeenCalledTimes(1);
      const args = simplify.mock.calls[0];
      expect(args).toHaveLength(6);
      expect(args[0]).toBe(Mode.solve);
      expect(args[1]).toBe(fixture.app);
      expect(args[2]).toBe(fixture.runningSessions);
      expect(args[3]).toBe(fixture.propertyInspectorProvider);
      expect(args[4]).toBe(fixture.fileBrowser);
      expect(args[5]).toBe(fixture.documentManager);
    });

    it("should not wait for the interface to be simplified", async () => {
      const fixture = createFixture();
      simplify.mockReturnValue(new Promise(() => {}));

      await expect(fixture.activate()).resolves.toBeUndefined();

      expect(commands).toHaveBeenCalledTimes(1);
      expect(install).toHaveBeenCalledTimes(1);
    });

    it("should register the run commands with a working sender", async () => {
      const fixture = createFixture();

      await fixture.activate();

      expect(commands).toHaveBeenCalledTimes(1);
      const args = commands.mock.calls[0];
      expect(args).toHaveLength(5);
      expect(args[0]).toBe(fixture.app);
      expect(args[1]).toBe(fixture.notebookTracker);
      expect(args[2]).toBe(fixture.contentsManager);
      expect(args[3]).toBe(fixture.documentManager);
      await expectBoundSender(fixture, args[4]);
    });

    it("should start the package setup with a loading state manager", async () => {
      const fixture = createFixture();

      await fixture.activate();

      expect(loadingManagerClass).toHaveBeenCalledTimes(1);
      const managerArgs = loadingManagerClass.mock.calls[0];
      expect(managerArgs).toHaveLength(2);
      expect(managerArgs[0]).toBe(fixture.settingRegistry);
      await expectBoundSender(fixture, managerArgs[1]);

      expect(install).toHaveBeenCalledTimes(1);
      const args = install.mock.calls[0];
      expect(args).toHaveLength(4);
      expect(args[0]).toBe(fixture.app);
      expect(args[1]).toBe(fixture.contentsManager);
      expect(args[2]).toBe(fixture.notebookTracker);
      expect(args[3]).toBe(fixture.loadingManager);
    });

    it("should run the activation steps in a fixed order", async () => {
      const fixture = createFixture();
      const steps: string[] = [];
      const record =
        <T>(step: string, result: T) =>
        (): T => {
          steps.push(step);
          return result;
        };
      callbacksClass.mockImplementation(record("callbacks", fixture.callbacks));
      setupApi.mockImplementation(record("iframe API", fixture.platform));
      fixture.settingRegistry.load.mockImplementation(
        record("settings", Promise.resolve(fixture.settings)),
      );
      trackNotebook.mockImplementation(record("auto-save", fixture.autoSaver));
      fixture.callbacks.addBeforeReloadCallback.mockImplementation(
        record("reload hook", undefined),
      );
      simplify.mockImplementation(record("interface", Promise.resolve()));
      commands.mockImplementation(record("commands", undefined));
      loadingManagerClass.mockImplementation(
        record("loading manager", fixture.loadingManager),
      );
      install.mockImplementation(record("packages", Promise.resolve()));

      await fixture.activate();

      expect(steps).toEqual([
        "callbacks",
        "iframe API",
        "settings",
        "auto-save",
        "reload hook",
        "interface",
        "commands",
        "loading manager",
        "packages",
      ]);
    });

    it("should wait until the package setup has started", async () => {
      const fixture = createFixture();
      const started = createDeferred();
      install.mockReturnValue(started.promise);
      const resolved = jest.fn();

      const activation = fixture.activate().then(resolved);
      await flushMicrotasks();

      expect(install).toHaveBeenCalledTimes(1);
      expect(resolved).not.toHaveBeenCalled();

      started.resolve();
      await activation;

      expect(resolved).toHaveBeenCalledTimes(1);
      expect(fixture.platform.sendRequest).not.toHaveBeenCalled();
    });
  });

  describe("failures", () => {
    it("should tell the user when the package setup fails to start", async () => {
      const fixture = createFixture();
      const error = new Error("no packages");
      install.mockRejectedValue(error);

      await expect(fixture.activate()).resolves.toBeUndefined();

      expect(consoleError.mock.calls).toEqual([
        [
          "[Jupyter][index] Failed to initialize package installation flow:",
          error,
        ],
      ]);
      expect(fixture.platform.sendRequest.mock.calls).toEqual([
        ["postMessage", initFailedToast(en)],
      ]);
      expect(fixture.receivers[0]).toBe(fixture.platform);
    });

    it("should only log when the initialization error toast cannot be sent", async () => {
      const fixture = createFixture();
      install.mockRejectedValue(new Error("no packages"));
      fixture.platform.sendRequest.mockRejectedValue(new Error("no origin"));

      await expect(fixture.activate()).resolves.toBeUndefined();

      expect(consoleError).toHaveBeenCalledWith(
        "[Jupyter][index] Failed to show initialization error notification:",
        expect.any(FailedToSendMessageError),
      );
      expect(consoleError.mock.calls[1][1].message).toBe(
        "Failed to send message: no origin",
      );
    });

    it("should send no message and log no error on success", async () => {
      const fixture = createFixture();

      await expect(fixture.activate()).resolves.toBeUndefined();

      expect(fixture.platform.sendRequest).not.toHaveBeenCalled();
      expect(consoleError).not.toHaveBeenCalled();
    });

    it("should fail the activation without a message when wiring the commands fails", async () => {
      const fixture = createFixture();
      const error = new Error("duplicate command");
      commands.mockImplementation(() => {
        throw error;
      });

      await expect(fixture.activate()).rejects.toBe(error);

      expect(loadingManagerClass).not.toHaveBeenCalled();
      expect(install).not.toHaveBeenCalled();
      expect(fixture.platform.sendRequest).not.toHaveBeenCalled();
    });
  });
});
