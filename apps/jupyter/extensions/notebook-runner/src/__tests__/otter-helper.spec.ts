import { showErrorMessage } from "@jupyterlab/apputils";
import {
  copyRequiredFoldersToKernel,
  handleOtterCommandError,
  kernelPaths,
} from "../commands/helper";
import { PythonExecutionError } from "../errors/kernel-errors";
import { CannotReadNotebookException } from "../errors/otter-errors";
import { expectError } from "./helpers/common";
import { executedCode } from "./helpers/kernel";
import {
  createFailingKernel,
  createFakeContents,
  directory,
  directoryItem,
  executedSteps,
  fileItem,
  fileModel,
} from "./helpers/otter";

jest.mock("@jupyterlab/apputils", () => ({ showErrorMessage: jest.fn() }));
jest.mock("@jupyterlab/notebook", () => ({
  NotebookPanel: class {},
  NotebookActions: {},
}));
jest.mock("../iframe-rpc/src", () => ({
  Language: { en: "en", fr: "fr" },
  AppCrtIframeApi: class {},
}));
jest.mock("../i18n/intl", () => ({ intlFactory: jest.fn() }));
jest.mock("../i18n/messages", () => ({ messages: {} }));
jest.mock("../iframe-rpc/src/methods/load-task", () => ({}));
jest.mock("../iframe-rpc/src/methods/export-task", () => ({}));

const folders = ["/data", "/src", "/grading_data", "/grading_src"];

const fourFolders = (): Parameters<typeof createFakeContents>[0] =>
  Object.fromEntries(
    folders.flatMap((folder) => [
      [folder, directory(fileItem("f.txt"))],
      [`${folder}/f.txt`, fileModel("eA==")],
    ]),
  );

const copy = async (
  entries: Parameters<typeof createFakeContents>[0],
  kernel = createFailingKernel(),
): Promise<{ get: jest.Mock; kernel: typeof kernel }> => {
  const { get, contentsManager } = createFakeContents(entries);

  await copyRequiredFoldersToKernel(kernel, contentsManager);

  return { get, kernel };
};

const requestedPaths = (get: jest.Mock): string[] =>
  get.mock.calls.map(([path]) => path);

const skippedWarning = (missing: string, folder: string): string =>
  `[Jupyter][commands/helper] Warning: Directory not found at path: ${missing}. Continuing without copying ${folder} folder.`;

