import * as TaskConverter from "../task-converter";
import {
  bytesOf,
  entryTexts,
  installNodeBlobReader,
  mapTexts,
} from "./helpers/archives";
import { loadExportedBlob } from "./helpers/common";

const folder = (files: Record<string, string> = {}): TaskConverter.Directory =>
  new Map(
    Object.entries(files).map(([name, text]) => [name, new Blob([text])]),
  );

const emptyFolders = (): TaskConverter.SharedDirectories => ({
  data: folder(),
  gradingData: folder(),
  src: folder(),
  gradingSrc: folder(),
});

const filledFolders = (): TaskConverter.SharedDirectories => ({
  data: folder({ "d.txt": "data file", "sub/d2.txt": "nested data" }),
  gradingData: folder({ "sub/gd.txt": "grading data file" }),
  src: folder({ "sub/s.py": "src file" }),
  gradingSrc: folder({ "sub/gs.py": "grading src file" }),
});

const folderEntries = {
  "data/d.txt": "data file",
  "data/sub/d2.txt": "nested data",
  "grading_data/sub/gd.txt": "grading data file",
  "src/sub/s.py": "src file",
  "grading_src/sub/gs.py": "grading src file",
};

const internalTask = (
  folders = emptyFolders(),
): TaskConverter.CrtInternalTask => ({
  taskTemplateFile: new Blob(["template"]),
  studentTaskFile: new Blob(["student"]),
  autograderFile: new Blob(["autograder"]),
  ...folders,
});

const genericTask = (
  folders = emptyFolders(),
): TaskConverter.GenericNotebookTask => ({
  taskFile: new Blob(["task"]),
  ...folders,
});

const entryNames = async (blob: Blob): Promise<string[]> =>
  Object.keys((await loadExportedBlob(blob)).files);

let restoreReader: () => void;

beforeAll(() => {
  restoreReader = installNodeBlobReader();
});

afterAll(() => {
  restoreReader();
});

describe("exportCrtInternalTask", () => {
  it("should write every file under its fixed name", async () => {
    const blob = await TaskConverter.exportCrtInternalTask(
      internalTask(filledFolders()),
    );

    expect(await entryTexts(blob)).toEqual({
      "template.ipynb": "template",
      "student.ipynb": "student",
      "autograder.zip": "autograder",
      ...folderEntries,
    });
  });

  it("should write only the three required files when the folders are empty", async () => {
    const blob = await TaskConverter.exportCrtInternalTask(internalTask());

    expect(await entryNames(blob)).toEqual([
      "template.ipynb",
      "student.ipynb",
      "autograder.zip",
    ]);
  });

  it("should keep the sub-path and the bytes of a binary file", async () => {
    const png = [0x89, 0x50, 0x4e, 0x47];
    const task = internalTask();
    task.data.set("nested/image.png", new Blob([new Uint8Array(png)]));

    const zip = await loadExportedBlob(
      await TaskConverter.exportCrtInternalTask(task),
    );
    const entry = zip.files["data/nested/image.png"];

    expect(Array.from(await entry.async("uint8array"))).toEqual(png);
  });
});

describe("exportExternalCustomTask", () => {
  it("should write the task file and the four folders", async () => {
    const blob = await TaskConverter.exportExternalCustomTask(
      genericTask(filledFolders()),
    );

    expect(await entryTexts(blob)).toEqual({
      "task.ipynb": "task",
      ...folderEntries,
    });
  });

  it("should write only the task file when the folders are empty", async () => {
    const blob = await TaskConverter.exportExternalCustomTask(genericTask());

    expect(await entryNames(blob)).toEqual(["task.ipynb"]);
  });

  // Current behaviour: the types forbid this input, and nothing checks it.
  it("should write an empty task file when the task file is undefined", async () => {
    const blob = await TaskConverter.exportExternalCustomTask({
      ...genericTask(),
      taskFile: undefined as unknown as Blob,
    });

    expect(await entryTexts(blob)).toEqual({ "task.ipynb": "" });
  });
});

describe("exported archives", () => {
  it("should be blobs of the zip type", async () => {
    const internal = await TaskConverter.exportCrtInternalTask(internalTask());
    const generic = await TaskConverter.exportExternalCustomTask(genericTask());

    for (const blob of [internal, generic]) {
      expect(blob).toBeInstanceOf(Blob);
      expect(blob.type).toBe("application/zip");
    }
  });

  it("should import again with the same internal files", async () => {
    const exported = await TaskConverter.exportCrtInternalTask(
      internalTask(filledFolders()),
    );

    const task = await TaskConverter.importCrtInternalTask(exported);

    expect(await task.taskTemplateFile.text()).toBe("template");
    expect(await task.studentTaskFile.text()).toBe("student");
    expect(await task.autograderFile.text()).toBe("autograder");
    for (const key of ["data", "gradingData", "src", "gradingSrc"] as const) {
      expect(await mapTexts(task[key])).toEqual(
        await mapTexts(filledFolders()[key]),
      );
    }
  });

  it("should import again with the same generic files", async () => {
    const exported = await TaskConverter.exportExternalCustomTask(
      genericTask(filledFolders()),
    );

    const task = await TaskConverter.importGenericNotebookTask(exported);

    expect(await task.taskFile.text()).toBe("task");
    for (const key of ["data", "gradingData", "src", "gradingSrc"] as const) {
      expect(await mapTexts(task[key])).toEqual(
        await mapTexts(filledFolders()[key]),
      );
    }
  });

  // Current behaviour: map keys are not checked, so `..` leaves the folder.
  it("should lose a file from its folder when its key climbs out of it", async () => {
    const task = genericTask();
    task.data.set("../up.txt", new Blob([new Uint8Array([1, 2])]));

    const exported = await TaskConverter.exportExternalCustomTask(task);
    const imported = await TaskConverter.importGenericNotebookTask(exported);
    const zip = await TaskConverter.loadJSZip(exported);

    expect(imported.data.size).toBe(0);
    expect(await bytesOf(await zip.files["up.txt"].async("blob"))).toEqual([
      1, 2,
    ]);
  });
});
