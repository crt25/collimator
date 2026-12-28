import {
  executePythonInKernel,
  hasStatus,
  writeBinaryToVirtualFilesystem,
  writeJsonToVirtualFilesystem,
} from "../utils";
import { PythonExecutionError } from "../errors/kernel-errors";
import { AssignNotebookFormatException } from "../errors/otter-errors";
import { FileNotFoundError } from "../errors/task-errors";
import { createMockKernel, executedCode } from "./helpers/kernel";
import { expectError } from "./helpers/common";

const failingKernel = (
  ename: string,
  evalue: string,
): ReturnType<typeof createMockKernel> =>
  createMockKernel("kernel", { status: "error", ename, evalue });

const decodedContent = (code: string): string =>
  Buffer.from(
    /b64decode\("([^"]*)"\)/.exec(code)?.[1] ?? "no content",
    "base64",
  ).toString("utf8");

describe("executePythonInKernel replies", () => {
  it("should resolve with the reply of a successful execution", async () => {
    const kernel = createMockKernel();

    const reply = await executePythonInKernel({ kernel, code: "x = 1" });

    expect(reply).toEqual({ content: { status: "ok" } });
    expect(kernel.requestExecute).toHaveBeenCalledWith(
      { code: "x = 1" },
      undefined,
    );
  });

  it("should pass disposeOnDone to the kernel", async () => {
    const kernel = createMockKernel();

    await executePythonInKernel({ kernel, code: "x = 1", disposeOnDone: true });

    expect(kernel.requestExecute).toHaveBeenCalledWith({ code: "x = 1" }, true);
  });

  it("should report a missing file with its path", async () => {
    const kernel = failingKernel(
      "FileNotFoundError",
      "[Errno 2] No such file or directory: '/a/b.txt'",
    );

    const error = await expectError(
      () => executePythonInKernel({ kernel, code: "" }),
      FileNotFoundError,
    );

    expect(error.path).toBe("/a/b.txt");
    expect(error.message).toBe("File not found at path: /a/b.txt");
  });

  it("should report an unknown path without a quoted part", async () => {
    const kernel = failingKernel("FileNotFoundError", "no such file");

    const error = await expectError(
      () => executePythonInKernel({ kernel, code: "" }),
      FileNotFoundError,
    );

    expect(error.path).toBe("unknown");
  });

  // Python quotes a path that holds an apostrophe with double quotes
  it("should report an unknown path for a path with an apostrophe", async () => {
    const kernel = failingKernel(
      "FileNotFoundError",
      `[Errno 2] No such file or directory: "/it's.txt"`,
    );

    const error = await expectError(
      () => executePythonInKernel({ kernel, code: "" }),
      FileNotFoundError,
    );

    expect(error.path).toBe("unknown");
  });

  it("should take only the first quoted part as the path", async () => {
    const kernel = failingKernel(
      "FileNotFoundError",
      "[Errno 2] No such file or directory: '/first' -> '/second'",
    );

    const error = await expectError(
      () => executePythonInKernel({ kernel, code: "" }),
      FileNotFoundError,
    );

    expect(error.path).toBe("/first");
  });

  it.each([
    "otter.assign.AssignNotebookFormatException",
    "AssignNotebookFormatException",
  ])("should report an assign format error named %s", async (ename) => {
    const kernel = failingKernel(ename, "bad cell");

    const error = await expectError(
      () => executePythonInKernel({ kernel, code: "" }),
      AssignNotebookFormatException,
    );

    expect(error.message).toBe("bad cell");
  });

  it("should report a qualified FileNotFoundError as a Python error", async () => {
    const kernel = failingKernel("x.FileNotFoundError", "gone: '/a'");

    const error = await expectError(
      () => executePythonInKernel({ kernel, code: "" }),
      PythonExecutionError,
    );

    expect(error.ename).toBe("x.FileNotFoundError");
    expect(error.evalue).toBe("gone: '/a'");
    expect(error.message).toBe(
      "Error executing code: x.FileNotFoundError: gone: '/a'",
    );
  });

  // records the current behavior: an abort is not reported as an error
  it("should resolve with the reply of an aborted execution", async () => {
    const kernel = createMockKernel("kernel", { status: "abort" });

    await expect(executePythonInKernel({ kernel, code: "" })).resolves.toEqual({
      content: { status: "abort" },
    });
  });

  it("should pass on a failing execution future", async () => {
    const failure = new Error("kernel died");
    const kernel = createMockKernel();
    jest.mocked(kernel.requestExecute).mockReturnValue({
      done: Promise.reject(failure),
    } as unknown as ReturnType<typeof kernel.requestExecute>);

    await expect(executePythonInKernel({ kernel, code: "" })).rejects.toBe(
      failure,
    );
  });
});

