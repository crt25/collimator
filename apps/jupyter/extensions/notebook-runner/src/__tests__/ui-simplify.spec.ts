import { JupyterFrontEnd } from "@jupyterlab/application";
import { IDocumentManager } from "@jupyterlab/docmanager";
import { FileBrowser } from "@jupyterlab/filebrowser";
import { IPropertyInspectorProvider } from "@jupyterlab/property-inspector";
import { IRunningSessionSidebar } from "@jupyterlab/running";
import { DockPanel, Panel, Widget } from "@lumino/widgets";
import { Mode } from "../mode";
import { CustomRename, simplifyUserInterface } from "../user-interface";

// literal values, so that a changed id or area name is noticed
const allWidgetIds = [
  "filebrowser",
  "jp-running-sessions",
  "command-palette",
  "table-of-contents",
  "jp-property-inspector",
  "jp-MainLogo",
  "jp-menu-panel",
  "jp-MainMenu",
  "jp-title-panel-title",
  "jp-top-bar",
  "jp-main-statusbar",
  "unknown-widget",
];
const shellAreas = ["main", "left", "right", "header", "top", "menu", "bottom"];
const gradingFolders = ["autograder", "student", "grading_src", "grading_data"];

interface FakeWidget {
  id: string;
  dispose: jest.Mock;
}

interface Item {
  type: string;
  name: string;
}

const fakeWidget = (id: string): FakeWidget => ({ id, dispose: jest.fn() });

// lets the promise chains started by the code under test settle
const flush = (): Promise<void> =>
  new Promise((resolve) => process.nextTick(resolve));

class FakeUi {
  readonly areas: Record<string, FakeWidget[]> = {};
  readonly execute = jest.fn().mockResolvedValue(undefined);
  // a copy, so that disposing never changes the list being iterated
  readonly shellWidgets = jest.fn(
    (area: string): Iterable<unknown> => [...(this.areas[area] ?? [])],
  );
  readonly runningSessions = { dispose: jest.fn() };
  readonly propertyInspectorProvider = { dispose: jest.fn() };

  readonly rename = jest.fn().mockResolvedValue({ name: "renamed" });
  readonly deleteFile = jest.fn();
  readonly upload = jest.fn().mockResolvedValue({ name: "uploaded" });
  readonly refresh = jest.fn();
  readonly model = {
    manager: { rename: this.rename, deleteFile: this.deleteFile },
    upload: this.upload,
    refresh: this.refresh,
    _items: [] as Item[],
    items(): IterableIterator<Item> {
      return this._items[Symbol.iterator]();
    },
  };

  readonly open = jest.fn().mockReturnValue({ id: "opened" });
  readonly openOrReveal = jest.fn().mockReturnValue({ id: "revealed" });
  readonly get = jest.fn().mockResolvedValue({});
  readonly documentManager = {
    open: this.open,
    openOrReveal: this.openOrReveal,
    services: { contents: { get: this.get } },
  };

  simplify = (mode: Mode, withDocumentManager = true): Promise<void> =>
    simplifyUserInterface(
      mode,
      {
        commands: { execute: this.execute },
        shell: { widgets: this.shellWidgets },
      } as unknown as JupyterFrontEnd,
      this.runningSessions as unknown as IRunningSessionSidebar,
      this.propertyInspectorProvider as unknown as IPropertyInspectorProvider,
      { model: this.model } as unknown as FileBrowser,
      withDocumentManager
        ? (this.documentManager as unknown as IDocumentManager)
        : undefined,
    );

  // the replaced rename takes an optional bypass flag
  guardedRename: CustomRename = (...args) =>
    (this.model.manager.rename as unknown as CustomRename)(...args);
}

const setup = (): FakeUi => new FakeUi();

const badRequest = (
  message: string,
): { message: string; response: { status: number } } => ({
  message,
  response: { status: 400 },
});

interface Container {
  add: (widget: Widget) => void;
  iterate: () => Iterable<Widget>;
}

// the two Lumino containers behind LabShell.widgets()
const dockPanelContainer = (): Container => {
  const panel = new DockPanel();
  return {
    add: (widget) => panel.addWidget(widget),
    iterate: () => panel.widgets(),
  };
};

const panelContainer = (): Container => {
  const panel = new Panel();
  return {
    add: (widget) => panel.addWidget(widget),
    iterate: () => panel.children(),
  };
};

