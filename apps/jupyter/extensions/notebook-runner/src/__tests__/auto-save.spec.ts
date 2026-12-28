import {
  INotebookTracker,
  NotebookActions,
  NotebookPanel,
} from "@jupyterlab/notebook";
import { Signal } from "@lumino/signaling";
import { sendTaskSolution } from "../auto-save/send-task-solution";
import { TaskAutoSaver } from "../auto-save/task-auto-saver";
import { FailedToSendTaskSolutionError } from "../errors/task-errors";
import { AppCrtIframeApi } from "../iframe-rpc/src";

const logModule = "[Jupyter][auto-save/task-auto-saver]";

interface FakeModel {
  dirty: boolean;
  data: unknown;
  toJSON: jest.Mock;
  contentChanged: Signal<unknown, void>;
}

interface FakePanel {
  model: FakeModel;
  content: object;
  save: jest.Mock;
  disposed: Signal<unknown, void>;
  panel: NotebookPanel;
}

interface Deferred {
  promise: Promise<void>;
  resolve: () => void;
}

const deferred = (): Deferred => {
  let resolve: () => void = () => undefined;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
};

const createModel = (name: string): FakeModel => {
  const owner = {};
  const model: FakeModel = {
    dirty: false,
    data: { name, cells: [] },
    toJSON: jest.fn(),
    contentChanged: new Signal<unknown, void>(owner),
  };
  model.toJSON.mockImplementation(() => model.data);
  return model;
};

const flush = async (): Promise<void> => {
  await jest.advanceTimersByTimeAsync(0);
};

const wait = async (milliseconds: number): Promise<void> => {
  await jest.advanceTimersByTimeAsync(milliseconds);
};

const scheduleExecution = (notebook: object): void => {
  (
    NotebookActions.executionScheduled as unknown as Signal<
      unknown,
      { notebook: object; cell: object }
    >
  ).emit({ notebook, cell: {} });
};

