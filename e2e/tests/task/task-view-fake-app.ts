import { ConsoleMessage, Page } from "@playwright/test";

/**
 * A fake of the embedded solve app for the task view. It records what the page
 * loads into it: the method (loadTask or loadSubmission) and the text of the
 * loaded file.
 */
export type FakeViewLoad = { method: string; content: string | null };

const logPrefix = "task-view-fake-app load ";

export class FakeViewApp {
  readonly loads: FakeViewLoad[] = [];

  protected constructor() {}

  /** With `submissionError`, the app answers every loadSubmission with that error. */
  static async route(
    page: Page,
    options: { submissionError?: string } = {},
  ): Promise<FakeViewApp> {
    const app = new FakeViewApp();
    page.on("console", (message: ConsoleMessage) => {
      const text = message.text();
      if (text.startsWith(logPrefix)) {
        app.loads.push(JSON.parse(text.slice(logPrefix.length)));
      }
    });
    await page.route("**/scratch/solve**", (route) =>
      route.fulfill({
        status: 200,
        contentType: "text/html",
        body: body(options.submissionError ?? null),
      }),
    );
    return app;
  }

  get last(): FakeViewLoad | undefined {
    return this.loads.at(-1);
  }
}

const body = (submissionError: string | null): string => `
  <body>
    <div>Fake solve app</div>
    <script>
      const submissionError = ${JSON.stringify(submissionError)};
      window.addEventListener("message", async (event) => {
        const message = event.data;
        if (!message || !message.method || "result" in message || "error" in message) {
          return;
        }
        const respond = (answer) =>
          event.source.postMessage(
            { jsonrpc: "2.0", id: message.id, method: message.method, ...answer },
            { targetOrigin: event.origin },
          );
        const log = async (file) =>
          console.log(
            ${JSON.stringify(logPrefix)} +
              JSON.stringify({ method: message.method, content: file ? await file.text() : null }),
          );
        switch (message.method) {
          case "getHeight":
            respond({ result: 400 });
            break;
          case "loadTask":
            await log(message.params.task);
            respond({ result: null });
            break;
          case "loadSubmission":
            await log(message.params.submission);
            respond(submissionError ? { error: submissionError } : { result: null });
            break;
          default:
            respond({ result: null });
        }
      });
    </script>
  </body>`;
