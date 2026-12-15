import { LoadingStateManager } from "../loading-state";

jest.mock("@jupyterlab/notebook", () => ({ NotebookActions: {} }));
jest.mock("../iframe-rpc/src", () => ({ ToastType: {} }));
jest.mock("../i18n/intl", () => ({ formatMessage: (): string => "" }));
jest.mock("../i18n/messages", () => ({
  messages: new Proxy({}, { get: (): object => ({}) }),
}));
jest.mock("../send-message", () => ({
  sendMessage: (): Promise<void> => Promise.resolve(),
}));

type Toolbar = { name: string; disabled?: boolean }[];

const createSettingRegistry = (): {
  registry: never;
  isDisabled: () => boolean | undefined;
} => {
  let toolbar: Toolbar = [{ name: "run-until-cell" }];
  const settings = {
    get: (): { composite: Toolbar } => ({ composite: toolbar }),
    set: (_key: string, value: Toolbar): Promise<void> => {
      toolbar = value;
      return Promise.resolve();
    },
  };

  return {
    registry: {
      load: (): Promise<typeof settings> => Promise.resolve(settings),
    } as never,
    isDisabled: (): boolean | undefined => toolbar[0].disabled,
  };
};

describe("LoadingStateManager", () => {
  it("brings the run buttons back once a kernel is set up after a failure", async () => {
    const { registry, isDisabled } = createSettingRegistry();
    const manager = new LoadingStateManager(registry, jest.fn());

    await manager.startLoading();
    await manager.finishLoading(false);
    expect(isDisabled()).toBe(true);

    await manager.recover();
    expect(isDisabled()).toBe(false);
  });

  it("keeps the run buttons disabled while still loading", async () => {
    const { registry, isDisabled } = createSettingRegistry();
    const manager = new LoadingStateManager(registry, jest.fn());

    await manager.startLoading();
    await manager.recover();

    expect(isDisabled()).toBe(true);
  });
});
