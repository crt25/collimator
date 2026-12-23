/**
 * A stand-in for the embedded solve app that opens in the modal of a reference
 * solution. It speaks the iframe RPC protocol of the platform and sends every
 * request it receives, with the document it came to, to `/__solve-log`. What
 * it answers on `getSubmission` is read from `/__solve-settings` when the
 * request arrives, so a test can change it while the modal is open.
 */
export type SolveBehaviour = "ok" | "error";

export type SolveTest = {
  identifier?: string | null;
  name: string;
  contextName?: string | null;
};

export type SolveSettings = {
  behaviour: SolveBehaviour;
  content: string;
  passedTests: SolveTest[];
  failedTests: SolveTest[];
};

export const solveStubHtml = `<!doctype html>
<html>
  <body>
    <script>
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
        fetch("/__solve-log", {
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
        if (method === "loadTask" || method === "loadSubmission") {
          entry.language = params.language;
          entry.task = params.task ? await params.task.text() : null;
          entry.taskHash = params.task ? await hash(params.task) : null;
          entry.submission = params.submission
            ? await params.submission.text()
            : null;
          entry.submissionHash = params.submission
            ? await hash(params.submission)
            : null;
          entry.submissionType = params.submission
            ? params.submission.type
            : null;
        }
        await log(entry);

        if (method !== "getSubmission") {
          reply({ result: undefined });
          return;
        }

        const settings = await (await fetch("/__solve-settings")).json();

        if (settings.behaviour === "error") {
          reply({ error: "the app could not build the submission" });
          return;
        }

        reply({
          result: {
            file: new Blob([settings.content], { type: "application/json" }),
            passedTests: settings.passedTests,
            failedTests: settings.failedTests,
          },
        });
      });
    </script>
  </body>
</html>`;
