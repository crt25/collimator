import {
  DirectoryNotFoundError,
  ExportError,
  FailedToSendMessageError,
  FailedToSendTaskSolutionError,
  FileNotFoundError,
  FileSystemError,
  GenericNotebookTaskImportError,
  GetTaskError,
  InvalidModeError,
  InvalidTaskBlobError,
  MissingRequiredFilesError,
  TaskError,
  UnexpectedFileError,
  UnexpectedFileTypeError,
  UnsupportedTaskFormatError,
} from "../errors/task-errors";
import { FileSystemOperation } from "../task-converter";

describe("task errors", () => {
  describe("identity", () => {
    it.each([
      [
        "UnsupportedTaskFormatError",
        UnsupportedTaskFormatError,
        new UnsupportedTaskFormatError([]),
      ],
      [
        "MissingRequiredFilesError",
        MissingRequiredFilesError,
        new MissingRequiredFilesError("CrtInternal", [], []),
      ],
      [
        "InvalidTaskBlobError",
        InvalidTaskBlobError,
        new InvalidTaskBlobError(null),
      ],
      [
        "InvalidModeError",
        InvalidModeError,
        new InvalidModeError("GenericNotebook", "show"),
      ],
      [
        "FileSystemError",
        FileSystemError,
        new FileSystemError(FileSystemOperation.ReadFolder, "data", null),
      ],
      [
        "DirectoryNotFoundError",
        DirectoryNotFoundError,
        new DirectoryNotFoundError("src"),
      ],
      ["FileNotFoundError", FileNotFoundError, new FileNotFoundError("a.txt")],
      [
        "GenericNotebookTaskImportError",
        GenericNotebookTaskImportError,
        new GenericNotebookTaskImportError(),
      ],
      [
        "UnexpectedFileTypeError",
        UnexpectedFileTypeError,
        new UnexpectedFileTypeError("a", "file"),
      ],
      [
        "UnexpectedFileError",
        UnexpectedFileError,
        new UnexpectedFileError("a"),
      ],
      ["ExportError", ExportError, new ExportError("x")],
      ["GetTaskError", GetTaskError, new GetTaskError("x")],
    ])(
      "%s should be a task error named after its class",
      (name, type, error) => {
        expect(error).toBeInstanceOf(type);
        expect(error).toBeInstanceOf(TaskError);
        expect(error).toBeInstanceOf(Error);
        expect(error.name).toBe(name);
      },
    );

    it.each([
      [
        "FailedToSendTaskSolutionError",
        new FailedToSendTaskSolutionError("x"),
        FailedToSendTaskSolutionError,
      ],
      [
        "FailedToSendMessageError",
        new FailedToSendMessageError("x"),
        FailedToSendMessageError,
      ],
    ])("%s should be a plain error", (_name, error, type) => {
      expect(error).toBeInstanceOf(type);
      expect(error).toBeInstanceOf(Error);
      expect(error).not.toBeInstanceOf(TaskError);
      expect(error.name).toBe("Error");
    });
  });

  describe("MissingRequiredFilesError", () => {
    it("should name only the absent files and keep its arguments", () => {
      const required = ["template.ipynb", "student.ipynb", "autograder.zip"];
      const actual = ["student.ipynb", "data/"];

      const error = new MissingRequiredFilesError(
        "CrtInternal",
        required,
        actual,
      );

      expect(error.message).toBe(
        "CrtInternal format is missing required files: template.ipynb, autograder.zip\n" +
          "Files found: student.ipynb, data/",
      );
      expect(error.format).toBe("CrtInternal");
      expect(error.requiredFiles).toEqual(required);
      expect(error.actualFiles).toEqual(actual);
    });

    it("should report an empty list of files found", () => {
      const error = new MissingRequiredFilesError(
        "GenericNotebook",
        ["task.ipynb"],
        [],
      );

      expect(error.message).toBe(
        "GenericNotebook format is missing required files: task.ipynb\nFiles found: ",
      );
    });
  });

  describe("InvalidTaskBlobError", () => {
    it("should carry the message of an error cause", () => {
      const error = new InvalidTaskBlobError(new Error("bad zip"));

      expect(error.message).toBe("Invalid task file: bad zip");
    });

    it.each(["text", null, undefined])(
      "should report an unknown error for the cause %p",
      (cause) => {
        const error = new InvalidTaskBlobError(cause);

        expect(error.message).toBe("Invalid task file: Unknown error");
      },
    );
  });

  describe("InvalidModeError", () => {
    it("should name the refused format and the current mode", () => {
      const error = new InvalidModeError("GenericNotebook", "show");

      expect(error.message).toBe(
        "Cannot import GenericNotebook format in show mode. " +
          "External custom format can only be imported in edit mode. " +
          "Please generate student task and autograder first by exporting in edit mode.",
      );
      expect(error.attemptedFormat).toBe("GenericNotebook");
      expect(error.currentMode).toBe("show");
    });
  });

  describe("FileSystemError", () => {
    // The wording repeats "file" and calls a folder a file.
    it.each([
      [
        FileSystemOperation.ExtractZipFile,
        "data/a.csv",
        "Failed to extract zip file file at data/a.csv: corrupt",
      ],
      [
        FileSystemOperation.ReadFolder,
        "data",
        "Failed to read folder file at data: corrupt",
      ],
    ])("should describe a failed %s", (operation, path, message) => {
      const error = new FileSystemError(operation, path, new Error("corrupt"));

      expect(error.message).toBe(message);
      expect(error.operation).toBe(operation);
      expect(error.path).toBe(path);
    });

    it("should report an unknown error for a cause that is no error", () => {
      const error = new FileSystemError(
        FileSystemOperation.ReadFolder,
        "data",
        "corrupt",
      );

      expect(error.message).toBe(
        "Failed to read folder file at data: Unknown error",
      );
    });
  });

  describe("path errors", () => {
    it.each([
      ["Directory", "src", new DirectoryNotFoundError("src")],
      ["File", "a.txt", new FileNotFoundError("a.txt")],
    ])("%s not found should name the path %s", (kind, path, error) => {
      expect(error.message).toBe(`${kind} not found at path: ${path}`);
      expect(error.path).toBe(path);
    });

    it("should name the path and the expected type", () => {
      const error = new UnexpectedFileTypeError("a/b", "directory");

      expect(error.message).toBe(
        "Unexpected file type at path: a/b. Expected type: directory.",
      );
      expect(error.path).toBe("a/b");
      expect(error.expectedType).toBe("directory");
    });

    it("should expect a file for an unexpected file error", () => {
      const error = new UnexpectedFileError("data/");

      expect(error).toBeInstanceOf(UnexpectedFileTypeError);
      expect(error.message).toBe(
        "Unexpected file type at path: data/. Expected type: file.",
      );
      expect(error.expectedType).toBe("file");
      expect(error.path).toBe("data/");
    });
  });

  describe("GenericNotebookTaskImportError", () => {
    // Known bug: the import throws this error in show mode and allows solve
    // mode, but the message names solve mode. The inner assertion is the
    // correct behavior; this test fails once the bug is fixed.
    it("should not blame solve mode for a refused import (known bug)", () => {
      const error = new GenericNotebookTaskImportError();
      expect(error.message).toMatch(/^Cannot import external custom task in /);

      expect(() => expect(error.message).not.toMatch(/solve mode/)).toThrow();
    });
  });

  describe("reason errors", () => {
    it.each([
      ["Failed to export task", "disk full", new ExportError("disk full")],
      ["Failed to get task", "boom", new GetTaskError("boom")],
    ])("%s should carry the reason %s", (prefix, reason, error) => {
      expect(error.message).toBe(`${prefix}: ${reason}`);
      expect(error.reason).toBe(reason);
    });
  });

  describe("send errors", () => {
    it.each([
      ["Failed to send task solution", FailedToSendTaskSolutionError],
      ["Failed to send message", FailedToSendMessageError],
    ])("%s should append the original error as text", (prefix, type) => {
      expect(new type("offline").message).toBe(`${prefix}: offline`);
      expect(new type(new Error("offline")).message).toBe(
        `${prefix}: Error: offline`,
      );
    });
  });
});
