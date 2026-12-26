/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { Frame, Page } from "@playwright/test";
import { expect } from "../../helpers";
import { bridgeStubHtml } from "./embedded-app-bridge-stub-app";

export type Behaviour = "ok" | "error" | "ignore" | "hold";

export type BridgeEntry = {
  documentId: string;
  kind: "request" | "reply";
  method: string;
  outcome?: "ok" | "error";
  language?: string;
  task?: string;
  submission?: string;
  useDefaultTask?: boolean;
  subTaskId?: string;
};

type Rule = { method: string; behaviour: Behaviour; document?: number };

type StubWindow = {
  stub: {
    documentId: string;
    send: (
      method: string,
      params: unknown,
    ) => Promise<{ method: string; outcome: "ok" | "error" }>;
  };
};

/** The stand-in app as the test sees it: what it got, and how it answers. */
export class BridgeApp {
  /** The height the app reports to `getHeight`. */
  height = 600;
  /** Everything the app saw, in the order it reached the test. */
  readonly log: BridgeEntry[] = [];
  /** The address of every document of the app that was served. */
  readonly served: string[] = [];
  private readonly rules: Rule[] = [];
  private readonly held = new Map<string, (() => void)[]>();

  /** The documents of the app in the order they first appeared. */
  documents(): string[] {
    return [...new Set(this.log.map((entry) => entry.documentId))];
  }

  /** The requests the platform sent, optionally of one method or document. */
  requests(method?: string, document?: number): BridgeEntry[] {
    const id = document === undefined ? undefined : this.documents()[document];

    return this.log.filter(
      (entry) =>
        entry.kind === "request" &&
        (method === undefined || entry.method === method) &&
        (id === undefined || entry.documentId === id),
    );
  }

  /** The answers of the platform to what the app sent itself. */
  replies(): string[] {
    return this.log
      .filter((entry) => entry.kind === "reply")
      .map((entry) => `${entry.method}:${entry.outcome}`);
  }

  /** `method` or `method:language` of the requests, in order. */
  summary(document?: number): string[] {
    return this.requests(undefined, document).map((entry) =>
      entry.language ? `${entry.method}:${entry.language}` : entry.method,
    );
  }

  /** How the app answers a method from now on (in one document, or all). */
  behave(method: string, behaviour: Behaviour, document?: number): void {
    this.rules.push({ method, behaviour, document });
  }

  /** Answers the requests of the method which are held, and every later one. */
  release(method: string): void {
    this.rules.push({ method, behaviour: "ok" });
    for (const answer of this.held.get(method)?.splice(0) ?? []) {
      answer();
    }
  }

  /** Waits until the app has been asked this often. */
  async waitForRequests(
    method: string,
    count: number,
    document?: number,
  ): Promise<void> {
    await expect
      .poll(() => this.requests(method, document).length)
      .toBeGreaterThanOrEqual(count);
  }

  async decide(entry: BridgeEntry) {
    const index = this.documents().indexOf(entry.documentId);
    const rule = this.rules
      .filter(
        (candidate) =>
          candidate.method === entry.method &&
          (candidate.document === undefined || candidate.document === index),
      )
      .at(-1);
    const behaviour = rule?.behaviour ?? "ok";

    if (behaviour === "hold") {
      await new Promise<void>((resolve) => {
        const waiting = this.held.get(entry.method) ?? [];
        waiting.push(resolve);
        this.held.set(entry.method, waiting);
      });
    }

    return {
      action: behaviour === "hold" ? "ok" : behaviour,
      error: `the app refused ${entry.method}`,
      height: this.height,
    };
  }
}

/** Serves the stand-in for the Scratch app (every mode) and the Jupyter host. */
export const routeBridgeApp = async (page: Page): Promise<BridgeApp> => {
  const app = new BridgeApp();

  const serve = (route: Parameters<Parameters<Page["route"]>[1]>[0]) => {
    app.served.push(route.request().url());

    return route.fulfill({ contentType: "text/html", body: bridgeStubHtml });
  };

  await page.route(/\/scratch\/(solve|edit|show)(\?|$)/, serve);
  await page.route("**/jupyter/lab/index.html*", serve);
  await page.route("**/__bridge", async (route) => {
    const entry = route.request().postDataJSON() as BridgeEntry;
    app.log.push(entry);
    const body =
      entry.kind === "request" ? await app.decide(entry) : { action: "ok" };

    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(body),
    });
  });

  return app;
};

/** The frame of the app which is in the page now (the newest one). */
export const appFrame = (page: Page): Frame => {
  const frame = page
    .frames()
    .filter((candidate) => candidate !== page.mainFrame())
    .at(-1);

  if (!frame) {
    throw new Error("the app frame is not available");
  }

  return frame;
};

/**
 * The app sends a message to the platform and waits for the answer. `params` is
 * the source of an expression, evaluated inside the app.
 */
export const push = (page: Page, method: string, params = "undefined") =>
  appFrame(page).evaluate(
    ([name, expression]) =>
      (window as unknown as StubWindow).stub.send(
        name,
        new Function(`return (${expression})`)(),
      ),
    [method, params] as const,
  );

/** The document id of the app which is in the page now. */
export const currentDocument = (page: Page) =>
  appFrame(page).evaluate(
    () => (window as unknown as StubWindow).stub.documentId,
  );

/** Reloads the app and waits until its new document has been served. */
export const reload = async (page: Page, app: BridgeApp) => {
  const before = app.served.length;
  await appFrame(page).evaluate(() => window.location.reload());
  await expect.poll(() => app.served.length).toBeGreaterThan(before);
};

/** Remembers whether a text was in the page at any moment. */
export const watchText = (page: Page, text: string) =>
  page.addInitScript((needle) => {
    const target = window as unknown as { seen: Record<string, boolean> };
    target.seen = { ...target.seen, [needle]: false };
    new MutationObserver(() => {
      if (document.body?.innerText.includes(needle)) {
        target.seen[needle] = true;
      }
    }).observe(document, {
      subtree: true,
      childList: true,
      characterData: true,
    });
  }, text);

export const wasSeen = (page: Page, text: string): Promise<boolean> =>
  page.evaluate(
    (needle) =>
      (window as unknown as { seen: Record<string, boolean> }).seen[needle],
    text,
  );

/** The multipart text parts of a request, by name. */
export const parts = (body: string): Record<string, string> => {
  const found: Record<string, string> = {};

  for (const match of body.matchAll(
    /Content-Disposition: form-data; name="([^"]+)"\r?\n\r?\n([^\r\n]*)\r?\n/g,
  )) {
    found[match[1]] = match[2];
  }

  return found;
};
