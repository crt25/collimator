import { ConsoleMessage, Page, Route } from "@playwright/test";

/**
 * A fake embedded editor for the task form and task view tests.
 *
 * It speaks the JSON-RPC protocol of libraries/iframe-rpc (the shared
 * tests/task/dummy-app.js answers getTask with a bare Blob, which TaskForm
 * cannot use). It answers getHeight, setLocale, loadTask and getTask:
 *
 * - loadTask is recorded: every call is logged to the console with the prefix
 *   below, with `useDefaultTask` and the text of the loaded task file, and
 *   collected in `FakeEditor.loads`.
 * - getTask returns `{ file, initialSolution: { file, passedTests, failedTests } }`.
 *   The file holds the loaded content ("default task" after useDefaultTask), or
 *   `editedContent` when the test set one (an "editor change"). The tests of
 *   the initial solution come from `passedTests` / `failedTests`.
 *
 * The options are read when the iframe is requested, so a test can change them
 * between two openings of the editor.
 */

export type FakeEditorTest = {
  identifier: string | null;
  name: string;
  contextName: string | null;
};

export type FakeEditorOptions = {
  editedContent?: string;
  passedTests: FakeEditorTest[];
  failedTests: FakeEditorTest[];
};

export type FakeEditorLoad = {
  useDefaultTask: boolean;
  task: string | null;
  url: string;
};

export const fakeDefaultTask = "default task";

export const fakeTest = (name: string): FakeEditorTest => ({
  identifier: name,
  name,
  contextName: null,
});

const logPrefix = "task-fake-editor loadTask ";

export class FakeEditor {
  readonly loads: FakeEditorLoad[] = [];
  readonly options: FakeEditorOptions = {
    passedTests: [fakeTest("test one")],
    failedTests: [],
  };

  protected constructor(private readonly page: Page) {}

  static async route(page: Page): Promise<FakeEditor> {
    const editor = new FakeEditor(page);
    await editor.install();
    return editor;
  }

  /** Simulates a change in the editor: the next getTask returns this content. */
  edit(content: string | undefined): void {
    this.options.editedContent = content;
  }

  setTests(passed: FakeEditorTest[], failed: FakeEditorTest[]): void {
    this.options.passedTests = passed;
    this.options.failedTests = failed;
  }

  private async install(): Promise<void> {
    this.page.on("console", (message: ConsoleMessage) => {
      const text = message.text();
      if (text.startsWith(logPrefix)) {
        const load = JSON.parse(text.slice(logPrefix.length));
        this.loads.push({ ...load, url: message.location().url });
      }
    });

    const handler = (route: Route): Promise<void> =>
      route.fulfill({
        status: 200,
        contentType: "text/html",
        body: this.body(),
      });

    for (const url of FakeEditor.urls) {
      await this.page.route(url, handler);
    }
  }

  private static readonly urls = [
    "**/scratch/edit**",
    "**/jupyter/lab/index.html**",
  ];

  private body(): string {
    return `
      <body>
        <div class="fake-editor">Fake editor</div>
        <script>
          const options = ${JSON.stringify(this.options)};
          let content = null;

          const respond = (event, message) =>
            event.source.postMessage(
              { jsonrpc: "2.0", id: event.data.id, ...message },
              { targetOrigin: event.origin },
            );

          window.addEventListener("message", async (event) => {
            const message = event.data;

            if (
              typeof message !== "object" ||
              message === null ||
              !("method" in message) ||
              "result" in message ||
              "error" in message
            ) {
              return;
            }

            switch (message.method) {
              case "getHeight":
                respond(event, { method: "getHeight", result: 400 });
                break;
              case "setLocale":
                respond(event, { method: "setLocale", result: null });
                break;
              case "loadTask": {
                const params = message.params ?? {};
                const task = params.task ? await params.task.text() : null;
                content = params.useDefaultTask ? ${JSON.stringify(fakeDefaultTask)} : task;
                console.log(
                  ${JSON.stringify(logPrefix)} +
                    JSON.stringify({ useDefaultTask: !!params.useDefaultTask, task }),
                );
                respond(event, { method: "loadTask", result: null });
                break;
              }
              case "getTask": {
                const saved = options.editedContent ?? content ?? "";
                respond(event, {
                  method: "getTask",
                  result: {
                    file: new Blob([saved], { type: "application/json" }),
                    initialSolution: {
                      file: new Blob(["solution of " + saved], {
                        type: "application/json",
                      }),
                      passedTests: options.passedTests,
                      failedTests: options.failedTests,
                    },
                  },
                });
                break;
              }
            }
          });
        </script>
      </body>`;
  }
}