describe("simplifyUserInterface", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe("services", () => {
    it("should keep the running sessions and property inspector in edit mode", async () => {
      const { simplify, runningSessions, propertyInspectorProvider } = setup();

      await simplify(Mode.edit);

      expect(runningSessions.dispose).not.toHaveBeenCalled();
      expect(propertyInspectorProvider.dispose).not.toHaveBeenCalled();
    });

    it.each([
      ["solve", Mode.solve],
      ["show", Mode.show],
    ])("should dispose both services in %s mode", async (_name, mode) => {
      const { simplify, runningSessions, propertyInspectorProvider } = setup();

      await simplify(mode);

      expect(runningSessions.dispose).toHaveBeenCalledTimes(1);
      expect(propertyInspectorProvider.dispose).toHaveBeenCalledTimes(1);
    });
  });

  describe("shell commands", () => {
    it.each([
      ["edit", Mode.edit],
      ["solve", Mode.solve],
      ["show", Mode.show],
    ])(
      "should switch to simple mode and then toggle the status bar in %s mode",
      async (_name, mode) => {
        const { simplify, execute } = setup();

        await simplify(mode);

        expect(execute.mock.calls).toEqual([
          ["application:toggle-mode"],
          ["statusbar:toggle"],
        ]);
      },
    );

    it("should remove widgets only after both commands have finished", async () => {
      const { simplify, execute, areas } = setup();
      const finish: (() => void)[] = [];
      execute.mockImplementation(
        () => new Promise<void>((resolve) => finish.push(resolve)),
      );
      const widget = fakeWidget("unknown-widget");
      areas.main = [widget];

      const done = simplify(Mode.show);
      finish[0]();
      await flush();

      expect(finish).toHaveLength(2);
      expect(widget.dispose).not.toHaveBeenCalled();

      finish[1]();
      await done;

      expect(widget.dispose).toHaveBeenCalledTimes(1);
    });

    it("should reject and leave all widgets in place when a command fails", async () => {
      const { simplify, execute, areas } = setup();
      execute.mockRejectedValue(new Error("no such command"));
      const widget = fakeWidget("unknown-widget");
      areas.main = [widget];

      await expect(simplify(Mode.show)).rejects.toThrow("no such command");

      expect(execute.mock.calls).toEqual([["application:toggle-mode"]]);
      expect(widget.dispose).not.toHaveBeenCalled();
    });
  });

  describe("widgets", () => {
    const removedIds = async (mode: Mode): Promise<string[]> => {
      const { simplify, areas } = setup();
      const widgets = allWidgetIds.map(fakeWidget);
      areas.main = widgets;

      await simplify(mode);

      return widgets
        .filter((widget) => widget.dispose.mock.calls.length > 0)
        .map((widget) => widget.id);
    };

    const removedInEditMode = [
      "jp-MainLogo",
      "jp-menu-panel",
      "jp-MainMenu",
      "jp-top-bar",
      "unknown-widget",
    ];

    // the extension README calls edit mode the full interface
    it("should remove only the logo, menus, top bar and unknown widgets in edit mode", async () => {
      expect(await removedIds(Mode.edit)).toEqual(removedInEditMode);
    });

    it("should also remove the property inspector in solve mode", async () => {
      expect(await removedIds(Mode.solve)).toEqual([
        "jp-property-inspector",
        ...removedInEditMode,
      ]);
    });

    it("should remove every widget in show mode", async () => {
      expect(await removedIds(Mode.show)).toEqual(allWidgetIds);
    });

    // Known bug: the shell hands out live iterators, and disposing while
    // iterating skips the neighbour of each removed widget. The inner assertion
    // is the correct behavior; this test fails once the bug is fixed.
    it.each([
      ["main", "DockPanel", dockPanelContainer],
      ["top", "Panel", panelContainer],
    ])(
      "should not skip adjacent disallowed widgets of the %s area held in a %s (known bug)",
      async (area, _container, createContainer) => {
        const { simplify, shellWidgets } = setup();
        const container = createContainer();
        const widgets = ["a", "b", "c", "d"].map((id) => {
          const widget = new Widget();
          widget.id = id;
          container.add(widget);
          return widget;
        });
        shellWidgets.mockImplementation((name: string) =>
          name === area ? container.iterate() : [],
        );
        expect([...container.iterate()]).toHaveLength(4);

        await simplify(Mode.show);

        const disposed = widgets.map((widget) => widget.isDisposed);
        expect([disposed[0], disposed[2]]).toEqual([true, true]);
        expect(() =>
          expect(disposed).toEqual([true, true, true, true]),
        ).toThrow();
      },
    );

    it("should sweep all seven shell areas", async () => {
      const { simplify, areas } = setup();
      const widgets = shellAreas.map((area) => {
        const widget = fakeWidget(`widget-in-${area}`);
        areas[area] = [widget];
        return widget;
      });

      await simplify(Mode.show);

      expect(widgets.map((widget) => widget.dispose.mock.calls.length)).toEqual(
        [1, 1, 1, 1, 1, 1, 1],
      );
    });
  });

  describe("grading folders", () => {
    const listing = (): Item[] => [
      ...gradingFolders.map((name) => ({ type: "directory", name })),
      { type: "directory", name: "data" },
      { type: "directory", name: "src" },
      { type: "notebook", name: "task.ipynb" },
    ];
    const names = (items: Iterable<Item>): string[] =>
      [...items].map((item) => item.name);

    it.each([
      ["solve", Mode.solve],
      ["show", Mode.show],
    ])("should hide the grading folders in %s mode", async (_name, mode) => {
      const { simplify, model } = setup();
      model._items = listing();

      await simplify(mode);

      expect(names(model.items())).toEqual(["data", "src", "task.ipynb"]);
    });

    // differs from docs/python/python.md, which excludes edit mode
    it("should hide the grading folders in edit mode too", async () => {
      const { simplify, model } = setup();
      model._items = listing();

      await simplify(Mode.edit);

      expect(names(model.items())).toEqual(["data", "src", "task.ipynb"]);
    });

    it("should keep a file that has the name of a grading folder", async () => {
      const { simplify, model } = setup();
      model._items = [{ type: "file", name: "student" }];

      await simplify(Mode.solve);

      expect(names(model.items())).toEqual(["student"]);
    });

    it("should filter later directory listings and refresh the browser once", async () => {
      const { simplify, model, refresh } = setup();

      await simplify(Mode.solve);
      model._items = listing();

      expect(names(model.items())).toEqual(["data", "src", "task.ipynb"]);
      expect(refresh).toHaveBeenCalledTimes(1);
    });
  });

  describe("rename and upload restrictions", () => {
    it("should leave rename, upload and open unrestricted in edit mode", async () => {
      const {
        simplify,
        model,
        rename,
        upload,
        documentManager,
        open,
        openOrReveal,
      } = setup();

      await simplify(Mode.edit);

      expect(model.manager.rename).toBe(rename);
      expect(model.upload).toBe(upload);
      expect(documentManager.open).toBe(open);
      expect(documentManager.openOrReveal).toBe(openOrReveal);
    });

    it.each([
      ["solve", Mode.solve],
      ["show", Mode.show],
    ])(
      "should forward an ordinary rename or move in %s mode",
      async (_name, mode) => {
        const { simplify, model, rename, guardedRename } = setup();

        await simplify(mode);
        const result = await guardedRename("a.py", "sub/b.py");

        expect(rename.mock.calls).toEqual([["a.py", "sub/b.py"]]);
        expect(rename.mock.contexts[0]).toBe(model.manager);
        expect(result).toEqual({ name: "renamed" });
      },
    );

    it.each(gradingFolders)(
      "should reject renaming something to %s",
      async (folder) => {
        const { simplify, rename, guardedRename } = setup();

        await simplify(Mode.solve);

        await expect(guardedRename("new", `x/${folder}`)).rejects.toMatchObject(
          badRequest(`The folder name ${folder} is not allowed.`),
        );
        expect(rename).not.toHaveBeenCalled();
      },
    );

    it("should let an internal caller use a grading folder name", async () => {
      const { simplify, rename, guardedRename } = setup();

      await simplify(Mode.solve);
      await guardedRename("tmp", "student", true);

      expect(rename.mock.calls).toEqual([["tmp", "student"]]);
    });

    it.each([
      [
        "moving the task file to another folder",
        "task.ipynb",
        "data/task.ipynb",
        "The file task.ipynb can't be moved.",
      ],
      [
        "renaming the task file",
        "student/task.ipynb",
        "student/other.ipynb",
        "Only the file name task.ipynb is allowed.",
      ],
      [
        "giving another file the task file name",
        "data/x.ipynb",
        "task.ipynb",
        "The file name task.ipynb is not allowed.",
      ],
    ])("should reject %s", async (_name, oldPath, newPath, message) => {
      const { simplify, rename, guardedRename } = setup();

      await simplify(Mode.solve);

      await expect(guardedRename(oldPath, newPath)).rejects.toMatchObject(
        badRequest(message),
      );
      expect(rename).not.toHaveBeenCalled();
    });

    it("should protect the task file even with the bypass flag", async () => {
      const { simplify, rename, guardedRename } = setup();

      await simplify(Mode.solve);

      await expect(
        guardedRename("task.ipynb", "x.ipynb", true),
      ).rejects.toMatchObject(
        badRequest("Only the file name task.ipynb is allowed."),
      );
      expect(rename).not.toHaveBeenCalled();
    });

    it.each([undefined, "data"])(
      "should reject uploading a file named task.ipynb (path %s)",
      async (path) => {
        const { simplify, model, upload } = setup();

        await simplify(Mode.solve);

        await expect(
          model.upload(new File([], "task.ipynb"), path),
        ).rejects.toMatchObject(
          badRequest("The file name task.ipynb is not allowed."),
        );
        expect(upload).not.toHaveBeenCalled();
      },
    );

    it.each([undefined, "data"])(
      "should forward the upload of another file (path %s)",
      async (path) => {
        const { simplify, model, upload } = setup();
        const file = new File([], "notes.txt");

        await simplify(Mode.solve);
        const result = await model.upload(file, path);

        expect(upload.mock.calls).toEqual([[file, path]]);
        expect(upload.mock.contexts[0]).toBe(model);
        expect(result).toEqual({ name: "uploaded" });
      },
    );

    it("should restrict files before the shell commands finish", async () => {
      const { simplify, execute, model, guardedRename } = setup();
      execute.mockReturnValue(new Promise(() => undefined));

      void simplify(Mode.solve);

      await expect(guardedRename("a", "student")).rejects.toThrow(
        "The folder name student is not allowed.",
      );
      await expect(model.upload(new File([], "task.ipynb"))).rejects.toThrow(
        "The file name task.ipynb is not allowed.",
      );
    });

    // only rename and upload are guarded, so the task file can be deleted
    it("should not restrict deleting files", async () => {
      const { simplify, model, deleteFile } = setup();

      await simplify(Mode.solve);

      expect(model.manager.deleteFile).toBe(deleteFile);
    });
  });

  describe("opening the task file", () => {
    const kernel = { name: "python" };
    const options = { activate: false };

    it.each([
      ["open", "task.ipynb"],
      ["open", "/task.ipynb"],
      ["openOrReveal", "task.ipynb"],
      ["openOrReveal", "/task.ipynb"],
    ] as const)(
      "should open the student task when %s is asked for %s in solve mode",
      async (method, path) => {
        const fakes = setup();
        const { simplify, documentManager, get } = fakes;

        await simplify(Mode.solve);
        const result = documentManager[method](
          path,
          "Notebook",
          kernel,
          options,
        );
        await flush();

        expect(result).toBeUndefined();
        expect(get).toHaveBeenCalledWith("/student/task.ipynb", {
          content: false,
        });
        const other = method === "open" ? "openOrReveal" : "open";
        expect(fakes[method].mock.calls).toEqual([
          ["/student/task.ipynb", "Notebook", kernel, options],
        ]);
        expect(fakes[method].mock.contexts[0]).toBe(documentManager);
        expect(fakes[other]).not.toHaveBeenCalled();
      },
    );

    it("should open nothing while the student task does not exist", async () => {
      const { simplify, documentManager, get, open, openOrReveal } = setup();
      const missing = new Error("404");
      get.mockRejectedValue(missing);
      const debug = jest.spyOn(console, "debug").mockImplementation();

      await simplify(Mode.solve);
      // eslint-disable-next-line no-restricted-syntax -- a fake, no kernel is involved
      documentManager.open("task.ipynb");
      await flush();

      expect(open).not.toHaveBeenCalled();
      expect(openOrReveal).not.toHaveBeenCalled();
      expect(debug).toHaveBeenCalledWith(
        "Ignoring open of /student/task.ipynb; not available yet",
        missing,
      );
    });

    it("should only log a failure of opening the student task", async () => {
      const { simplify, documentManager, open } = setup();
      const failure = new Error("cannot open");
      open.mockImplementation(() => {
        throw failure;
      });
      const error = jest.spyOn(console, "error").mockImplementation();

      await simplify(Mode.solve);
      // eslint-disable-next-line no-restricted-syntax -- a fake, no kernel is involved
      const result = documentManager.open("task.ipynb");
      await flush();

      expect(result).toBeUndefined();
      expect(error).toHaveBeenCalledWith(
        "Failed to open /student/task.ipynb",
        failure,
      );
    });

    it.each([
      ["open", "student/task.ipynb", { id: "opened" }],
      ["open", "data/task.ipynb", { id: "opened" }],
      ["openOrReveal", "a.py", { id: "revealed" }],
    ] as const)(
      "should pass %s of %s through unchanged in solve mode",
      async (method, path, opened) => {
        const fakes = setup();
        const { simplify, documentManager, get } = fakes;

        await simplify(Mode.solve);
        const result = documentManager[method](
          path,
          "Notebook",
          kernel,
          options,
        );

        expect(result).toEqual(opened);
        expect(fakes[method].mock.calls).toEqual([
          [path, "Notebook", kernel, options],
        ]);
        expect(get).not.toHaveBeenCalled();
      },
    );

    it("should not redirect the task file in show mode", async () => {
      const { simplify, documentManager, open, openOrReveal } = setup();

      await simplify(Mode.show);

      expect(documentManager.open).toBe(open);
      expect(documentManager.openOrReveal).toBe(openOrReveal);
    });

    it("should still simplify in solve mode without a document manager", async () => {
      const { simplify, execute, model, rename, upload } = setup();

      await simplify(Mode.solve, false);

      expect(model.manager.rename).not.toBe(rename);
      expect(model.upload).not.toBe(upload);
      expect(execute).toHaveBeenCalledTimes(2);
    });
  });
});
