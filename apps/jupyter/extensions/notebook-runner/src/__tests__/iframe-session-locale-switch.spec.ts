import { Mode } from "../mode";
import {
  createSession,
  setLocale,
  startUrl,
  stubLocation,
} from "./helpers/iframe-session";
import {
  deferred,
  rejectionOf,
  settle,
  widget,
} from "./helpers/iframe-task-transfer";

jest.mock("../iframe-rpc/src", () => ({
  Language: { en: "en", fr: "fr" },
  AppCrtIframeApi: class {},
}));
jest.mock("../iframe-rpc/src/methods/load-task", () => ({
  isLoadTaskWithTask: (params: object): boolean => "task" in params,
}));
jest.mock("../iframe-rpc/src/methods/export-task", () => ({
  JUPYTER_TASK_EXPORT_FILENAME: "export.zip",
}));
jest.mock("@jupyterlab/notebook", () => ({
  NotebookActions: {},
  NotebookPanel: class {},
}));
jest.mock("../command", () => ({
  runAssignCommand: "notebook-runner:run-assign",
  runGradingCommand: "notebook-runner:run-grading",
}));
jest.mock("../ui-blocker", () => ({ blockUserInterface: jest.fn() }));
jest.mock("../task-converter", () => ({ importCrtInternalTask: jest.fn() }));
jest.mock("../format-detector", () => ({ detectTaskFormat: jest.fn() }));

let location: ReturnType<typeof stubLocation>;

beforeEach(() => {
  location = stubLocation();
  jest.spyOn(console, "debug").mockImplementation(() => {});
  jest.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  location.restore();
  jest.restoreAllMocks();
});

describe("EmbeddedPythonCallbacks locale that is already set", () => {
  it("should change, save and reload nothing", async () => {
    const open = widget({ dirty: true });
    const session = createSession({ widgets: [open] });
    const before = jest.fn(async () => {});
    session.callbacks.addBeforeReloadCallback(before);

    await setLocale(session.callbacks, "en");

    expect(session.load.mock.calls).toEqual([
      ["@jupyterlab/translation-extension:plugin"],
    ]);
    expect(session.set).not.toHaveBeenCalled();
    expect(before).not.toHaveBeenCalled();
    expect(open.context?.save).not.toHaveBeenCalled();
    expect(location.assigned).toEqual([]);
    expect(session.openOrReveal).toHaveBeenCalledTimes(1);
    expect(session.send).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["fr_FR", "fr"],
    ["default", "en"],
    [undefined, "en"],
    [42, "en"],
  ])(
    "should keep the setting %p for the language %s",
    async (locale, language) => {
      const { callbacks, set, openOrReveal } = createSession({ locale });

      await setLocale(callbacks, language);

      expect(set).not.toHaveBeenCalled();
      expect(location.assigned).toEqual([]);
      expect(openOrReveal).toHaveBeenCalledTimes(1);
    },
  );

  // Quirk: an unsupported interface locale counts as English.
  it("should keep an unsupported interface locale when English is asked (quirk)", async () => {
    const { callbacks, set, openOrReveal } = createSession({ locale: "de_DE" });

    await setLocale(callbacks, "en");

    expect(set).not.toHaveBeenCalled();
    expect(location.assigned).toEqual([]);
    expect(openOrReveal).toHaveBeenCalledTimes(1);
  });
});

