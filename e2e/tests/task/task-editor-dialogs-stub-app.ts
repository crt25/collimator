/**
 * A stand-in for the embedded task editor. It speaks the iframe RPC protocol of
 * the platform and sends every request it receives, with the document it came
 * to, to `/__editor-log`. `behaviour` decides per method how it answers:
 * "ok" (default), "error" (answers with an error), "hold" (answers after the
 * test released it) or "ignore" (never answers).
 */
export type EditorBehaviour = "ok" | "error" | "hold" | "ignore";

export type EditorSettings = {
  taskContent: string;
  solutionContent: string;
  passedTests: { identifier: string; name: string; contextName: string }[];
  failedTests: { identifier: string; name: string; contextName: string }[];
  exportFilename: string;
  behaviour: Record<string, EditorBehaviour>;
};

export const editorStubHtml = (
  settings: EditorSettings,
): string => `<!doctype html>
<html>
  <body>
    <script>
      const settings = ${JSON.stringify(settings)};
      const documentId = String(Math.random());

      const hash = async (blob) => {
        const digest = await crypto.subtle.digest(
          "SHA-256",
          await blob.arrayBuffer(),
        );

        return Array.from(new Uint8Array(digest))
          .map((byte) => byte.toString(16).padStart(2, "0"))
          .join("");
      };

      const log = (entry) =>
        fetch("/__editor-log", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ documentId, ...entry }),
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
        if (method === "loadTask" || method === "importTask") {
          entry.language = params.language;
          entry.useDefaultTask = params.useDefaultTask === true;
          entry.task = params.task ? await params.task.text() : null;
          entry.taskHash = params.task ? await hash(params.task) : null;
        }
        if (method === "setLocale") {
          entry.language = params;
        }
        await log(entry);

        const behaviour = settings.behaviour[method] || "ok";

        if (behaviour === "ignore") {
          return;
        }
        if (behaviour === "hold") {
          await fetch("/__editor-hold");
        }
        if (behaviour === "error") {
          reply({ error: "the editor refused " + method });
          return;
        }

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
        if (method === "exportTask") {
          reply({
            result: {
              file: new Blob([settings.taskContent], {
                type: "application/octet-stream",
              }),
              filename: settings.exportFilename,
            },
          });
          return;
        }

        reply({ result: undefined });
      });
    </script>
  </body>
</html>`;
