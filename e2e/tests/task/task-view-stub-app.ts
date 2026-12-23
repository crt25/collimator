/**
 * A stand-in for the embedded app of the task preview page. It answers
 * `getHeight` as the plan says and records every other request it gets.
 * `sessionStorage.stubPlan` decides how the next documents answer, per method:
 * "ok" (default), "error", "ignore" (never answers) and, for `getHeight` only,
 * "hold" (answers after `stub.releaseHeight()`).
 */
export const viewStubAppHtml = `<!doctype html>
<html>
  <body>
    <script>
      const plan = JSON.parse(sessionStorage.getItem("stubPlan") || "{}");
      if (plan.once) {
        sessionStorage.removeItem("stubPlan");
      }

      const heldHeights = [];
      const stub = {
        documentId: String(Math.random()),
        behaviour: plan.behaviour || {},
        height: 600,
        heightRequests: 0,
        log: [],
        counter: 1000,
        send(method, params) {
          window.parent.postMessage(
            { jsonrpc: "2.0", id: stub.counter++, method, params },
            "*",
          );
        },
        releaseHeight() {
          stub.behaviour.getHeight = "ok";
          heldHeights.splice(0).forEach((answer) => answer());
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
          stub.heightRequests++;
          const behaviour = stub.behaviour.getHeight || "ok";

          if (behaviour === "error") {
            reply({ error: "the app cannot tell its height" });
          } else if (behaviour === "hold") {
            heldHeights.push(() => reply({ result: stub.height }));
          } else if (behaviour === "ok") {
            reply({ result: stub.height });
          }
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
        } else if (behaviour === "ok") {
          reply({ result: undefined });
        }
      });
    </script>
  </body>
</html>`;