describe("EmbeddedPythonCallbacks locale switch", () => {
  it.each([undefined, 42])(
    "should treat the setting %p as English when French is asked",
    async (locale) => {
      const { callbacks, set } = createSession({ locale });

      await setLocale(callbacks, "fr");

      expect(set.mock.calls).toEqual([["locale", "fr_FR"]]);
    },
  );

  it.each([
    ["en", "fr", "fr_FR"],
    ["fr_FR", "en", "en"],
  ])(
    "should replace %s for %s with %s and reload the same page",
    async (locale, language, written) => {
      const { callbacks, set } = createSession({ locale });

      await setLocale(callbacks, language);

      expect(set.mock.calls).toEqual([["locale", written]]);
      expect(location.assigned).toEqual([startUrl]);
    },
  );

  it.each([
    ["edit", "?crtMode=show&x=1", Mode.edit],
    ["edit", "?x=1", Mode.edit],
    ["solve", "?crtMode=edit&x=1", Mode.solve],
    ["solve", "?x=1", Mode.solve],
    ["show", "?crtMode=edit&x=1", Mode.show],
    ["show", "?x=1", Mode.show],
  ])(
    "should reload with crtMode %s from the query %s",
    async (name, query, mode) => {
      location.restore();
      location = stubLocation(`http://localhost/lab/index.html${query}`);
      const { callbacks } = createSession({ mode });

      await setLocale(callbacks, "fr");

      expect(location.assigned).toHaveLength(1);
      const target = new URL(location.assigned[0]);
      expect(target.pathname).toBe("/lab/index.html");
      expect(target.searchParams.getAll("crtMode")).toEqual([name]);
      expect(target.searchParams.get("x")).toBe("1");
    },
  );

  it("should write the setting, run the callbacks in turn, save and then navigate", async () => {
    const open = widget({ dirty: true });
    const session = createSession({ widgets: [open] });
    const { events, callbacks } = session;
    location.logTo(events);
    const first = deferred();
    callbacks.addBeforeReloadCallback(async () => {
      await first.promise;
      events.push("first");
    });
    callbacks.addBeforeReloadCallback(async () => {
      events.push("second");
    });
    open.context?.save.mockImplementation(async () => {
      events.push("save");
    });

    const run = setLocale(callbacks, "fr");
    await settle();

    expect(events).toEqual(["set:fr_FR"]);

    first.resolve();
    await run;

    expect(events.slice(0, 5)).toEqual([
      "set:fr_FR",
      "first",
      "second",
      "save",
      "navigate",
    ]);
  });

  it("should go on after a failing before-reload callback", async () => {
    const failure = new Error("hook");
    const { callbacks } = createSession();
    const second = jest.fn(async () => {});
    callbacks.addBeforeReloadCallback(async () => {
      throw failure;
    });
    callbacks.addBeforeReloadCallback(second);

    await setLocale(callbacks, "fr");

    expect(second).toHaveBeenCalledTimes(1);
    expect(location.assigned).toHaveLength(1);
    expect(console.error).toHaveBeenCalledWith(
      expect.stringContaining("before-reload hook failed"),
      failure,
    );
  });

  it("should save only the dirty documents", async () => {
    const dirty = widget({ dirty: true });
    const clean = widget();
    const other = widget({ document: false });
    const { callbacks } = createSession({ widgets: [dirty, clean, other] });

    await setLocale(callbacks, "fr");

    expect(dirty.context?.save).toHaveBeenCalledTimes(1);
    expect(clean.context?.save).not.toHaveBeenCalled();
    expect(location.assigned).toHaveLength(1);
  });

  it("should navigate only after every save has finished", async () => {
    const slow = widget({ dirty: true });
    const fast = widget({ dirty: true });
    const saved = deferred();
    slow.context?.save.mockImplementation(() => saved.promise);
    const { callbacks } = createSession({ widgets: [slow, fast] });

    const run = setLocale(callbacks, "fr");
    await settle();

    expect(slow.context?.save).toHaveBeenCalledTimes(1);
    expect(fast.context?.save).toHaveBeenCalledTimes(1);
    expect(location.assigned).toEqual([]);

    saved.resolve();
    await run;

    expect(location.assigned).toHaveLength(1);
  });

  it("should save the other documents and reload after a failed save", async () => {
    const failure = new Error("disk full");
    const failing = widget({ dirty: true });
    const working = widget({ dirty: true });
    failing.context?.save.mockRejectedValue(failure);
    const { callbacks } = createSession({ widgets: [failing, working] });

    await setLocale(callbacks, "fr");

    expect(working.context?.save).toHaveBeenCalledTimes(1);
    expect(location.assigned).toHaveLength(1);
    expect(console.error).toHaveBeenCalledWith(
      expect.stringContaining("Failed to save open.ipynb"),
      failure,
    );
  });

  it("should reject and do nothing further when the setting cannot be written", async () => {
    const failure = new Error("read only");
    const open = widget({ dirty: true });
    const session = createSession({ widgets: [open] });
    session.set.mockRejectedValue(failure);
    const before = jest.fn(async () => {});
    session.callbacks.addBeforeReloadCallback(before);

    expect(await rejectionOf(setLocale(session.callbacks, "fr"))).toBe(failure);

    expect(before).not.toHaveBeenCalled();
    expect(open.context?.save).not.toHaveBeenCalled();
    expect(location.assigned).toEqual([]);
    expect(session.openOrReveal).not.toHaveBeenCalled();
    expect(session.send).not.toHaveBeenCalled();
  });
});
