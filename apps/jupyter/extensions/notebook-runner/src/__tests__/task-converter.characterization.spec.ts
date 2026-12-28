import JSZip from "jszip";
import {
  FileSystemError,
  MissingRequiredFilesError,
} from "../errors/task-errors";
import * as TaskConverter from "../task-converter";
import {
  archiveOf,
  Entries,
  installNodeBlobReader,
  mapTexts,
} from "./helpers/archives";
import { expectError } from "./helpers/common";

const internalBase: Entries = {
  "template.ipynb": "template",
  "student.ipynb": "student",
  "autograder.zip": "autograder",
};

const internalNames = ["template.ipynb", "student.ipynb", "autograder.zip"];

const importInternal = async (
  entries: Entries,
): Promise<TaskConverter.CrtInternalTask> =>
  TaskConverter.importCrtInternalTask(await archiveOf(entries));

const folderSizes = (task: TaskConverter.SharedDirectories): number[] => [
  task.data.size,
  task.gradingData.size,
  task.src.size,
  task.gradingSrc.size,
];

type FakeEntry = { dir: boolean; async: () => Promise<Blob> };

const readable = (text: string): FakeEntry => ({
  dir: false,
  async: async () => new Blob([text]),
});

const failing = (message: string): FakeEntry => ({
  dir: false,
  async: async (): Promise<never> => {
    throw new Error(message);
  },
});

// Replaces the loaded archive, for the failures a real archive cannot produce.
const stubArchive = (files: Record<string, FakeEntry>): jest.SpyInstance =>
  jest.spyOn(TaskConverter, "loadJSZip").mockResolvedValue({
    files,
    file: (name: string) => files[name] ?? null,
  } as unknown as JSZip);

let restoreReader: () => void;

beforeAll(() => {
  restoreReader = installNodeBlobReader();
});

