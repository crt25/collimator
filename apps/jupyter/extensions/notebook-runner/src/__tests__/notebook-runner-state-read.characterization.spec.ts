import { PythonExecutionError } from "../errors/kernel-errors";
import { FileNotFoundError } from "../errors/task-errors";
import { NotebookRunnerState } from "../notebook-runner-state";
import { createDeferred, expectPending, track } from "./helpers/kernel-setup";
import {
  commMessage,
  createState,
  openComm,
  OpenedComm,
  watchedMessage,
} from "./helpers/runner-state";
import { MockSessionContext } from "./helpers/session-context";
import type { IKernelConnection } from "@jupyterlab/services/lib/kernel/kernel";

jest.mock("../packages", () => ({
  installOtter: jest.fn(),
  installNbConvert: jest.fn(),
}));

jest.mock("@jupyterlab/apputils", () => ({
  SessionContext: jest.requireActual<
    typeof import("./helpers/session-context")
  >("./helpers/session-context").MockSessionContext,
}));

const { SessionContext } = jest.requireMock<{
  SessionContext: typeof MockSessionContext;
}>("@jupyterlab/apputils");

const path = "/student/x.ipynb";
const ok = { content: { status: "ok" } };

interface Up extends OpenedComm {
  state: NotebookRunnerState;
  kernel: IKernelConnection;
  execute: jest.Mock;
}

/** A prepared state on fake timers whose kernel runs nothing by itself. */
const stateUp = async (): Promise<Up> => {
  const state = createState();
  const kernel = await state.getOtterKernel();
  const comm = openComm(kernel);
  const execute = jest.mocked(kernel.requestExecute) as unknown as jest.Mock;
  execute.mockReset().mockReturnValue({ done: Promise.resolve(ok) });
  jest.useFakeTimers();

  return { state, kernel, execute, ...comm };
};

/** Lets the next execution send the given data before it finishes. */
const answer = (
  { execute, deliver }: Up,
  data: unknown,
  reply: object = ok,
): void => {
  execute.mockImplementationOnce(() => {
    void deliver(commMessage(data));
    return { done: Promise.resolve(reply) };
  });
};

const errorReply = (ename: string, evalue: string): object => ({
  content: { status: "error", ename, evalue },
});

const flush = (): Promise<void> => jest.advanceTimersByTimeAsync(0).then();

