import { test, expect } from "playwright-test-coverage";
import {
  defineCustomMessageEvent,
  MockMessageEvent,
} from "./mock-message-event";
import { ScratchEditorPage } from "./page-objects/scratch-editor";
import { sendRpc, waitForResponse } from "./rpc-helpers";
import type { Page } from "playwright/test";

declare global {
  interface Window {
    // we store posted messages on the window object instead of actually posting so we can assert on them
    postedMessages: { message: unknown; options: unknown }[];
    MockMessageEvent: typeof MockMessageEvent;
  }
}

/** The ids of the messages the app has posted, in order. */
const postedIds = (pwPage: Page): Promise<unknown[]> =>
  pwPage.evaluate(() =>
    window.postedMessages.map((m) => (m.message as { id?: unknown }).id),
  );

/** Opens the app and waits until it is ready. Not in the `beforeEach`: one test sends its message before that. */
const openApp = async (pwPage: Page, baseURL: string): Promise<void> => {
  await pwPage.goto(`${baseURL}/solve`);
  await pwPage.waitForSelector(ScratchEditorPage.zoomResetButtonSelector);
};

test.describe("/solve message handling", () => {
  test.beforeEach(async ({ page }) => {
    await defineCustomMessageEvent(page);

    await page.addInitScript(() => {
      window.postedMessages = [];

      // @ts-expect-error - we mock the parent window
      window.parent = {
        postMessage: (message, options) => {
          window.postedMessages.push({ message, options });
        },
      };
    });
  });

  test("answers a message that arrives before the app is ready, once", async ({
    page: pwPage,
    baseURL,
  }) => {
    // The page creates its message buffer in an inline script. Send a request right after that,
    // when the buffer listener is installed and the app is not.
    await pwPage.addInitScript(() => {
      let buffer: unknown;

      Object.defineProperty(window, "bufferedMessages", {
        configurable: true,
        get: () => buffer,
        set: (value) => {
          buffer = value;

          queueMicrotask(() =>
            window.dispatchEvent(
              new window.MockMessageEvent(window.parent, {
                id: 77,
                method: "getHeight",
              }),
            ),
          );
        },
      });
    });

    await openApp(pwPage, baseURL!);

    const response = await waitForResponse(pwPage, 77, "getHeight");

    expect(response.result).toEqual(expect.any(Number));
    expect((await postedIds(pwPage)).filter((id) => id === 77)).toHaveLength(1);
  });

  test("ignores a message that does not come from the window of the platform", async ({
    page: pwPage,
    baseURL,
  }) => {
    await openApp(pwPage, baseURL!);

    await pwPage.evaluate(() => {
      // the source is this window, not the parent
      window.dispatchEvent(
        new window.MockMessageEvent(window, { id: 78, method: "getHeight" }),
      );
    });

    // the app handles messages in order: once this one is answered, 78 would have been
    await sendRpc(pwPage, { id: 79, method: "getHeight" });

    expect(await postedIds(pwPage)).toEqual([79]);
  });

  test("ignores a message that is not an object", async ({
    page: pwPage,
    baseURL,
  }) => {
    await openApp(pwPage, baseURL!);

    await pwPage.evaluate(() => {
      window.dispatchEvent(
        new window.MockMessageEvent(window.parent, "setImmediate$abc$1"),
      );
    });

    await sendRpc(pwPage, { id: 80, method: "getHeight" });

    expect(await postedIds(pwPage)).toEqual([80]);
  });

  test("answers a request with a method it does not know", async ({
    page: pwPage,
    baseURL,
  }) => {
    await openApp(pwPage, baseURL!);

    await pwPage.evaluate(() => {
      window.dispatchEvent(
        new window.MockMessageEvent(window.parent, {
          jsonrpc: "2.0",
          id: 81,
          method: "noSuchMethod",
        }),
      );
    });

    await sendRpc(pwPage, { id: 82, method: "getHeight" });

    const unknownAnswers = await pwPage.evaluate(() =>
      window.postedMessages
        .map((m) => m.message as { id?: number })
        .filter((message) => message.id === 81),
    );

    expect(unknownAnswers).toEqual([
      {
        jsonrpc: "2.0",
        id: 81,
        method: "noSuchMethod",
        error: "No handler for method noSuchMethod",
      },
    ]);
  });

  test("answers a request that is sent twice with the same id twice", async ({
    page: pwPage,
    baseURL,
  }) => {
    await openApp(pwPage, baseURL!);

    await pwPage.evaluate(() => {
      for (let i = 0; i < 2; i++) {
        window.dispatchEvent(
          new window.MockMessageEvent(window.parent, {
            id: 83,
            method: "getHeight",
          }),
        );
      }
    });

    await sendRpc(pwPage, { id: 84, method: "getHeight" });

    expect((await postedIds(pwPage)).filter((id) => id === 83)).toHaveLength(2);
  });
});