afterAll(() => {
  restoreReader();
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe("importCrtInternalTask", () => {
  describe("a complete archive", () => {
    it("should accept an empty required file", async () => {
      const task = await importInternal({
        ...internalBase,
        "student.ipynb": "",
      });

      expect(task.studentTaskFile.size).toBe(0);
    });
  });

  describe("names", () => {
    it("should match the required file names regardless of case", async () => {
      const task = await importInternal({
        "Template.IPYNB": "template",
        "STUDENT.ipynb": "student",
        "Autograder.ZIP": "autograder",
      });

      expect(await task.taskTemplateFile.text()).toBe("template");
      expect(await task.studentTaskFile.text()).toBe("student");
      expect(await task.autograderFile.text()).toBe("autograder");
    });

    // Current behaviour: the first entry wins, the exact name is not preferred.
    it("should take the first of two entries that differ only in case", async () => {
      const task = await importInternal({
        "Template.ipynb": "upper",
        ...internalBase,
      });

      expect(await task.taskTemplateFile.text()).toBe("upper");
    });

    // Current behaviour: unlike file names, folder names are case sensitive.
    it("should ignore folders whose name differs in case", async () => {
      const task = await importInternal({
        ...internalBase,
        "Data/x.txt": "x",
        "SRC/y.py": "y",
      });

      expect(folderSizes(task)).toEqual([0, 0, 0, 0]);
    });
  });

  describe("entries of the archive", () => {
    it("should ignore entries outside the four folders", async () => {
      const task = await importInternal({
        ...internalBase,
        "notes.txt": "n",
        "database/z": "z",
        data: "a file, not a folder",
        "other/a": "a",
        "w/data/b": "b",
      });

      expect(folderSizes(task)).toEqual([0, 0, 0, 0]);
    });

    it("should not list folder entries as files", async () => {
      const zip = new JSZip();
      for (const [name, content] of Object.entries(internalBase)) {
        zip.file(name, content);
      }
      zip.folder("data/sub");
      zip.file("data/a.txt", "a");

      const task = await TaskConverter.importCrtInternalTask(
        await zip.generateAsync({ type: "blob" }),
      );

      expect(Array.from(task.data.keys())).toEqual(["a.txt"]);
    });

    it("should resolve dot segments before sorting entries into folders", async () => {
      const task = await importInternal({
        ...internalBase,
        "data/../../evil": "evil",
        "data/a/../b": "b",
      });

      expect(await mapTexts(task.data)).toEqual({ b: "b" });
      expect(folderSizes(task)).toEqual([1, 0, 0, 0]);
    });
  });

  describe("missing required files", () => {
    it.each(["student.ipynb", "autograder.zip"])(
      "should reject an archive without %s",
      async (missing) => {
        const entries = { ...internalBase };
        delete entries[missing];

        const error = await expectError(
          () => importInternal(entries),
          MissingRequiredFilesError,
        );

        expect(error.format).toBe("CrtInternal");
        expect(error.requiredFiles).toEqual(internalNames);
        expect(error.actualFiles).toEqual(Object.keys(entries));
      },
    );

    it("should name the missing file and list what was found", async () => {
      const error = await expectError(
        () =>
          importInternal({
            "template.ipynb": "template",
            "student.ipynb": "student",
            "data/x": "x",
          }),
        MissingRequiredFilesError,
      );

      expect(error.message).toBe(
        "CrtInternal format is missing required files: autograder.zip\n" +
          "Files found: template.ipynb, student.ipynb, data/, data/x",
      );
    });

    // Known bug: a present file whose name differs in case is reported as
    // missing. The import itself accepts such a name. The inner assertion is
    // the correct message; this test fails once the bug is fixed.
    it("should report a present file of another case as missing (known bug)", async () => {
      const error = await expectError(
        () =>
          importInternal({
            "Template.ipynb": "template",
            "Student.ipynb": "student",
          }),
        MissingRequiredFilesError,
      );
      expect(error.actualFiles).toEqual(["Template.ipynb", "Student.ipynb"]);
      const [summary] = error.message.split("\n");

      expect(() =>
        expect(summary).toBe(
          "CrtInternal format is missing required files: autograder.zip",
        ),
      ).toThrow();
    });

    it("should reject an archive wrapped in a top folder", async () => {
      const error = await expectError(
        () =>
          importInternal({
            "w/template.ipynb": "template",
            "w/student.ipynb": "student",
            "w/autograder.zip": "autograder",
          }),
        MissingRequiredFilesError,
      );

      expect(error.message).toContain(
        "Files found: w/, w/template.ipynb, w/student.ipynb, w/autograder.zip",
      );
    });
  });

  describe("failures", () => {
    // Current behaviour: unlike a folder file, a required file that cannot be
    // read is not wrapped in a task error.
    it("should pass on the raw error when a required file cannot be read", async () => {
      stubArchive({
        "template.ipynb": failing("unreadable"),
        "student.ipynb": readable("student"),
        "autograder.zip": readable("autograder"),
      });

      const error = await expectError(
        () => TaskConverter.importCrtInternalTask(new Blob([])),
        Error,
      );

      expect(error.constructor).toBe(Error);
      expect(error.message).toBe("unreadable");
    });

    it("should report the path of a folder file that cannot be read", async () => {
      stubArchive({
        "template.ipynb": readable("template"),
        "student.ipynb": readable("student"),
        "autograder.zip": readable("autograder"),
        "data/x": failing("boom"),
      });

      const error = await expectError(
        () => TaskConverter.importCrtInternalTask(new Blob([])),
        FileSystemError,
      );

      expect(error.operation).toBe("extract zip file");
      expect(error.path).toBe("data/x");
      expect(error.message).toBe(
        "Failed to extract zip file file at data/x: boom",
      );
    });

    it("should report a folder that cannot be listed", async () => {
      stubArchive({
        "template.ipynb": readable("template"),
        "student.ipynb": readable("student"),
        "autograder.zip": readable("autograder"),
        "data/": readable("not marked as a folder"),
      });

      const error = await expectError(
        () => TaskConverter.importCrtInternalTask(new Blob([])),
        FileSystemError,
      );

      expect(error.operation).toBe("read folder");
      expect(error.path).toBe("data");
      expect(error.message).toContain("Unexpected file type at path: data/");
    });
  });
});
