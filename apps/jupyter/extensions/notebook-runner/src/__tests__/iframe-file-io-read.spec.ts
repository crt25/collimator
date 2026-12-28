import * as TaskConverter from "../task-converter";
import {
  answerFrom,
  ContentsModel,
  createCallbacks,
  exportTask,
  folder,
  textFile,
} from "./helpers/iframe-api";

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
jest.mock("../command", () => ({
  runAssignCommand: "notebook-runner:run-assign",
  runGradingCommand: "notebook-runner:run-grading",
}));
jest.mock("../ui-blocker", () => ({ blockUserInterface: jest.fn() }));

const studentTask = "/student/task.ipynb";

/** Reads the student notebook through `getSubmission`. */
const readFile = async (model: ContentsModel): Promise<Blob> => {
  const { callbacks } = createCallbacks({
    get: answerFrom({ [studentTask]: model }),
  });

  return (await callbacks.getSubmission()).file;
};

const bytesOf = async (file: Blob): Promise<number[]> =>
  Array.from(new Uint8Array(await file.arrayBuffer()));

const base64Of = (bytes: number[]): string =>
  btoa(String.fromCharCode(...bytes));

/** A workspace with a task notebook plus the given entries. */
const exportFrom = (
  answers: Record<string, ContentsModel | { reject: unknown }>,
): Promise<TaskConverter.GenericNotebookTask> =>
  exportTask(
    createCallbacks({
      get: answerFrom({ "/task.ipynb": textFile("task"), ...answers }),
    }).callbacks,
  );

const keys = (files: Map<string, unknown>): string[] =>
  Array.from(files.keys());

