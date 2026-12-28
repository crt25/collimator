import { FailedToSendMessageError } from "../errors/task-errors";
import { setIntlLocale } from "../i18n/intl";
import { Language } from "../iframe-rpc/src";
import fr from "../content/locales/fr.json";
import { createDeferred } from "./helpers/kernel-setup";
import {
  blockedActionNames,
  createSetup,
  currentAction,
  executionButtons,
  flushMicrotasks,
  installActions,
  loadingToast,
  lockedButtons,
  otherItem,
  ToolbarItem,
  toolbarWith,
} from "./helpers/loading-state";

jest.mock("@jupyterlab/notebook", () => ({ NotebookActions: {} }));
jest.mock("../iframe-rpc/src", () => ({
  ToastType: { Success: "success", Error: "error", Info: "info" },
  Language: { en: "en", fr: "fr" },
}));

describe("LoadingStateManager while loading", () => {
  let originals: ReturnType<typeof installActions>;
  let consoleError: jest.SpyInstance;

  beforeEach(() => {
    originals = installActions();
    consoleError = jest.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    consoleError.mockRestore();
    setIntlLocale(Language.en);
  });

  const disabledOf = (toolbar: unknown, names: string[]): unknown[] =>
    (toolbar as ToolbarItem[])
      .filter((item) => names.includes(item.name))
      .map((item) => item.disabled);

  it("should disable the run buttons", async () => {
    const { manager, toolbar } = createSetup();

    await manager.startLoading();

    expect(disabledOf(toolbar(), executionButtons)).toEqual([
      true,
      true,
      true,
      true,
    ]);
  });

  it("should disable the restart, save and interrupt buttons", async () => {
    const { manager, toolbar } = createSetup();

    await manager.startLoading();

    expect(disabledOf(toolbar(), lockedButtons)).toEqual([
      true,
      true,
      true,
      true,
    ]);
  });

  it("should keep the other toolbar items, their order and their properties", async () => {
    const { manager, set } = createSetup();

    await manager.startLoading();

    const written = set.mock.calls[0][1] as ToolbarItem[];
    expect(written).toStrictEqual(toolbarWith(true));
    expect(written[written.length - 1]).toStrictEqual(otherItem);
  });

  it("should change the toolbar setting of the notebook panel", async () => {
    const { manager, load, set } = createSetup();

    await manager.startLoading();

    expect(load).toHaveBeenCalledWith("@jupyterlab/notebook-extension:panel");
    expect(set).toHaveBeenCalledWith("toolbar", expect.any(Array));
  });

  it("should send the loading toast", async () => {
    const { manager, sendRequest } = createSetup();

    await manager.startLoading();

    expect(sendRequest.mock.calls).toEqual([loadingToast]);
  });

  it.each(blockedActionNames)(
    "should block the %s action while loading",
    async (name) => {
      const { manager } = createSetup();
      await manager.startLoading();

      await expect(currentAction(name)()).resolves.toBe(false);

      expect(originals[name]).not.toHaveBeenCalled();
    },
  );

  it("should send the loading toast before a blocked action resolves", async () => {
    const { manager, sendRequest } = createSetup();
    await manager.startLoading();
    sendRequest.mockClear();
    const answer = createDeferred();
    sendRequest.mockReturnValueOnce(answer.promise);
    let settled = false;

    const attempt = currentAction("run")().then((result) => {
      settled = true;
      return result;
    });
    await flushMicrotasks();

    expect(sendRequest.mock.calls).toEqual([loadingToast]);
    expect(settled).toBe(false);
    answer.resolve();
    await expect(attempt).resolves.toBe(false);
  });

  it("should block the actions before the toolbar is updated", async () => {
    const { manager, load, set } = createSetup();
    load.mockReturnValue(new Promise<never>(() => {}));

    void manager.startLoading();

    expect(currentAction("run")).not.toBe(originals.run);
    await expect(currentAction("run")()).resolves.toBe(false);
    expect(originals.run).not.toHaveBeenCalled();
    expect(set).not.toHaveBeenCalled();
  });

  it("should not block actions outside the list", async () => {
    const { manager } = createSetup();

    await manager.startLoading();

    expect(currentAction("run")).not.toBe(originals.run);
    expect(currentAction("runCells")).toBe(originals.runCells);
  });

  it("should do nothing when started again while loading", async () => {
    const { manager, load, set, sendRequest } = createSetup();

    await manager.startLoading();
    await manager.startLoading();

    expect(load).toHaveBeenCalledTimes(1);
    expect(set).toHaveBeenCalledTimes(1);
    expect(sendRequest).toHaveBeenCalledTimes(1);
  });

  it("should keep the original actions when started twice", async () => {
    const { manager } = createSetup();

    await manager.startLoading();
    await manager.startLoading();
    await manager.finishLoading(true);

    for (const name of blockedActionNames) {
      expect(currentAction(name)).toBe(originals[name]);
    }
  });

  it("should leave a toolbar setting that is not a list alone", async () => {
    const { manager, set, sendRequest } = createSetup(null);

    await manager.startLoading();

    expect(set).not.toHaveBeenCalled();
    expect(currentAction("run")).not.toBe(originals.run);
    expect(sendRequest.mock.calls).toEqual([loadingToast]);
  });

  it.each(["load", "set"] as const)(
    "should reject and keep the actions blocked when the settings %s fails",
    async (step) => {
      const setup = createSetup();
      const failure = new Error("settings unavailable");
      setup[step].mockRejectedValueOnce(failure);

      await expect(setup.manager.startLoading()).rejects.toBe(failure);

      expect(setup.sendRequest).not.toHaveBeenCalled();
      await expect(currentAction("run")()).resolves.toBe(false);
      expect(originals.run).not.toHaveBeenCalled();
    },
  );

  it("should log and carry on when the loading toast cannot be sent", async () => {
    const { manager, sendRequest, toolbar } = createSetup();
    sendRequest.mockRejectedValue(new Error("no platform"));

    await expect(manager.startLoading()).resolves.toBeUndefined();

    expect(toolbar()).toEqual(toolbarWith(true));
    expect(consoleError).toHaveBeenCalledWith(
      '[Jupyter][loading-state] Failed to show "crt.notebookRunner.loadingTaskTitle" notification:',
      expect.any(FailedToSendMessageError),
    );
  });

  it("should resolve a blocked action whose toast cannot be sent", async () => {
    const { manager, sendRequest } = createSetup();
    await manager.startLoading();
    sendRequest.mockRejectedValue(new Error("no platform"));

    await expect(currentAction("runAll")()).resolves.toBe(false);
    expect(originals.runAll).not.toHaveBeenCalled();
  });

  it("should use the language set when the toast is sent", async () => {
    const { manager, sendRequest } = createSetup();
    setIntlLocale(Language.fr);

    await manager.startLoading();

    expect(sendRequest).toHaveBeenCalledWith("postMessage", {
      title: fr["crt.notebookRunner.loadingTaskTitle"].message,
      message: fr["crt.notebookRunner.loadingTaskBody"].message,
      type: "info",
    });
  });
});
