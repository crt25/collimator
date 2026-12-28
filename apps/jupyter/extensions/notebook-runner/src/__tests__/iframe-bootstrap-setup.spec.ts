import { EmbeddedPythonCallbacks, setupIframeApi } from "../iframe-api";
import { AppCrtIframeApi } from "../iframe-rpc/src";
import { Mode } from "../mode";
import { createSession, studentPath } from "./helpers/iframe-session";
import { rejectionOf, settle } from "./helpers/iframe-task-transfer";

jest.mock("../iframe-rpc/src", () => ({
  Language: { en: "en", fr: "fr" },
  AppCrtIframeApi: jest.fn(),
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

type Handler = (...args: unknown[]) => Promise<unknown>;

interface Platform {
  handlers: Record<string, Handler>;
  setOrigin: jest.Mock;
  setTarget: jest.Mock;
  handleWindowMessage: jest.Mock;
  sendRequest: jest.Mock;
}

const createPlatform = (handlers: Record<string, Handler>): Platform => ({
  handlers,
  setOrigin: jest.fn(),
  setTarget: jest.fn(),
  handleWindowMessage: jest.fn(),
  sendRequest: jest.fn(async () => {}),
});

const construct = AppCrtIframeApi as unknown as jest.Mock;
const originalParent = Object.getOwnPropertyDescriptor(
  window,
  "parent",
) as PropertyDescriptor;

let buffer: jest.Mock<MessageEvent[], []>;
let onReplay: (platform: Platform, event: MessageEvent) => void;
let listeners: jest.SpyInstance;

beforeEach(() => {
  onReplay = (): void => {};
  construct.mockReset();
  construct.mockImplementation(
    (handlers: Record<string, Handler>): Platform => {
      const platform = createPlatform(handlers);
      platform.handleWindowMessage.mockImplementation((event: MessageEvent) =>
        onReplay(platform, event),
      );
      return platform;
    },
  );
  buffer = jest.fn((): MessageEvent[] => []);
  window.stopBufferingIframeMessages = buffer;
  listeners = jest.spyOn(window, "addEventListener");
  jest.spyOn(console, "debug").mockImplementation(() => {});
});

afterEach(() => {
  for (const [type, listener] of listeners.mock.calls) {
    window.removeEventListener(type, listener);
  }
  Reflect.deleteProperty(window, "stopBufferingIframeMessages");
  Object.defineProperty(window, "parent", originalParent);
  jest.restoreAllMocks();
});

const frame = (): object => {
  const parent = {};
  Object.defineProperty(window, "parent", {
    configurable: true,
    get: (): object => parent,
  });
  return parent;
};

const methods = [
  "getHeight",
  "getSubmission",
  "getTask",
  "loadTask",
  "loadSubmission",
  "setLocale",
  "importTask",
  "exportTask",
] as const;

type Method = (typeof methods)[number];

type FakeCallbacks = Record<Method | "setSendRequest", jest.Mock>;

const fakeCallbacks = (): FakeCallbacks =>
  Object.fromEntries(
    [...methods, "setSendRequest"].map((name) => [
      name,
      jest.fn(async () => `${name} result`),
    ]),
  ) as FakeCallbacks;

const setup = (callbacks: object = fakeCallbacks()): Platform =>
  setupIframeApi(
    callbacks as unknown as EmbeddedPythonCallbacks,
  ) as unknown as Platform;

const message = (data: object, origin: string = ""): MessageEvent =>
  new MessageEvent("message", { data, origin });

const loads = ["loadTask", "loadSubmission"] as const;

describe("setupIframeApi handlers", () => {
  it("should create one platform and return it", () => {
    const platform = setup();

    expect(construct).toHaveBeenCalledTimes(1);
    expect(platform).toBe(construct.mock.results[0].value);
  });

  it("should offer exactly the eight platform methods", () => {
    const { handlers } = setup();

    expect(Object.keys(handlers).sort()).toEqual([...methods].sort());
    for (const name of methods) {
      expect(typeof handlers[name]).toBe("function");
    }
  });

  it.each([
    "getHeight",
    "getSubmission",
    "getTask",
    "setLocale",
    "importTask",
    "exportTask",
  ] as const)("should pass %s on to the callbacks object", async (name) => {
    const callbacks = fakeCallbacks();
    const { handlers } = setup(callbacks);
    const request = { method: name };
    const event = { origin: "https://platform.example" };

    const result = await handlers[name](request, event);

    expect(result).toBe(`${name} result`);
    expect(callbacks[name].mock.calls).toEqual([[request, event]]);
    expect(callbacks[name].mock.contexts[0]).toBe(callbacks);
  });

  it("should not set the origin for the plain handlers", async () => {
    const platform = setup();

    for (const name of methods) {
      if (name !== "loadTask" && name !== "loadSubmission") {
        await platform.handlers[name](
          { method: name },
          { origin: "https://platform.example" },
        );
      }
    }

    expect(platform.setOrigin).not.toHaveBeenCalled();
  });

  it.each(loads)(
    "should set the origin from the event before %s runs",
    async (name) => {
      const callbacks = fakeCallbacks();
      const platform = setup(callbacks);
      const originsSeen: unknown[][][] = [];
      callbacks[name].mockImplementation(async () => {
        originsSeen.push([...platform.setOrigin.mock.calls]);
        return "loaded";
      });
      const request = { method: name };
      const event = { origin: "https://platform.example" };

      const result = await platform.handlers[name](request, event);

      expect(result).toBe("loaded");
      expect(originsSeen).toEqual([[["https://platform.example"]]]);
      expect(callbacks[name].mock.calls).toEqual([[request, event]]);
      expect(callbacks[name].mock.contexts[0]).toBe(callbacks);
    },
  );

  it("should take the origin of the latest load request", async () => {
    const platform = setup();

    await platform.handlers.loadTask({}, { origin: "https://one.example" });
    await platform.handlers.loadSubmission(
      {},
      { origin: "https://two.example" },
    );

    expect(platform.setOrigin.mock.calls).toEqual([
      ["https://one.example"],
      ["https://two.example"],
    ]);
  });

  it.each(loads)(
    "should set the origin and pass the error on when %s fails",
    async (name) => {
      const callbacks = fakeCallbacks();
      const failure = new Error("load failed");
      callbacks[name].mockRejectedValue(failure);
      const platform = setup(callbacks);

      const error = await rejectionOf(
        platform.handlers[name]({}, { origin: "https://platform.example" }),
      );

      expect(error).toBe(failure);
      expect(platform.setOrigin.mock.calls).toEqual([
        ["https://platform.example"],
      ]);
    },
  );
});

describe("setupIframeApi connection", () => {
  it("should target the parent window when framed", () => {
    const parent = frame();

    const platform = setup();

    expect(platform.setTarget.mock.calls).toHaveLength(1);
    expect(platform.setTarget.mock.calls[0][0]).toBe(parent);
  });

  it("should set no target when not framed", () => {
    expect(window.parent).toBe(window);

    const platform = setup();

    expect(platform.setTarget).not.toHaveBeenCalled();
  });

  it("should hand later window messages to the platform", () => {
    const platform = setup();
    const event = message({ method: "getHeight" });

    window.dispatchEvent(event);

    expect(platform.handleWindowMessage.mock.calls).toHaveLength(1);
    expect(platform.handleWindowMessage.mock.calls[0][0]).toBe(event);
    expect(platform.handleWindowMessage.mock.contexts[0]).toBe(platform);
  });

  it("should replay the buffered messages in order, once each", () => {
    const first = message({ id: 1 });
    const second = message({ id: 2 });
    buffer.mockReturnValue([first, second]);

    const platform = setup();

    expect(buffer).toHaveBeenCalledTimes(1);
    expect(platform.handleWindowMessage.mock.calls).toHaveLength(2);
    expect(platform.handleWindowMessage.mock.calls[0][0]).toBe(first);
    expect(platform.handleWindowMessage.mock.calls[1][0]).toBe(second);
  });

  it("should set the target before the replay", () => {
    frame();
    buffer.mockReturnValue([message({ id: 1 })]);

    const platform = setup();

    expect(platform.setTarget.mock.invocationCallOrder[0]).toBeLessThan(
      platform.handleWindowMessage.mock.invocationCallOrder[0],
    );
  });

  it("should replay nothing when nothing was buffered", () => {
    const platform = setup();

    expect(buffer).toHaveBeenCalledTimes(1);
    expect(platform.handleWindowMessage).not.toHaveBeenCalled();
    expect(platform).toBe(construct.mock.results[0].value);
  });

  it("should throw when the buffering script did not load", () => {
    Reflect.deleteProperty(window, "stopBufferingIframeMessages");

    expect(() => setup()).toThrow(TypeError);
  });
});

describe("setupIframeApi with the embedded callbacks", () => {
  it("should send the task start through the platform", async () => {
    const { callbacks } = createSession({ mode: Mode.solve, sender: false });
    const platform = setup(callbacks);

    await platform.handlers.loadTask(
      { method: "loadTask", params: { language: "en" } },
      { origin: "https://platform.example" },
    );

    expect(platform.sendRequest.mock.calls).toEqual([
      ["postTaskStarted", { solution: expect.any(Blob), locale: "en" }],
    ]);
    expect(platform.sendRequest.mock.contexts[0]).toBe(platform);
  });

  it("should report the task start for a load request buffered during startup", async () => {
    frame();
    const session = createSession({ mode: Mode.solve, sender: false });
    buffer.mockReturnValue([
      message(
        { method: "loadTask", params: { language: "en" } },
        "https://platform.example",
      ),
    ]);
    onReplay = (platform, event): void => {
      void platform.handlers[event.data.method](event.data, event);
    };

    const platform = setup(session.callbacks);
    await settle();

    expect(platform.setOrigin.mock.calls).toEqual([
      ["https://platform.example"],
    ]);
    expect(session.openOrReveal.mock.calls).toEqual([[studentPath]]);
    expect(platform.sendRequest.mock.calls).toEqual([
      ["postTaskStarted", { solution: expect.any(Blob), locale: "en" }],
    ]);
    expect(platform.setOrigin.mock.invocationCallOrder[0]).toBeLessThan(
      platform.sendRequest.mock.invocationCallOrder[0],
    );
  });
});
