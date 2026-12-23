/**
 * A stand-in for the embedded solve app which records what the platform loads
 * into it. Every document has its own id and log, so a test can tell reloads
 * apart. `sessionStorage.stubPlan` decides per method how the next documents
 * answer.
 */
export const loadStubAppHtml = `<!doctype html>
<html>
  <body>
    <script>
      const plan = JSON.parse(sessionStorage.getItem("stubPlan") || "{}");
      if (plan.once) {
        sessionStorage.removeItem("stubPlan");
      }

      const stub = {
        documentId: String(Math.random()),
        // per method: "ok" (default) | "error" | "ignore" (never answers)
        behaviour: plan.behaviour || {},
        content: "stub solution",
        log: [],
        counter: 1000,
        send(method, params) {
          window.parent.postMessage(
            { jsonrpc: "2.0", id: stub.counter++, method, params },
            "*",
          );
        },
      };
      window.stub = stub;

      const hash = async (blob) => {
        const digest = await crypto.subtle.digest(
          "SHA-256",
          await blob.arrayBuffer(),
        );

        return Array.from(new Uint8Array(digest))
          .map((byte) => byte.toString(16).padStart(2, "0"))
          .join("");
      };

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

        const entry = { method, done: false };
        stub.log.push(entry);

        if (method === "setLocale") {
          entry.language = params;
        }
        if (method === "loadTask" || method === "loadSubmission") {
          entry.language = params.language;
          entry.taskHash = await hash(params.task);
          entry.task = await params.task.text();
        }
        if (method === "loadSubmission") {
          entry.submission = await params.submission.text();
        }
        entry.done = true;

        const behaviour = stub.behaviour[method] || "ok";

        if (behaviour === "error") {
          reply({ error: "the app refused " + method });
        } else if (behaviour === "ok" && method === "getSubmission") {
          reply({
            result: {
              file: new Blob([stub.content], { type: "application/json" }),
              passedTests: [],
              failedTests: [],
            },
          });
        } else if (behaviour === "ok") {
          reply({ result: undefined });
        }
      });
    </script>
  </body>
</html>`;
