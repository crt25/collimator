import {
  createMockKernel,
  createMockSessionContext,
  MockSessionContext,
} from "./kernel";
import type { IKernelConnection } from "@jupyterlab/services/lib/kernel/kernel";

export interface Deferred {
  promise: Promise<void>;
  resolve: () => void;
  reject: (reason: unknown) => void;
}

export const createDeferred = (): Deferred => {
  let resolve: () => void = () => {};
  let reject: (reason: unknown) => void = () => {};
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });

  return { promise, resolve, reject };
};

export interface Outcome {
  resolved: jest.Mock;
  rejected: jest.Mock;
}

export const track = (promise: Promise<void>): Outcome => {
  const outcome = { resolved: jest.fn(), rejected: jest.fn() };
  promise.then(outcome.resolved, outcome.rejected);

  return outcome;
};

export const expectPending = (outcome: Outcome): void => {
  expect(outcome.resolved).not.toHaveBeenCalled();
  expect(outcome.rejected).not.toHaveBeenCalled();
};

export interface Session {
  ready: Promise<void>;
  session: { kernel: IKernelConnection | null } | null;
  changeKernel: jest.Mock<Promise<void>, [{ name: string }]>;
}

export interface Mock extends MockSessionContext {
  kernel: IKernelConnection;
  session: Session;
  /** Signals a kernel change without changing the kernel of the session. */
  emit: (newValue: IKernelConnection | null) => void;
  /** Gives the session another kernel and signals it. */
  replace: (newValue: IKernelConnection | null) => void;
}

export const createSession = (): Mock => {
  const kernel = createMockKernel();
  const mock = createMockSessionContext(kernel);
  const session = mock.sessionContext as unknown as Session;
  session.changeKernel = jest.fn<Promise<void>, [{ name: string }]>(() =>
    Promise.resolve(),
  );

  const emit = (newValue: IKernelConnection | null): void =>
    mock.kernelChanged.emit({ name: "kernel", oldValue: null, newValue });

  return {
    ...mock,
    kernel,
    session,
    emit,
    replace: (newValue): void => {
      session.session = { kernel: newValue };
      emit(newValue);
    },
  };
};

export const createSetup = (): jest.Mock<Promise<void>, [IKernelConnection]> =>
  jest.fn<Promise<void>, [IKernelConnection]>(() => Promise.resolve());
