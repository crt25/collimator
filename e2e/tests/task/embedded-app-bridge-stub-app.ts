/**
 * A stand-in for the embedded app (Scratch or Jupyter) in every mode. It speaks
 * the iframe RPC protocol of the platform. Every request it receives is asked
 * of the test at `/__bridge`, with the document it came to, and the test
 * answers how to react ("ok", "error", "ignore", or "hold" until released).
 * What the platform answers to the requests the app sends itself is reported
 * there as well. `window.stub.send(method, params)` pushes an app message and
 * resolves with the answer of the platform.
 */
export const bridgeStubHtml = `<!doctype html>
<html>
  <body>
    <script>
      const documentId = String(Math.random());
      const pending = new Map();
      let counter = 1000;

      const ask = async (entry) => {
        const response = await fetch("/__bridge", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ documentId, ...entry }),
        });

        return response.json();
      };

      window.stub = {
        documentId,
        send(method, params) {
          const id = counter++;

          return new Promise((resolve) => {
            pending.set(id, resolve);
            window.parent.postMessage(
              { jsonrpc: "2.0", id, method, params },
              "*",
            );
          });
        },
      };

      window.addEventListener("message", async (event) => {
        const data = event.data;

        if (!data || !data.method) {
          return;
        }

        if ("result" in data || "error" in data) {
          const outcome = "error" in data ? "error" : "ok";
          pending.get(data.id)?.({ method: data.method, outcome });
          pending.delete(data.id);
          await ask({ kind: "reply", method: data.method, outcome });
          return;
        }

        const { id, method, params } = data;
        const reply = (body) =>
          event.source.postMessage(
            { jsonrpc: "2.0", id, method, ...body },
            event.origin,
          );

        const entry = { kind: "request", method };
        if (method === "setLocale") {
          entry.language = params;
        }
        if (params && typeof params === "object") {
          if (params.language) {
            entry.language = params.language;
          }
          if (params.task && params.task.text) {
            entry.task = await params.task.text();
          }
          if (params.submission && params.submission.text) {
            entry.submission = await params.submission.text();
          }
          if (params.useDefaultTask) {
            entry.useDefaultTask = true;
          }
          if (params.subTaskId !== undefined) {
            entry.subTaskId = params.subTaskId;
          }
        }

        const decision = await ask(entry);

        if (decision.action === "ignore") {
          return;
        }
        if (decision.action === "error") {
          reply({ error: decision.error });
          return;
        }

        if (method === "getHeight") {
          reply({ result: decision.height });
        } else if (method === "getTask") {
          reply({
            result: {
              file: new Blob(["task of the stub"]),
              initialSolution: {
                file: new Blob(["solution of the stub"]),
                passedTests: [],
                failedTests: [],
              },
            },
          });
        } else if (method === "exportTask") {
          reply({
            result: {
              file: new Blob(["task of the stub"]),
              filename: "exported-by-the-stub.sb3",
            },
          });
        } else if (method === "getSubmission") {
          reply({
            result: {
              file: new Blob(["submission of the stub"]),
              passedTests: [],
              failedTests: [],
            },
          });
        } else {
          reply({ result: undefined });
        }
      });
    </script>
  </body>
</html>`;