beforeEach(() => {
  jest.mocked(showErrorMessage).mockClear();
  jest.spyOn(console, "debug").mockImplementation(() => {});
  jest.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe("copyRequiredFoldersToKernel", () => {
  describe("copying", () => {
    it("should copy the four folders in order", async () => {
      const { get, kernel } = await copy(fourFolders());

      expect(requestedPaths(get)).toEqual(
        folders.flatMap((folder) => [folder, `${folder}/f.txt`]),
      );
      expect(executedSteps(kernel)).toEqual(
        folders.flatMap((folder) => [
          `mkdir ${folder}`,
          `write ${folder}/f.txt`,
        ]),
      );
    });

    it("should read a file as base64 and write it to the same path", async () => {
      const { get, kernel } = await copy({
        "/data": directory(fileItem("a.csv")),
        "/data/a.csv": fileModel("YSxiCjEsMg=="),
      });

      expect(get).toHaveBeenCalledWith("/data/a.csv", {
        content: true,
        format: "base64",
      });
      const code = executedCode(kernel)[1];
      expect(code).toContain('base64_content = "YSxiCjEsMg=="');
      expect(code).toContain('open("/data/a.csv", "wb")');
    });

    it("should copy subfolders and the files after them", async () => {
      const { kernel } = await copy({
        "/src": directory(directoryItem("pkg"), fileItem("z.py")),
        "/src/pkg": directory(fileItem("m.py")),
        "/src/pkg/m.py": fileModel("bQ=="),
        "/src/z.py": fileModel("eg=="),
      });

      expect(executedSteps(kernel)).toEqual([
        "mkdir /src",
        "mkdir /src/pkg",
        "write /src/pkg/m.py",
        "write /src/z.py",
      ]);
    });

    it.each([[[]], [null]])(
      "should create an empty folder with content %j",
      async (content) => {
        const { kernel } = await copy({
          "/data": { model: { type: "directory", content } },
        });

        expect(executedSteps(kernel)).toEqual(["mkdir /data"]);
      },
    );
  });

  describe("folders that are skipped", () => {
    it("should warn about a missing folder and copy the others", async () => {
      const entries = fourFolders();
      delete entries["/data"];

      const { kernel } = await copy(entries);

      expect(console.warn).toHaveBeenCalledTimes(1);
      expect(console.warn).toHaveBeenCalledWith(
        skippedWarning("/data", "/data"),
      );
      expect(executedSteps(kernel)).toEqual(
        folders
          .slice(1)
          .flatMap((folder) => [`mkdir ${folder}`, `write ${folder}/f.txt`]),
      );
    });

    it("should skip a path that is a file", async () => {
      const { kernel } = await copy({
        ...fourFolders(),
        "/src": fileModel("not a folder"),
      });

      expect(console.warn).toHaveBeenCalledTimes(1);
      expect(console.warn).toHaveBeenCalledWith(skippedWarning("/src", "/src"));
      expect(executedSteps(kernel)).not.toContain("mkdir /src");
      expect(executedSteps(kernel)).toContain("write /grading_src/f.txt");
    });

    // Quirk, to be decided: the warning says /data is skipped although a part of
    // it may already be copied, and the files after the subfolder are lost.
    it("should drop the rest of a folder after an unreadable subfolder", async () => {
      const { get, kernel } = await copy({
        ...fourFolders(),
        "/data": directory(
          fileItem("f.txt"),
          directoryItem("sub"),
          fileItem("b.csv"),
        ),
        "/data/b.csv": fileModel("Yg=="),
      });

      expect(requestedPaths(get)).not.toContain("/data/b.csv");
      expect(executedSteps(kernel)).toContain("write /data/f.txt");
      expect(executedSteps(kernel)).toContain("write /src/f.txt");
      expect(console.warn).toHaveBeenCalledTimes(1);
      expect(console.warn).toHaveBeenCalledWith(
        skippedWarning("/data/sub", "/data"),
      );
    });
  });

  describe("failures", () => {
    it("should stop at a file that cannot be read", async () => {
      const failure = new Error("read failed");
      const { get, contentsManager } = createFakeContents({
        ...fourFolders(),
        "/data/f.txt": { error: failure },
      });

      await expect(
        copyRequiredFoldersToKernel(createFailingKernel(), contentsManager),
      ).rejects.toBe(failure);

      expect(requestedPaths(get)).toEqual(["/data", "/data/f.txt"]);
    });

    it.each([
      ["creating a folder", /\.mkdir\(parents=True, exist_ok=True\)\s*$/, 1],
      ["writing a file", /open\(/, 2],
    ])(
      "should pass on a kernel error while %s",
      async (_step, pattern, executions) => {
        const kernel = createFailingKernel([{ pattern, ename: "OSError" }]);
        const { get, contentsManager } = createFakeContents(fourFolders());

        await expectError(
          () => copyRequiredFoldersToKernel(kernel, contentsManager),
          PythonExecutionError,
        );

        expect(executedCode(kernel)).toHaveLength(executions);
        expect(requestedPaths(get)).not.toContain("/src");
      },
    );
  });
});

describe("handleOtterCommandError", () => {
  const readMessage =
    "The notebook runner could not read the notebook at Cannot read notebook: /task.ipynb. Try again if it keeps failing, report this issue.";

  // Records the text of today, which holds the known bug below: it has to change
  // together with the fix.
  it("should show the unreadable notebook dialog", () => {
    handleOtterCommandError(new CannotReadNotebookException("/task.ipynb"));

    expect(jest.mocked(showErrorMessage).mock.calls).toEqual([
      ["Cannot Read Notebook", readMessage],
    ]);
  });

  // Known bug: the dialog puts the whole error message where the path of the
  // notebook belongs. The inner assertion is the correct behavior; this test
  // fails once the bug is fixed.
  it("should name the path of the unreadable notebook (known bug)", () => {
    handleOtterCommandError(new CannotReadNotebookException("/task.ipynb"));

    expect(showErrorMessage).toHaveBeenCalledTimes(1);
    const [title, message] = jest.mocked(showErrorMessage).mock.calls[0];
    expect(title).toBe("Cannot Read Notebook");
    expect(message).toContain("/task.ipynb");

    expect(() =>
      expect(message).toContain("read the notebook at /task.ipynb"),
    ).toThrow();
  });

  it("should show the generic dialog for a value that is no Error", () => {
    handleOtterCommandError("plain");

    expect(jest.mocked(showErrorMessage).mock.calls).toEqual([
      [
        "Error Running Assign",
        "An unexpected error occurred while running the assign command: plain",
      ],
    ]);
  });
});

describe("kernelPaths", () => {
  it("should name the paths used in the kernel", () => {
    expect(kernelPaths).toEqual({
      data: "/data",
      src: "/src",
      gradingData: "/grading_data",
      gradingSrc: "/grading_src",
      student: "/student",
      autograder: "/autograder",
      results: "/results.pkl",
      resultsJson: "/results.json",
    });
  });
});