describe("writeJsonToVirtualFilesystem", () => {
  it("should run code that decodes the JSON into the file", async () => {
    const kernel = createMockKernel();

    await expect(
      writeJsonToVirtualFilesystem(kernel, "/tmp/a/b.json", { a: 1 }),
    ).resolves.toBeUndefined();

    const code = [
      "",
      "import base64",
      "from pathlib import Path",
      "",
      'json_content = base64.b64decode("eyJhIjoxfQ==")',
      "",
      'Path("/tmp/a/b.json").parent.mkdir(parents=True, exist_ok=True)',
      "",
      'with open("/tmp/a/b.json", "wb") as f:',
      "  f.write(json_content)",
      "",
      "",
      "",
    ].join("\n");
    expect(kernel.requestExecute).toHaveBeenCalledTimes(1);
    expect(kernel.requestExecute).toHaveBeenCalledWith({ code }, undefined);
  });

  it("should encode non-ASCII content as UTF-8", async () => {
    const kernel = createMockKernel();

    await writeJsonToVirtualFilesystem(kernel, "/f.json", { t: "é€😀" });

    expect(decodedContent(executedCode(kernel)[0])).toBe('{"t":"é€😀"}');
  });

  it("should change the directory after the write when asked", async () => {
    const kernel = createMockKernel();

    await writeJsonToVirtualFilesystem(kernel, "/f.json", {}, "/work");

    expect(executedCode(kernel)[0]).toContain(
      'f.write(json_content)\n\nimport os\nos.chdir("/work")\n',
    );
  });

  it.each([
    ["omitted", []],
    ["null", [null]],
    ["empty", [""]],
  ] as [string, [] | [string | null]][])(
    "should not change the directory when it is %s",
    async (_, chdir) => {
      const kernel = createMockKernel();

      await writeJsonToVirtualFilesystem(kernel, "/f.json", {}, ...chdir);

      expect(executedCode(kernel)[0]).toContain("f.write(json_content)");
      expect(executedCode(kernel)[0]).not.toContain("os.chdir");
    },
  );

  // records the current behavior: undefined is not rejected
  it("should write an empty file for an undefined value", async () => {
    const kernel = createMockKernel();

    await writeJsonToVirtualFilesystem(kernel, "/f.json", undefined);

    expect(executedCode(kernel)[0]).toContain('base64.b64decode("")');
  });

  it("should reject a value JSON cannot serialise without running code", async () => {
    const kernel = createMockKernel();

    await expect(
      writeJsonToVirtualFilesystem(kernel, "/f.json", { n: BigInt(1) }),
    ).rejects.toThrow(TypeError);
    expect(kernel.requestExecute).not.toHaveBeenCalled();
  });

  it("should pass on a Python error", async () => {
    const kernel = failingKernel("PermissionError", "denied");

    const error = await expectError(
      () => writeJsonToVirtualFilesystem(kernel, "/f.json", {}),
      PythonExecutionError,
    );

    expect(error.ename).toBe("PermissionError");
  });
});

describe("writeBinaryToVirtualFilesystem", () => {
  it("should run code that decodes the base64 into the file", async () => {
    const kernel = createMockKernel();

    await expect(
      writeBinaryToVirtualFilesystem(kernel, "/d/x.bin", "AAEC"),
    ).resolves.toBeUndefined();

    const code = [
      "",
      "import base64",
      "from pathlib import Path",
      "",
      'base64_content = "AAEC"',
      "binary_content = base64.b64decode(base64_content)",
      "",
      'Path("/d/x.bin").parent.mkdir(parents=True, exist_ok=True)',
      "",
      'with open("/d/x.bin", "wb") as f:',
      "  f.write(binary_content)",
      "          ",
    ].join("\n");
    expect(executedCode(kernel)).toEqual([code]);
  });

  it("should pass on a Python error", async () => {
    const kernel = failingKernel("FileNotFoundError", "missing: '/d/x.bin'");

    const error = await expectError(
      () => writeBinaryToVirtualFilesystem(kernel, "/d/x.bin", "AAEC"),
      FileNotFoundError,
    );

    expect(error.path).toBe("/d/x.bin");
  });
});

describe("paths in the Python code", () => {
  const path = '/a"b\\n.txt';
  const writers = [
    [
      "writeJsonToVirtualFilesystem",
      (kernel: ReturnType<typeof createMockKernel>): Promise<void> =>
        writeJsonToVirtualFilesystem(kernel, path, {}),
    ],
    [
      "writeBinaryToVirtualFilesystem",
      (kernel: ReturnType<typeof createMockKernel>): Promise<void> =>
        writeBinaryToVirtualFilesystem(kernel, path, "AAEC"),
    ],
  ] as const;

  // Known bug: the file is to be written to the given path, but a quote ends the
  // Python string early and a backslash starts an escape. The inner assertion
  // is the correct behavior; this test fails once the bug is fixed.
  it.each(writers)(
    "should not put the path unescaped into the code of %s (known bug)",
    async (_, write) => {
      const kernel = createMockKernel();

      await write(kernel);

      // control: one write was run
      expect(executedCode(kernel)).toEqual([
        expect.stringContaining("parent.mkdir"),
      ]);
      expect(() =>
        expect(executedCode(kernel)[0]).not.toContain(`open("${path}", "wb")`),
      ).toThrow();
    },
  );
});

describe("hasStatus", () => {
  it("should match a direct status", () => {
    expect(hasStatus({ status: 409 }, 409)).toBe(true);
  });

  it.each([
    ["an object", { response: { status: 409 } }],
    ["another direct status", { status: 500, response: { status: 409 } }],
    [
      "an Error",
      Object.assign(new Error("conflict"), { response: { status: 409 } }),
    ],
  ])("should match the status of a response in %s", (_, error) => {
    expect(hasStatus(error, 409)).toBe(true);
  });

  it.each([
    ["another status", { status: 404 }],
    ["a status as text", { status: "409" }],
    ["another response status", { response: { status: 404 } }],
    ["no status", {}],
  ])("should not match %s", (_, error) => {
    expect(hasStatus(error, 409)).toBe(false);
  });

  it.each([
    ["null", null],
    ["undefined", undefined],
    ["a number", 409],
    ["a string", "409"],
    ["a function", Object.assign(() => undefined, { status: 409 })],
    ["a null response", { response: null }],
    ["a text response", { response: "x" }],
  ])("should be false for %s", (_, error) => {
    expect(hasStatus(error, 409)).toBe(false);
  });
});