beforeEach(() => {
  SessionContext.reset();
  jest.spyOn(console, "debug").mockImplementation(() => {});
  jest.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe("NotebookRunnerState reading files", () => {
  it("should parse the JSON that the kernel sends for the file", async () => {
    const up = await stateUp();
    answer(up, { results: '{"a":1}' });

    await expect(
      up.state.readJsonFromVirtualFilesystem(up.kernel, path),
    ).resolves.toEqual({ a: 1 });

    expect(up.execute.mock.calls).toEqual([
      [
        {
          code: `
with open("/student/x.ipynb", "r", encoding="utf-8") as f:
  json_content = f.read()

comm = Comm(target_name='notebook-runner')
comm.send(data={'results': json_content})
`,
        },
        undefined,
      ],
    ]);
  });

  it("should return the base64 content that the kernel sends", async () => {
    const up = await stateUp();
    answer(up, { results: "UEsDBA==" });

    await expect(
      up.state.readBinaryFromVirtualFilesystem(up.kernel, path),
    ).resolves.toBe("UEsDBA==");

    expect(up.execute.mock.calls[0][0].code).toBe(`
import base64

with open("/student/x.ipynb", "rb") as f:
  binary_content = f.read()

base64_content = base64.b64encode(binary_content).decode("utf-8")

comm = Comm(target_name='notebook-runner')
comm.send(data={'results': base64_content})
`);
  });

  it("should reject results that are not JSON with a SyntaxError", async () => {
    const up = await stateUp();
    answer(up, { results: "not json" });

    await expect(
      up.state.readJsonFromVirtualFilesystem(up.kernel, path),
    ).rejects.toThrow(SyntaxError);
  });

  it.each([
    [{ results: 5 }, 'Invalid results message: {"results":5}'],
    [{}, "Invalid results message: {}"],
  ])("should refuse the message %j", async (data, text) => {
    const up = await stateUp();
    answer(up, data);

    await expect(
      up.state.readBinaryFromVirtualFilesystem(up.kernel, path),
    ).rejects.toThrow(new Error(text));
  });

  it("should treat an empty result as a result", async () => {
    const up = await stateUp();
    answer(up, { results: "" });
    answer(up, { results: "" });

    await expect(
      up.state.readBinaryFromVirtualFilesystem(up.kernel, path),
    ).resolves.toBe("");
    await expect(
      up.state.readJsonFromVirtualFilesystem(up.kernel, path),
    ).rejects.toThrow(SyntaxError);
  });

  it("should take a result that arrives after the execution has finished", async () => {
    const up = await stateUp();

    const read = up.state.readBinaryFromVirtualFilesystem(up.kernel, path);
    const outcome = track(read.then(() => {}));
    await flush();
    expectPending(outcome);
    await up.deliver(commMessage({ results: "late" }));

    await expect(read).resolves.toBe("late");
  });

  it("should leave no timer and no listener after a successful read", async () => {
    const up = await stateUp();
    answer(up, { results: "data" });
    await up.state.readBinaryFromVirtualFilesystem(up.kernel, path);
    const next = watchedMessage({ results: "again" });

    await up.deliver(next.message);

    expect(jest.getTimerCount()).toBe(0);
    expect(next.read).not.toHaveBeenCalled();
  });

  it("should time out 60 seconds after an execution that sent nothing", async () => {
    const up = await stateUp();
    const read = up.state.readBinaryFromVirtualFilesystem(up.kernel, path);
    const outcome = track(read.then(() => {}));

    await jest.advanceTimersByTimeAsync(59_999);
    expectPending(outcome);
    await jest.advanceTimersByTimeAsync(1);

    expect(outcome.rejected).toHaveBeenCalledWith(
      new Error("Timeout waiting for reading /student/x.ipynb"),
    );
  });

  it.each([
    [
      "FileNotFoundError",
      "[Errno 2] No such file or directory: '/student/x'",
      new FileNotFoundError("/student/x"),
      FileNotFoundError,
    ],
    [
      "PermissionError",
      "denied",
      new PythonExecutionError("PermissionError", "denied"),
      PythonExecutionError,
    ],
  ])(
    "should reject with the error of a %s and clean up",
    async (ename, evalue, expected, errorClass) => {
      const up = await stateUp();
      up.execute.mockReturnValueOnce({
        done: Promise.resolve(errorReply(ename, evalue)),
      });

      const error: unknown = await up.state
        .readBinaryFromVirtualFilesystem(up.kernel, path)
        .catch((e) => e);
      const later = watchedMessage({ results: "late" });
      await up.deliver(later.message);

      expect(error).toBeInstanceOf(errorClass);
      expect(error).toEqual(expected);
      expect(jest.getTimerCount()).toBe(0);
      expect(later.read).not.toHaveBeenCalled();
    },
  );

  it("should describe a rejection that is not an Error", async () => {
    const up = await stateUp();
    up.execute.mockImplementationOnce(() => ({ done: Promise.reject("boom") }));

    await expect(
      up.state.readBinaryFromVirtualFilesystem(up.kernel, path),
    ).rejects.toThrow(
      new Error("Error executing code to read /student/x.ipynb: boom"),
    );
  });

  // Quirk, to be decided: the execution failed, but the result counts.
  it("should keep a result although the execution fails afterwards", async () => {
    const up = await stateUp();
    answer(up, { results: "partial" }, errorReply("OSError", "disk"));

    await expect(
      up.state.readBinaryFromVirtualFilesystem(up.kernel, path),
    ).resolves.toBe("partial");
  });

  // Quirk, to be decided: nothing ties a message to the read that asked for it.
  it("should give two overlapping reads the first result", async () => {
    const up = await stateUp();
    const running = createDeferred();
    up.execute.mockReturnValue({ done: running.promise.then(() => ok) });

    const first = up.state.readBinaryFromVirtualFilesystem(up.kernel, "/a");
    const second = up.state.readBinaryFromVirtualFilesystem(up.kernel, "/b");
    await up.deliver(commMessage({ results: "A" }));
    await up.deliver(commMessage({ results: "B" }));
    running.resolve();

    await expect(Promise.all([first, second])).resolves.toEqual(["A", "A"]);
  });

  // Known bug: a read is to time out after 60 seconds, while the execution is
  // still running it does not. The inner assertion is the correct behavior; this
  // test fails once the bug is fixed.
  it("should time out while the execution is still running (known bug)", async () => {
    const up = await stateUp();
    const running = createDeferred();
    up.execute.mockReturnValueOnce({ done: running.promise });
    const read = up.state.readBinaryFromVirtualFilesystem(up.kernel, path);
    const outcome = track(read.then(() => {}));

    // Not the asynchronous variant: the timer rejects a promise that has no
    // handler yet, which Jest would report before the execution ends below.
    jest.advanceTimersByTime(60_000);
    for (let i = 0; i < 10; i++) {
      await Promise.resolve();
    }
    // control: the 60 seconds are over, the timer has fired
    expect(jest.getTimerCount()).toBe(0);
    expect(() => expect(outcome.rejected).toHaveBeenCalled()).toThrow();

    // once the execution fails, the caller gets the timeout instead of its error
    running.reject(new Error("kernel died"));
    await expect(read).rejects.toThrow(
      new Error("Timeout waiting for reading /student/x.ipynb"),
    );
  });

  // Known bug: a read that timed out is to stop listening, as a failed one does.
  // The inner assertion is the correct behavior; this test fails once it holds.
  it("should stop listening when the read times out (known bug)", async () => {
    const up = await stateUp();
    const read = up.state.readBinaryFromVirtualFilesystem(up.kernel, path);
    const rejection = expect(read).rejects.toThrow("Timeout waiting");
    await jest.advanceTimersByTimeAsync(60_000);
    await rejection;
    const late = watchedMessage({ results: "late" });
    const later = watchedMessage({ results: "later" });

    await up.deliver(late.message);
    await up.deliver(later.message);

    // control: the late message removes the listener that was left behind
    expect(later.read).not.toHaveBeenCalled();
    expect(() => expect(late.read).not.toHaveBeenCalled()).toThrow();
    await expect(read).rejects.toThrow("Timeout waiting");
  });
});