describe("EmbeddedPythonCallbacks reading files", () => {
  beforeEach(() => {
    jest.spyOn(console, "debug").mockImplementation(() => {});
    jest.spyOn(console, "warn").mockImplementation(() => {});
    jest.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe("a single file", () => {
    it("should read a text file as a plain text blob", async () => {
      const file = await readFile(textFile("h\u00e9llo"));

      expect(file.type).toBe("text/plain");
      expect(await file.text()).toBe("h\u00e9llo");
    });

    it("should read a json file as compact serialized JSON", async () => {
      const file = await readFile({ format: "json", content: { cells: [] } });

      expect(file.type).toBe("application/json");
      expect(await file.text()).toBe('{"cells":[]}');
    });

    it("should decode a base64 file byte for byte and keep its mimetype", async () => {
      const file = await readFile({
        format: "base64",
        content: base64Of([0, 127, 128, 255]),
        mimetype: "image/png",
      });

      expect(await bytesOf(file)).toEqual([0, 127, 128, 255]);
      expect(file.type).toBe("image/png");
    });

    it("should give a base64 file without mimetype the generic type", async () => {
      const file = await readFile({
        format: "base64",
        content: base64Of([1]),
        mimetype: null,
      });

      expect(file.type).toBe("application/octet-stream");
    });

    it("should fail on an unknown content format", async () => {
      await expect(readFile({ format: "yaml", content: "" })).rejects.toThrow(
        "Unsupported content format: yaml",
      );
    });

    it("should pass a read failure of a requested file on to the caller", async () => {
      const failure = new Error("server down");
      const { callbacks } = createCallbacks({
        get: answerFrom({ "/task.ipynb": { reject: failure } }),
      });
      const build = jest.spyOn(TaskConverter, "exportExternalCustomTask");

      await expect(exportTask(callbacks)).rejects.toBe(failure);
      expect(build).not.toHaveBeenCalled();
    });

    it("should request a file with its content", async () => {
      const { callbacks, get } = createCallbacks({
        get: answerFrom({ [studentTask]: textFile("x") }),
      });

      await callbacks.getSubmission();

      expect(get).toHaveBeenCalledWith(studentTask, { content: true });
    });
  });

  describe("the shared folders", () => {
    it("should export each shared folder into its own map by file name", async () => {
      const task = await exportFrom({
        "/data": folder(["d.txt", "file"]),
        "/data/d.txt": textFile("data"),
        "/grading_data": folder(["gd.txt", "file"]),
        "/grading_data/gd.txt": textFile("grading data"),
        "/src": folder(["s.py", "file"]),
        "/src/s.py": textFile("src"),
        "/grading_src": folder(["gs.py", "file"]),
        "/grading_src/gs.py": textFile("grading src"),
      });

      const contents = async (files: Map<string, Blob>): Promise<string[][]> =>
        Promise.all(
          Array.from(files, async ([name, file]) => [name, await file.text()]),
        );

      expect(await contents(task.data)).toEqual([["d.txt", "data"]]);
      expect(await contents(task.gradingData)).toEqual([
        ["gd.txt", "grading data"],
      ]);
      expect(await contents(task.src)).toEqual([["s.py", "src"]]);
      expect(await contents(task.gradingSrc)).toEqual([
        ["gs.py", "grading src"],
      ]);
    });

    it("should read a notebook item like a file", async () => {
      const task = await exportFrom({
        "/src": folder(["n.ipynb", "notebook"]),
        "/src/n.ipynb": { format: "json", content: { cells: [] } },
      });

      expect(keys(task.src)).toEqual(["n.ipynb"]);
      expect(await task.src.get("n.ipynb")?.text()).toBe('{"cells":[]}');
    });

    it("should read subfolders recursively with relative keys", async () => {
      const task = await exportFrom({
        "/data": folder(["sub", "directory"]),
        "/data/sub": folder(["deeper", "directory"]),
        "/data/sub/deeper": folder(["f.txt", "file"]),
        "/data/sub/deeper/f.txt": textFile("deep"),
      });

      expect(keys(task.data)).toEqual(["sub/deeper/f.txt"]);
      expect(await task.data.get("sub/deeper/f.txt")?.text()).toBe("deep");
    });

    it("should export a missing folder as empty", async () => {
      const task = await exportFrom({
        "/data": folder(["a", "file"]),
        "/data/a": textFile("a"),
      });

      expect(keys(task.data)).toEqual(["a"]);
      expect(task.gradingSrc.size).toBe(0);
    });

    it("should export a folder path that is a file as empty", async () => {
      const task = await exportFrom({
        "/data": {
          type: "file",
          format: "text",
          content: [{ name: "x", type: "file" }],
        },
        "/data/x": textFile("x"),
      });

      expect(task.data.size).toBe(0);
    });

    it("should export an empty folder as an empty map", async () => {
      const task = await exportFrom({ "/data": folder() });

      expect(task.data.size).toBe(0);
    });

    it("should skip an unsupported item type with a warning", async () => {
      const task = await exportFrom({
        "/data": folder(["a", "file"], ["link", "symlink"], ["c", "file"]),
        "/data/a": textFile("a"),
        "/data/link": textFile("link"),
        "/data/c": textFile("c"),
      });

      expect(keys(task.data)).toEqual(["a", "c"]);
      expect(console.warn).toHaveBeenCalledWith(
        expect.stringContaining(
          "Unsupported item type in folder /data: symlink",
        ),
      );
    });

    // Known bug: a file that cannot be read ends the read of its folder, and
    // the export still succeeds. The inner assertion is the correct behavior
    // (no later file is lost); this test fails once the bug is fixed.
    it.each([
      ["cannot be read", { reject: { status: 500 } }],
      ["has an unknown format", { format: "yaml", content: "" }],
    ])(
      "should not lose the files after a file that %s (known bug)",
      async (_, broken) => {
        const task = await exportFrom({
          "/data": folder(["a", "file"], ["b", "file"], ["c", "file"]),
          "/data/a": textFile("a"),
          "/data/b": broken,
          "/data/c": textFile("c"),
        });

        // control: the folder was listed and read up to the broken file
        expect(task.data.has("a")).toBe(true);

        expect(() => expect(task.data.has("c")).toBe(true)).toThrow();
      },
    );

    // Quirk: the export succeeds although a file of the subfolder was not read.
    it("should keep the parent entries when a subfolder fails", async () => {
      const task = await exportFrom({
        "/data": folder(["sub", "directory"], ["z.txt", "file"]),
        "/data/sub": folder(["broken", "file"]),
        "/data/sub/broken": { reject: new Error("gone") },
        "/data/z.txt": textFile("z"),
      });

      expect(keys(task.data)).toEqual(["z.txt"]);
    });

    // Known bug: a server error on a listing is treated like a missing folder.
    // The inner assertion is the correct behavior (the export fails); this test
    // fails once the bug is fixed.
    it("should fail the export after a server error on a listing (known bug)", async () => {
      const failure = { status: 500 };
      const { callbacks } = createCallbacks({
        get: answerFrom({
          "/task.ipynb": textFile("task"),
          "/data": { reject: failure },
          "/src": folder(["s.py", "file"]),
          "/src/s.py": textFile("src"),
        }),
      });
      const run = exportTask(callbacks);

      // control: the other folders are exported
      expect(keys((await run).src)).toEqual(["s.py"]);

      await expect(expect(run).rejects.toBe(failure)).rejects.toThrow(
        "Received promise resolved instead of rejected",
      );
    });
  });
});