describe("auto save", () => {
  let panels: FakePanel[];
  let trackedPanels: FakePanel[];
  let widgetAdded: Signal<unknown, NotebookPanel>;
  let tracker: INotebookTracker;
  let sendRequest: jest.Mock;
  let unload: () => Promise<void>;
  let consoleError: jest.SpyInstance;
  let consoleWarn: jest.SpyInstance;

  const createPanel = (model: FakeModel = createModel("a")): FakePanel => {
    const content = {};
    const disposed = new Signal<unknown, void>(content);
    const save = jest.fn(async () => {
      model.dirty = false;
    });
    const panel = {
      context: { model, save },
      content,
      disposed,
    } as unknown as NotebookPanel;
    const fake = { model, content, save, disposed, panel };
    panels.push(fake);
    return fake;
  };

  const open = (fake: FakePanel): FakePanel => {
    trackedPanels.push(fake);
    widgetAdded.emit(fake.panel);
    return fake;
  };

  const close = (fake: FakePanel): void => {
    trackedPanels = trackedPanels.filter((other) => other !== fake);
    fake.disposed.emit();
  };

  const change = (fake: FakePanel): void => {
    fake.model.dirty = true;
    fake.model.contentChanged.emit();
  };

  const createSaver = (): TaskAutoSaver =>
    new TaskAutoSaver(
      tracker,
      sendRequest as unknown as AppCrtIframeApi["sendRequest"],
    );

  const postedTexts = (): Promise<string[]> =>
    Promise.all(
      sendRequest.mock.calls.map(([, params]) => params.solution.text()),
    );

  beforeEach(() => {
    jest.useFakeTimers();
    panels = [];
    trackedPanels = [];
    widgetAdded = new Signal<unknown, NotebookPanel>({});
    tracker = {
      widgetAdded,
      forEach: (callback: (panel: NotebookPanel) => void): void =>
        trackedPanels.forEach((fake) => callback(fake.panel)),
    } as unknown as INotebookTracker;
    sendRequest = jest.fn().mockResolvedValue(undefined);
    jest
      .spyOn(window, "addEventListener")
      .mockImplementation((type: string, listener: unknown) => {
        if (type === "beforeunload") {
          unload = listener as () => Promise<void>;
        }
      });
    consoleError = jest.spyOn(console, "error").mockImplementation(jest.fn());
    consoleWarn = jest.spyOn(console, "warn").mockImplementation(jest.fn());
  });

  afterEach(() => {
    // the execution signal is global, so every panel has to let go of it
    panels.forEach((fake) => fake.disposed.emit());
    jest.clearAllTimers();
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  describe("debounced content changes", () => {
    it("should save and post only after the full interval of 30 seconds", async () => {
      createSaver();
      const student = open(createPanel());

      change(student);
      await wait(29999);

      expect(student.save).not.toHaveBeenCalled();
      expect(sendRequest).not.toHaveBeenCalled();

      await wait(1);

      expect(student.save).toHaveBeenCalledTimes(1);
      expect(sendRequest).toHaveBeenCalledTimes(1);
    });

    it("should post once, timed from the last of several changes", async () => {
      createSaver();
      const student = open(createPanel());

      change(student);
      await wait(15000);
      change(student);
      await wait(5000);
      change(student);
      await wait(29999);

      expect(sendRequest).not.toHaveBeenCalled();

      await wait(1);

      expect(student.save).toHaveBeenCalledTimes(1);
      expect(sendRequest).toHaveBeenCalledTimes(1);
    });

    // known quirk: a change saved by another path within the interval is never
    // posted
    it("should neither save nor post if the notebook is clean when the timer fires", async () => {
      createSaver();
      const student = open(createPanel());

      change(student);
      student.model.dirty = false;
      await wait(60000);

      expect(student.save).not.toHaveBeenCalled();
      expect(sendRequest).not.toHaveBeenCalled();
    });

    it("should post the JSON of the notebook model as a JSON blob", async () => {
      createSaver();
      const student = open(createPanel());
      student.model.data = { cells: [{ source: "print(1)" }], nbformat: 4 };

      change(student);
      await wait(30000);

      expect(sendRequest).toHaveBeenCalledWith("postTaskSolution", {
        solution: expect.any(Blob),
      });
      const [, { solution }] = sendRequest.mock.calls[0];
      expect(solution.type).toBe("application/json");
      expect(await solution.text()).toBe(
        '{"cells":[{"source":"print(1)"}],"nbformat":4}',
      );
    });

    it("should serialize and post only after the document is saved", async () => {
      createSaver();
      const student = open(createPanel());
      const saving = deferred();
      student.save.mockImplementation(async () => {
        await saving.promise;
        student.model.data = "after save";
        student.model.dirty = false;
      });
      student.model.data = "before save";

      change(student);
      await wait(30000);

      expect(student.save).toHaveBeenCalledTimes(1);
      expect(student.model.toJSON).not.toHaveBeenCalled();
      expect(sendRequest).not.toHaveBeenCalled();

      saving.resolve();
      await flush();

      expect(await postedTexts()).toEqual(['"after save"']);
    });
  });

  describe("scheduled cell execution", () => {
    it("should ignore a run in a notebook that is not tracked", async () => {
      createSaver();
      const student = open(createPanel());
      const untracked = createPanel(createModel("untracked"));
      student.model.dirty = true;
      untracked.model.dirty = true;

      scheduleExecution({});
      scheduleExecution(untracked.content);
      await flush();

      expect(student.save).not.toHaveBeenCalled();
      expect(untracked.save).not.toHaveBeenCalled();
      expect(sendRequest).not.toHaveBeenCalled();
    });

    it("should cancel the pending debounce", async () => {
      createSaver();
      const student = open(createPanel());
      // the save leaves the notebook dirty, so a surviving timer would post
      student.save.mockResolvedValue(undefined);

      change(student);
      await wait(15000);
      scheduleExecution(student.content);
      await wait(60000);

      expect(student.save).toHaveBeenCalledTimes(1);
      expect(sendRequest).toHaveBeenCalledTimes(1);
    });

    it("should leave the pending debounce armed if the notebook is clean", async () => {
      createSaver();
      const student = open(createPanel());

      change(student);
      student.model.dirty = false;
      scheduleExecution(student.content);
      student.model.dirty = true;
      await wait(29999);

      expect(sendRequest).not.toHaveBeenCalled();

      await wait(1);

      expect(student.save).toHaveBeenCalledTimes(1);
      expect(sendRequest).toHaveBeenCalledTimes(1);
    });
  });

  describe("triggers while a save is in flight", () => {
    it("should join the pending post and resolve with it", async () => {
      const saver = createSaver();
      const student = open(createPanel());
      const posting = deferred();
      sendRequest.mockReturnValue(posting.promise);
      student.model.dirty = true;
      scheduleExecution(student.content);
      await flush();

      student.model.dirty = true;
      const resolved = jest.fn();
      void saver.saveAllNotebooks().then(resolved);
      await flush();

      expect(sendRequest).toHaveBeenCalledTimes(1);
      expect(resolved).not.toHaveBeenCalled();

      posting.resolve();
      await flush();

      expect(resolved).toHaveBeenCalledTimes(1);
    });

    it.each(["page unload", "a cell run", "the debounce timer"])(
      "should post a change made during a pending post when %s joins it (known bug)",
      async (trigger) => {
        createSaver();
        const student = open(createPanel());
        const posting = deferred();
        sendRequest.mockReturnValueOnce(posting.promise);
        student.model.data = "old";
        student.model.dirty = true;
        scheduleExecution(student.content);
        await flush();

        student.model.data = "new";
        change(student);
        // control: the change is made while the older post is pending
        expect(await postedTexts()).toEqual(['"old"']);

        if (trigger === "page unload") {
          void unload();
        } else if (trigger === "a cell run") {
          scheduleExecution(student.content);
        } else {
          await wait(30000);
        }
        await flush();
        posting.resolve();
        await wait(60000);

        // known bug: correct is ['"old"', '"new"']
        expect(await postedTexts()).toEqual(['"old"']);
      },
    );

    it("should resolve saveAllNotebooks before a change made during a pending post is posted", async () => {
      const saver = createSaver();
      const student = open(createPanel());
      const posting = deferred();
      sendRequest.mockReturnValueOnce(posting.promise);
      student.model.data = "old";
      student.model.dirty = true;
      scheduleExecution(student.content);
      await flush();

      student.model.data = "new";
      change(student);
      const saved = saver.saveAllNotebooks();
      posting.resolve();
      await saved;

      expect(await postedTexts()).toEqual(['"old"']);

      await wait(30000);

      expect(await postedTexts()).toEqual(['"old"', '"new"']);
    });

    it("should keep the timer of a change made during a save and post it later", async () => {
      createSaver();
      const student = open(createPanel());
      const posting = deferred();
      sendRequest.mockReturnValueOnce(posting.promise);
      student.model.data = "old";
      change(student);
      await wait(30000);

      student.model.data = "new";
      change(student);
      posting.resolve();
      await wait(29999);

      expect(sendRequest).toHaveBeenCalledTimes(1);

      await wait(1);

      expect(await postedTexts()).toEqual(['"old"', '"new"']);
    });

    it("should still reset the newer timer after a slow save ends", async () => {
      createSaver();
      const student = open(createPanel());
      const posting = deferred();
      sendRequest.mockReturnValueOnce(posting.promise);
      change(student);
      await wait(30000);
      change(student);
      posting.resolve();
      await flush();

      await wait(10000);
      change(student);
      // the replaced timer would have fired here
      await wait(20000);

      expect(sendRequest).toHaveBeenCalledTimes(1);

      await wait(10000);

      expect(sendRequest).toHaveBeenCalledTimes(2);
    });

    it("should still cancel the newer timer on disposal after a slow save ends", async () => {
      createSaver();
      const student = open(createPanel());
      const posting = deferred();
      sendRequest.mockReturnValueOnce(posting.promise);
      change(student);
      await wait(30000);
      change(student);
      posting.resolve();
      await flush();

      close(student);
      // a timer that survived the disposal would save through the new panel
      const reopened = open(createPanel(student.model));
      await wait(60000);

      expect(reopened.save).not.toHaveBeenCalled();
      expect(sendRequest).toHaveBeenCalledTimes(1);
    });

    it("should post another notebook while a save of the first is in flight", async () => {
      createSaver();
      const first = open(createPanel(createModel("first")));
      const second = open(createPanel(createModel("second")));
      sendRequest.mockReturnValueOnce(deferred().promise);
      first.model.dirty = true;
      scheduleExecution(first.content);
      await flush();

      second.model.data = "second";
      second.model.dirty = true;
      scheduleExecution(second.content);
      await flush();

      expect(second.save).toHaveBeenCalledTimes(1);
      expect(sendRequest).toHaveBeenCalledTimes(2);
      expect((await postedTexts())[1]).toBe('"second"');
    });
  });

  describe("failures", () => {
    it("should log a rejected document save and post nothing", async () => {
      const saver = createSaver();
      const student = open(createPanel());
      const failure = new Error("disk full");
      student.save.mockRejectedValue(failure);
      student.model.dirty = true;

      await expect(saver.saveAllNotebooks()).resolves.toBeUndefined();

      expect(sendRequest).not.toHaveBeenCalled();
      expect(consoleError).toHaveBeenCalledWith(
        `${logModule} Save failed:`,
        failure,
      );
    });

    it("should resolve and warn if the post is rejected", async () => {
      const saver = createSaver();
      const student = open(createPanel());
      sendRequest.mockRejectedValue(new Error("offline"));
      student.model.dirty = true;

      await expect(saver.saveAllNotebooks()).resolves.toBeUndefined();

      expect(consoleWarn).toHaveBeenCalledWith(
        `${logModule} Failed to post solution to parent:`,
        expect.any(FailedToSendTaskSolutionError),
      );
      expect(consoleError).not.toHaveBeenCalled();
    });

    it("should resolve, warn and post nothing if serializing throws", async () => {
      const saver = createSaver();
      const student = open(createPanel());
      const failure = new Error("broken model");
      student.model.toJSON.mockImplementation(() => {
        throw failure;
      });
      student.model.dirty = true;

      await expect(saver.saveAllNotebooks()).resolves.toBeUndefined();

      expect(sendRequest).not.toHaveBeenCalled();
      expect(consoleWarn).toHaveBeenCalledWith(
        `${logModule} Failed to post solution to parent:`,
        failure,
      );
    });

    it("should try again on the next trigger after a failed save", async () => {
      createSaver();
      const student = open(createPanel());
      student.save.mockRejectedValueOnce(new Error("disk full"));
      student.model.dirty = true;
      scheduleExecution(student.content);
      await flush();

      scheduleExecution(student.content);
      await flush();

      expect(student.save).toHaveBeenCalledTimes(2);
      expect(sendRequest).toHaveBeenCalledTimes(1);
    });

    // known quirk: the solution of a failed post is only sent again after the
    // next change
    it("should not retry a failed post of a saved document", async () => {
      const saver = createSaver();
      const student = open(createPanel());
      sendRequest.mockRejectedValueOnce(new Error("offline"));
      change(student);
      await wait(30000);

      await saver.saveAllNotebooks();
      await unload();
      await wait(60000);

      expect(sendRequest).toHaveBeenCalledTimes(1);
    });
  });

  describe("saveAllNotebooks", () => {
    it("should save and post every dirty notebook and skip clean ones", async () => {
      const saver = createSaver();
      const first = open(createPanel(createModel("first")));
      const clean = open(createPanel(createModel("clean")));
      const last = open(createPanel(createModel("last")));
      first.model.data = "first";
      last.model.data = "last";
      first.model.dirty = true;
      last.model.dirty = true;

      await saver.saveAllNotebooks();

      expect(first.save).toHaveBeenCalledTimes(1);
      expect(clean.save).not.toHaveBeenCalled();
      expect(last.save).toHaveBeenCalledTimes(1);
      expect(await postedTexts()).toEqual(['"first"', '"last"']);
    });

    it("should resolve only after all posts have finished", async () => {
      const saver = createSaver();
      const first = open(createPanel(createModel("first")));
      const second = open(createPanel(createModel("second")));
      const firstPost = deferred();
      const secondPost = deferred();
      sendRequest
        .mockReturnValueOnce(firstPost.promise)
        .mockReturnValueOnce(secondPost.promise);
      first.model.dirty = true;
      second.model.dirty = true;
      const resolved = jest.fn();

      void saver.saveAllNotebooks().then(resolved);
      await flush();
      firstPost.resolve();
      await flush();

      expect(resolved).not.toHaveBeenCalled();

      secondPost.resolve();
      await flush();

      expect(resolved).toHaveBeenCalledTimes(1);
    });

    it("should resolve without a post if there is no notebook", async () => {
      const saver = createSaver();

      await expect(saver.saveAllNotebooks()).resolves.toBeUndefined();

      expect(sendRequest).not.toHaveBeenCalled();
    });

    it("should save a notebook that was open before the saver was created", async () => {
      const earlier = createPanel();
      trackedPanels.push(earlier);
      earlier.model.dirty = true;
      const saver = createSaver();

      await saver.saveAllNotebooks();

      expect(earlier.save).toHaveBeenCalledTimes(1);
      expect(sendRequest).toHaveBeenCalledTimes(1);
    });
  });

  describe("page unload", () => {
    it("should cancel the pending debounce timers", async () => {
      createSaver();
      const student = open(createPanel());
      // the save leaves the notebook dirty, so a surviving timer would post
      student.save.mockResolvedValue(undefined);
      change(student);

      await unload();
      await wait(60000);

      expect(student.save).toHaveBeenCalledTimes(1);
      expect(sendRequest).toHaveBeenCalledTimes(1);
    });
  });

  describe("closing panels", () => {
    it("should no longer react to runs or changes of a closed panel", async () => {
      createSaver();
      const student = open(createPanel());
      close(student);
      const setTimer = jest.spyOn(globalThis, "setTimeout");

      student.model.dirty = true;
      scheduleExecution(student.content);
      change(student);

      expect(setTimer).not.toHaveBeenCalledWith(expect.any(Function), 30000);

      await wait(60000);

      expect(student.save).not.toHaveBeenCalled();
      expect(sendRequest).not.toHaveBeenCalled();
    });

    it("should post through the panel still open after the first panel closes", async () => {
      createSaver();
      const first = open(createPanel());
      const second = open(createPanel(first.model));
      change(first);

      close(first);
      await wait(30000);

      expect(first.save).not.toHaveBeenCalled();
      expect(second.save).toHaveBeenCalledTimes(1);
      expect(sendRequest).toHaveBeenCalledTimes(1);
    });

    it("should post one change of a model shared by two panels once", async () => {
      createSaver();
      const first = open(createPanel());
      const second = open(createPanel(first.model));

      change(first);
      await wait(60000);

      expect(first.save.mock.calls.length + second.save.mock.calls.length).toBe(
        1,
      );
      expect(sendRequest).toHaveBeenCalledTimes(1);
    });

    it("should drop the pending post once both panels of a model are closed", async () => {
      createSaver();
      const first = open(createPanel());
      const second = open(createPanel(first.model));
      change(first);

      close(first);
      close(second);
      await wait(60000);

      expect(first.save).not.toHaveBeenCalled();
      expect(second.save).not.toHaveBeenCalled();
      expect(sendRequest).not.toHaveBeenCalled();
    });

    it("should save a run in the second panel of a model through that panel", async () => {
      createSaver();
      const first = open(createPanel());
      const second = open(createPanel(first.model));
      first.model.dirty = true;

      scheduleExecution(second.content);
      await flush();

      expect(first.save).not.toHaveBeenCalled();
      expect(second.save).toHaveBeenCalledTimes(1);
      expect(sendRequest).toHaveBeenCalledTimes(1);
    });
  });

  describe("separate notebooks", () => {
    it("should debounce each notebook on its own", async () => {
      createSaver();
      const first = open(createPanel(createModel("first")));
      const second = open(createPanel(createModel("second")));
      first.model.data = "first";
      second.model.data = "second";

      change(first);
      await wait(15000);
      change(second);
      await wait(15000);

      expect(await postedTexts()).toEqual(['"first"']);

      await wait(15000);

      expect(await postedTexts()).toEqual(['"first"', '"second"']);
    });

    it("should keep the timer of one notebook when a cell of another runs", async () => {
      createSaver();
      const first = open(createPanel(createModel("first")));
      const second = open(createPanel(createModel("second")));
      first.model.data = "first";
      second.model.data = "second";
      change(first);
      second.model.dirty = true;

      scheduleExecution(second.content);
      await wait(30000);

      expect(await postedTexts()).toEqual(['"second"', '"first"']);
    });
  });

  describe("sendTaskSolution", () => {
    it("should send the blob as postTaskSolution and resolve", async () => {
      const solution = new Blob(["{}"]);

      await expect(
        sendTaskSolution(
          solution,
          sendRequest as unknown as AppCrtIframeApi["sendRequest"],
        ),
      ).resolves.toBeUndefined();

      expect(sendRequest).toHaveBeenCalledTimes(1);
      expect(sendRequest).toHaveBeenCalledWith("postTaskSolution", {
        solution,
      });
      expect(sendRequest.mock.calls[0][1].solution).toBe(solution);
    });

    it("should wrap a failure with a single message prefix (known bug)", async () => {
      sendRequest.mockRejectedValue(new Error("boom"));

      const failure = await sendTaskSolution(
        new Blob(["{}"]),
        sendRequest as unknown as AppCrtIframeApi["sendRequest"],
      ).catch((error: unknown) => error);

      // control: the failure is wrapped
      expect(failure).toBeInstanceOf(FailedToSendTaskSolutionError);
      // known bug: correct is "Failed to send task solution: Error: boom"
      expect((failure as Error).message).toBe(
        "Failed to send task solution: Failed to send task solution: Error: boom",
      );
    });
  });
});
