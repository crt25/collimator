/**
 * A stand-in for the embedded task editor. It speaks the iframe RPC protocol of
 * the platform: it answers `getHeight`, `loadTask`, `importTask`, `setLocale`
 * and `getTask`. What `getTask` returns is injected into the document when the
 * test routes it, and every request it receives is sent to `/__editor-log`, so
 * a test can see what the platform loaded into it.
 */
export type EditorTest = {
  identifier: string;
  name: string;
  contextName: string;
};

export type EditorSettings = {
  taskContent: string;
  solutionContent: string;
  passedTests: EditorTest[];
  failedTests: EditorTest[];
};

export const editorStubHtml = (
  settings: EditorSettings,
): string => `<!doctype html>
<html>
  <body>
    <script>
      const settings = ${JSON.stringify(settings)};

      const log = (entry) =>
        fetch("/__editor-log", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(entry),
        });

      window.addEventListener("message", async (event) => {
        const data = event.data;

        if (!data || !data.method || "result" in data || "error" in data) {
          return;
        }

        const { id, method, params } = data;
        const reply = (body) =>
          event.source.postMessage(
            { jsonrpc: "2.0", id, method, ...body },
            event.origin,
          );

        if (method === "getHeight") {
          reply({ result: 600 });
          return;
        }

        const entry = { method };
        if (method === "loadTask") {
          entry.useDefaultTask = params.useDefaultTask === true;
          entry.task = params.task ? await params.task.text() : null;
        }
        await log(entry);

        if (method === "getTask") {
          reply({
            result: {
              file: new Blob([settings.taskContent], {
                type: "application/octet-stream",
              }),
              initialSolution: {
                file: new Blob([settings.solutionContent], {
                  type: "application/octet-stream",
                }),
                passedTests: settings.passedTests,
                failedTests: settings.failedTests,
              },
            },
          });
          return;
        }

        reply({ result: undefined });
      });
    </script>
  </body>
</html>`;
