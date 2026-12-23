/**
 * A minimal stand-in for the embedded solve app. It speaks the iframe RPC
 * protocol of the platform, so a test decides what `getSubmission` answers and
 * can push app messages to the platform.
 */
export const stubAppHtml = `<!doctype html>
<html>
  <body>
    <script>
      const stub = {
        // "result" | "error" | "ignore" (never answers)
        behaviour: "result",
        content: "stub solution",
        passedTests: [],
        failedTests: [],
        requests: [],
        counter: 1000,
        send(method, params) {
          window.parent.postMessage(
            { jsonrpc: "2.0", id: stub.counter++, method, params },
            "*",
          );
        },
      };
      window.stub = stub;

      window.addEventListener("message", (event) => {
        const data = event.data;

        if (!data || !data.method || "result" in data || "error" in data) {
          return;
        }

        const { id, method } = data;
        const reply = (body) =>
          event.source.postMessage(
            { jsonrpc: "2.0", id, method, ...body },
            event.origin,
          );

        stub.requests.push(method);

        if (method === "getHeight") {
          reply({ result: 600 });
          return;
        }

        if (method !== "getSubmission") {
          reply({ result: undefined });
          return;
        }

        if (stub.behaviour === "error") {
          reply({ error: "the app could not build the submission" });
        } else if (stub.behaviour === "result") {
          reply({
            result: {
              file: new Blob([stub.content], { type: "application/json" }),
              passedTests: stub.passedTests,
              failedTests: stub.failedTests,
            },
          });
        }
      });
    </script>
  </body>
</html>`;
