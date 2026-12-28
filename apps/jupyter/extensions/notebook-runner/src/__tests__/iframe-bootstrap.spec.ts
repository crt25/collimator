import { EmbeddedPythonCallbacks } from "../iframe-api";
import {
  createSession,
  loadDefaultTask,
  setLocale,
  stubLocation,
} from "./helpers/iframe-session";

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

beforeEach(() => {
  jest.spyOn(console, "debug").mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe("EmbeddedPythonCallbacks locations", () => {
  it("should name the task notebook and place the student task and template", () => {
    expect(EmbeddedPythonCallbacks.taskName).toBe("task.ipynb");
    expect(EmbeddedPythonCallbacks.studentTaskLocation).toBe(
      "/student/task.ipynb",
    );
    expect(EmbeddedPythonCallbacks.taskTemplateLocation).toBe("/task.ipynb");
  });

  it("should name and place the autograder", () => {
    expect(EmbeddedPythonCallbacks.autograderName).toBe("autograder.zip");
    expect(EmbeddedPythonCallbacks.autograderLocation).toBe(
      "/autograder/autograder.zip",
    );
  });

  it("should place the shared folders", () => {
    expect(EmbeddedPythonCallbacks.dataLocation).toBe("/data");
    expect(EmbeddedPythonCallbacks.gradingDataLocation).toBe("/grading_data");
    expect(EmbeddedPythonCallbacks.srcLocation).toBe("/src");
    expect(EmbeddedPythonCallbacks.gradingSrcLocation).toBe("/grading_src");
  });

  it("should load the locale settings of the translation extension", async () => {
    const { callbacks, load } = createSession();

    await setLocale(callbacks, "en");

    expect(EmbeddedPythonCallbacks.pluginId).toBe(
      "@jupyterlab/translation-extension:plugin",
    );
    expect(load.mock.calls).toEqual([
      ["@jupyterlab/translation-extension:plugin"],
    ]);
  });
});

describe("EmbeddedPythonCallbacks.getHeight", () => {
  const layOut = (height: () => number): void => {
    Object.defineProperty(document.body, "scrollHeight", {
      configurable: true,
      get: height,
    });
  };

  afterEach(() => {
    Reflect.deleteProperty(document.body, "scrollHeight");
  });

  it("should resolve the scroll height of the page", async () => {
    layOut(() => 1234);

    await expect(createSession().callbacks.getHeight()).resolves.toBe(1234);
  });

  it("should resolve 800 for a page without a measurable height", async () => {
    expect(document.body.scrollHeight).toBe(0);

    await expect(createSession().callbacks.getHeight()).resolves.toBe(800);
  });

  it("should measure on each call and not raise a small height", async () => {
    let height = 1234;
    layOut(() => height);
    const { callbacks } = createSession();

    await expect(callbacks.getHeight()).resolves.toBe(1234);
    height = 50;
    await expect(callbacks.getHeight()).resolves.toBe(50);
  });
});

describe("EmbeddedPythonCallbacks.setSendRequest", () => {
  it("should replace the first sender with a second one", async () => {
    const { callbacks, send } = createSession({ sender: false });
    const first = jest.fn(async () => {});
    const second = jest.fn(async () => {});
    type Sender = Parameters<EmbeddedPythonCallbacks["setSendRequest"]>[0];
    callbacks.setSendRequest(first as unknown as Sender);
    callbacks.setSendRequest(second as unknown as Sender);

    await loadDefaultTask(callbacks);

    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
    expect(send).not.toHaveBeenCalled();
  });
});

describe("EmbeddedPythonCallbacks.addBeforeReloadCallback", () => {
  let location: ReturnType<typeof stubLocation>;

  beforeEach(() => {
    location = stubLocation();
  });

  afterEach(() => {
    location.restore();
  });

  it("should keep the callbacks of each instance apart", async () => {
    const registeredOnA = jest.fn(async () => {});
    const registeredOnB = jest.fn(async () => {});
    const a = createSession();
    const b = createSession();
    a.callbacks.addBeforeReloadCallback(registeredOnA);
    b.callbacks.addBeforeReloadCallback(registeredOnB);

    await setLocale(b.callbacks, "fr");

    expect(registeredOnB).toHaveBeenCalledTimes(1);
    expect(registeredOnA).not.toHaveBeenCalled();
  });
});
