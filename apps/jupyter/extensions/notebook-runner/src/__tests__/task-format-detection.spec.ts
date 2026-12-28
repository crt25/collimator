import JSZip from "jszip";
import { UnsupportedTaskFormatError } from "../errors/task-errors";
import { detectTaskFormat } from "../format-detector";
import * as TaskConverter from "../task-converter";
import { TaskFormat } from "../task-format";
import { expectError, mockTaskImporterLoadJSZip } from "./helpers/common";

const crtNames = ["template.ipynb", "student.ipynb", "autograder.zip"];

const zipOf = async (...names: string[]): Promise<Blob> => {
  const zip = new JSZip();
  for (const name of names) {
    zip.file(name, "content");
  }
  return zip.generateAsync({ type: "blob" });
};

const rejectionOf = async (blob: Blob): Promise<UnsupportedTaskFormatError> =>
  expectError(() => detectTaskFormat(blob), UnsupportedTaskFormatError);

const unsupportedMessage = (files: string): string =>
  "Unrecognized task format. Please ensure the file is either:\n" +
  "1. A CRT export (contains template.ipynb, student.ipynb, autograder.zip), or\n" +
  "2. A custom task package (contains task.ipynb)\n\n" +
  `Files found: ${files}`;

describe("detectTaskFormat behavior", () => {
  let restoreLoader: () => void;

  beforeEach(() => {
    restoreLoader = mockTaskImporterLoadJSZip();
  });

  afterEach(() => {
    restoreLoader();
    jest.restoreAllMocks();
  });

  describe("recognized formats", () => {
    it("should prefer CRT internal when both file sets are present", async () => {
      const blob = await zipOf("task.ipynb", ...crtNames);

      await expect(detectTaskFormat(blob)).resolves.toBe(
        TaskFormat.CrtInternal,
      );
    });

    it.each(crtNames)(
      "should fall back to generic notebook when %s is missing and a task file exists",
      async (missing) => {
        const present = crtNames.filter((name) => name !== missing);
        const blob = await zipOf(...present, "task.ipynb");

        await expect(detectTaskFormat(blob)).resolves.toBe(
          TaskFormat.GenericNotebook,
        );
      },
    );
  });

  describe("rejected archives", () => {
    it("should name the accepted formats and the files found", async () => {
      const blob = await zipOf("random-file.txt", "another-file.py");

      const error = await rejectionOf(blob);

      expect(error.name).toBe("UnsupportedTaskFormatError");
      expect(error.availableFiles).toEqual([
        "random-file.txt",
        "another-file.py",
      ]);
      expect(error.message).toBe(
        unsupportedMessage("random-file.txt, another-file.py"),
      );
    });

    it("should reject an empty archive with an empty file list", async () => {
      const error = await rejectionOf(await zipOf());

      expect(error.availableFiles).toEqual([]);
      expect(error.message).toBe(unsupportedMessage(""));
    });

    it("should not find a task file in a subfolder and should list directory entries", async () => {
      const error = await rejectionOf(await zipOf("nested/folder/task.ipynb"));

      expect(error.availableFiles).toEqual([
        "nested/",
        "nested/folder/",
        "nested/folder/task.ipynb",
      ]);
    });

    it("should not take a directory named task.ipynb as a task file", async () => {
      const zip = new JSZip();
      zip.folder("task.ipynb");

      const error = await rejectionOf(
        await zip.generateAsync({ type: "blob" }),
      );

      expect(error.availableFiles).toEqual(["task.ipynb/"]);
    });

    // The importer accepts these names regardless of case, detection does not.
    it("should reject a CRT file of another case that the importer accepts", async () => {
      const blob = await zipOf(
        "Template.ipynb",
        "student.ipynb",
        "autograder.zip",
      );

      await rejectionOf(blob);
      const imported = await TaskConverter.importCrtInternalTask(blob);

      expect(await imported.taskTemplateFile.text()).toBe("content");
    });
  });

  describe("loading failures", () => {
    it("should pass on a loading failure unchanged", async () => {
      const failure = new Error("boom");
      jest.spyOn(TaskConverter, "loadJSZip").mockRejectedValue(failure);

      await expect(detectTaskFormat(new Blob([]))).rejects.toBe(failure);
    });
  });
});
