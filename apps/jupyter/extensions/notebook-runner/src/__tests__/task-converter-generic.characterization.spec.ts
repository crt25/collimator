import {
  InvalidTaskBlobError,
  MissingRequiredFilesError,
} from "../errors/task-errors";
import * as TaskConverter from "../task-converter";
import { archiveOf, Entries, installNodeBlobReader } from "./helpers/archives";
import { expectError } from "./helpers/common";

const importGeneric = async (
  entries: Entries,
): Promise<TaskConverter.GenericNotebookTask> =>
  TaskConverter.importGenericNotebookTask(await archiveOf(entries));

let restoreReader: () => void;

beforeAll(() => {
  restoreReader = installNodeBlobReader();
});

afterAll(() => {
  restoreReader();
});

describe("importGenericNotebookTask", () => {
  it("should match an empty task file regardless of case", async () => {
    const task = await importGeneric({ "TASK.IPYNB": "" });

    expect(task.taskFile.size).toBe(0);
  });

  it.each<[string, Entries]>([
    ["has only a data file", { "data/file.txt": "x" }],
    ["is empty", {}],
  ])("should reject an archive that %s", async (_, entries) => {
    const error = await expectError(
      () => importGeneric(entries),
      MissingRequiredFilesError,
    );

    expect(error.format).toBe("GenericNotebook");
    expect(error.requiredFiles).toEqual(["task.ipynb"]);
    expect(error.message).toContain(
      "GenericNotebook format is missing required files: task.ipynb",
    );
  });
});

describe("loadJSZip", () => {
  it("should read the entries of an archive", async () => {
    const zip = await TaskConverter.loadJSZip(
      await archiveOf({ "a.txt": "content" }),
    );

    expect(Object.keys(zip.files)).toEqual(["a.txt"]);
    expect(await zip.files["a.txt"].async("string")).toBe("content");
  });

  it.each<[string, Blob | undefined, string]>([
    [
      "bytes that are no archive",
      new Blob(["nope"]),
      "Invalid task file: Can't find end of central directory",
    ],
    ["an empty blob", new Blob([]), "Invalid task file: End of data reached"],
    [
      "an input it cannot read",
      undefined,
      "Invalid task file: Can't read the data of 'the loaded zip file'",
    ],
  ])("should reject %s and give the cause", async (_, input, message) => {
    const error = await expectError(
      () => TaskConverter.loadJSZip(input as Blob),
      InvalidTaskBlobError,
    );

    expect(error.message.startsWith(message)).toBe(true);
  });
});
