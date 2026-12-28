import { Mode } from "../mode";
import {
  blob,
  ContentsModel,
  ContentsSave,
  createCallbacks,
  exportTask,
  Fakes,
  loadSubmission,
  loadTask,
  memoryContents,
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

const autograderPath = "/autograder/autograder.zip";
const studentPath = "/student/task.ipynb";

const decode = (model: ContentsModel | undefined): number[] =>
  Array.from(atob(model?.content as string), (char) => char.charCodeAt(0));

/** Rejects the saves of one kind, folders or files. */
const failing =
  (type: "directory" | "file", error: unknown): ContentsSave =>
  async (_: string, model: ContentsModel): Promise<void> => {
    if (model.type === type) {
      throw error;
    }
  };

/** Loads a task with the given data files and returns the fakes. */
const loadData = async (files: Array<[string, File]>): Promise<Fakes> => {
  const setup = createCallbacks();

  await loadTask(setup.callbacks, { data: new Map(files) });

  return setup;
};

describe("EmbeddedPythonCallbacks writing files", () => {
  beforeEach(() => {
    jest.spyOn(console, "debug").mockImplementation(() => {});
    jest.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe("folders", () => {
    it("should create the parent folder before saving the file", async () => {
      const { callbacks, save } = createCallbacks();

      await loadSubmission(callbacks);

      expect(save.mock.calls.map(([path]) => path)).toEqual([
        "/autograder",
        autograderPath,
        "/student",
        studentPath,
      ]);
      expect(save.mock.calls[0][1]).toEqual({
        type: "directory",
        name: "autograder",
      });
      expect(save.mock.calls[2][1]).toEqual({
        type: "directory",
        name: "student",
      });
    });

    it.each([
      ["status", { status: 409 }],
      ["response status", { response: { status: 409 } }],
    ])(
      "should ignore an existing folder reported by its %s",
      async (_, conflict) => {
        const { callbacks, savedFiles } = createCallbacks({
          save: failing("directory", conflict),
        });

        await expect(loadSubmission(callbacks)).resolves.toBeUndefined();

        expect(savedFiles().map(([path]) => path)).toEqual([
          autograderPath,
          studentPath,
        ]);
      },
    );

    it("should stop the write on any other folder error", async () => {
      const failure = { status: 500 };
      const { callbacks, savedFiles } = createCallbacks({
        save: failing("directory", failure),
      });

      await expect(loadSubmission(callbacks)).rejects.toBe(failure);

      expect(savedFiles()).toEqual([]);
    });

    it("should create each level of a nested path from the top down", async () => {
      const { save } = await loadData([["a/b/c.txt", blob("c")]]);

      const calls = save.mock.calls;
      const file = calls.findIndex(([path]) => path === "/data/a/b/c.txt");

      expect(calls.slice(file - 3, file)).toEqual([
        ["/data", { type: "directory", name: "data" }],
        ["/data/a", { type: "directory", name: "a" }],
        ["/data/a/b", { type: "directory", name: "b" }],
      ]);
    });

    it("should write every entry of a folder in order and nothing for an empty one", async () => {
      const { savedFiles, savedFolders } = await loadData([
        ["1.txt", blob("1")],
        ["2.txt", blob("2")],
      ]);

      expect(savedFiles().map(([path]) => path)).toEqual([
        studentPath,
        autograderPath,
        "/data/1.txt",
        "/data/2.txt",
      ]);
      expect(savedFolders()).not.toContain("/src");
    });

    it("should write a file at the root without creating a folder", async () => {
      const { callbacks, savedFile, savedFolders } = createCallbacks({
        mode: Mode.edit,
      });

      await loadTask(callbacks);

      expect(savedFile("/task.ipynb")?.format).toBe("json");
      expect(savedFolders()).toEqual(["/student", "/autograder"]);
    });
  });

  describe("saving", () => {
    it("should refresh the file browser after every written file", async () => {
      const { callbacks, events } = createCallbacks();

      await loadSubmission(callbacks);

      expect(events).toEqual([
        "save:/autograder",
        `save:${autograderPath}`,
        "refresh",
        "save:/student",
        `save:${studentPath}`,
        "refresh",
      ]);
    });

    it("should pass a failed file save on and skip the refresh", async () => {
      const failure = new Error("disk full");
      const { callbacks, refresh, savedFiles } = createCallbacks({
        save: failing("file", failure),
      });

      await expect(loadSubmission(callbacks)).rejects.toBe(failure);

      expect(refresh).not.toHaveBeenCalled();
      expect(savedFiles().map(([path]) => path)).toEqual([autograderPath]);
    });
  });

  describe("formats", () => {
    it("should save a notebook as parsed json", async () => {
      const { callbacks, savedFile } = createCallbacks();

      await loadSubmission(callbacks, { submission: blob('{"cells":[1]}') });

      expect(savedFile(studentPath)).toEqual({
        type: "file",
        format: "json",
        content: { cells: [1] },
      });
    });

    it("should save a binary file as base64 with its exact bytes", async () => {
      const { callbacks, savedFile } = createCallbacks();

      await loadSubmission(callbacks, {
        autograder: blob([0, 127, 128, 255]),
      });

      expect(savedFile(autograderPath)?.format).toBe("base64");
      expect(decode(savedFile(autograderPath))).toEqual([0, 127, 128, 255]);
    });

    it("should save a .txt file as text", async () => {
      const { savedFile } = await loadData([["notes.txt", blob("h\u00e9llo")]]);

      expect(savedFile("/data/notes.txt")).toEqual({
        type: "file",
        format: "text",
        content: "h\u00e9llo",
      });
    });

    it("should save a plain text blob as text whatever its extension", async () => {
      const { savedFile } = await loadData([
        ["a.ipynb", blob('{ "a": 1 }', "text/plain")],
      ]);

      expect(savedFile("/data/a.ipynb")).toEqual({
        type: "file",
        format: "text",
        content: '{ "a": 1 }',
      });
    });

    it.each([
      ["a json blob with another extension", "meta.cfg", "application/json"],
      ["an untyped .json file", "x.json", ""],
    ])("should save %s as parsed json", async (_, name, type) => {
      const { savedFile } = await loadData([[name, blob('{"a":1}', type)]]);

      expect(savedFile(`/data/${name}`)).toEqual({
        type: "file",
        format: "json",
        content: { a: 1 },
      });
    });

    it.each(["a.py", "C.TXT"])("should save %s as base64", async (name) => {
      const { savedFile } = await loadData([[name, blob("text")]]);

      expect(savedFile(`/data/${name}`)).toEqual({
        type: "file",
        format: "base64",
        content: btoa("text"),
      });
    });

    // Quirk: the extension alone makes the content be parsed.
    it("should fail the whole load on an invalid .json file", async () => {
      const { callbacks, savedFiles } = createCallbacks();

      await expect(
        loadTask(callbacks, {
          data: new Map([
            ["bad.json", blob("{oops")],
            ["ok.txt", blob("ok")],
          ]),
          src: new Map([["s.py", blob("s")]]),
        }),
      ).rejects.toThrow(SyntaxError);

      expect(savedFiles().map(([path]) => path)).toEqual([
        studentPath,
        autograderPath,
      ]);
    });

    it("should save an empty binary file with empty content", async () => {
      const { savedFile } = await loadData([["empty.bin", blob([])]]);

      expect(savedFile("/data/empty.bin")).toEqual({
        type: "file",
        format: "base64",
        content: "",
      });
    });
  });

  describe("large and leftover files", () => {
    // Known bug: the bytes are passed to `String.fromCharCode` as arguments,
    // which overflows the stack. The inner assertion is the correct behavior;
    // this test fails once the bug is fixed.
    it("should write a large binary file (known bug)", async () => {
      const control = createCallbacks();
      await loadSubmission(control.callbacks, {
        autograder: blob(new Array(60_000).fill(7)),
      });
      // control: a smaller file of the same kind is written
      expect(decode(control.savedFile(autograderPath))).toHaveLength(60_000);

      const { callbacks } = createCallbacks();
      const run = loadSubmission(callbacks, {
        autograder: blob(new Array(1024 * 1024).fill(7)),
      });

      await expect(expect(run).resolves.toBeUndefined()).rejects.toThrow(
        "Maximum call stack size exceeded",
      );
    });

    // Quirk: a load does not clear the folders.
    it("should keep the files of an earlier task in the folder (quirk)", async () => {
      const { callbacks } = createCallbacks({
        mode: Mode.edit,
        ...memoryContents(),
      });

      await loadTask(callbacks, { data: new Map([["old.txt", blob("old")]]) });
      await loadTask(callbacks, { data: new Map([["new.txt", blob("new")]]) });
      const exported = await exportTask(callbacks);

      expect(Array.from(exported.data.keys())).toEqual(["old.txt", "new.txt"]);
    });
  });
});
