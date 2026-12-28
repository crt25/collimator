import {
  createMockKernel,
  createMockSignal,
  flushMacrotask,
  KernelChangedArgs,
  MockSignal,
} from "./kernel";
import type {
  IKernelConnection,
  Status,
} from "@jupyterlab/services/lib/kernel/kernel";

/**
 * A stand-in for the JupyterLab session context that gets a new kernel on every
 * initialization. Use it as the `SessionContext` of `@jupyterlab/apputils`.
 */
export class MockSessionContext {
  static instances: MockSessionContext[] = [];

  /** Creates the kernel of a session, replace it to prepare special kernels. */
  static createKernel: (id: string) => IKernelConnection = createMockKernel;

  static reset(): void {
    MockSessionContext.instances = [];
    MockSessionContext.createKernel = createMockKernel;
  }

  readonly kernelChanged: MockSignal<MockSessionContext, KernelChangedArgs> =
    createMockSignal(this as MockSessionContext);
  readonly statusChanged: MockSignal<MockSessionContext, Status> =
    createMockSignal(this as MockSessionContext);
  readonly disposed: MockSignal<MockSessionContext, void> = createMockSignal(
    this as MockSessionContext,
  );
  readonly ready = Promise.resolve();

  isDisposed = false;
  session: { kernel: IKernelConnection } | null = null;

  constructor(readonly options: Record<string, unknown> = {}) {
    MockSessionContext.instances.push(this);
  }

  async initialize(): Promise<boolean> {
    // take a macrotask like the real thing does
    await flushMacrotask();

    this.session = {
      kernel: MockSessionContext.createKernel(
        `kernel-${MockSessionContext.instances.length}`,
      ),
    };

    return false;
  }

  async restartKernel(): Promise<void> {
    this.statusChanged.emit("restarting");
    await flushMacrotask();
    this.signalKernel();
  }

  async startKernel(): Promise<void> {
    this.session = { kernel: createMockKernel("started") };
    this.signalKernel();
  }

  dispose(): void {
    this.isDisposed = true;
    this.disposed.emit();
  }

  /** Signals the current kernel of the session as changed. */
  signalKernel(): void {
    const kernel = this.session?.kernel ?? null;

    this.kernelChanged.emit({
      name: "kernel",
      oldValue: kernel,
      newValue: kernel,
    });
  }
}
