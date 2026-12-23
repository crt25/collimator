/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { Locator, Page, Request } from "@playwright/test";
import { expect } from "../../helpers";
import { adminUser } from "../../setup/seeding/user";
import { ClassFormPageModel } from "../classes/class-form-page-model";

export const connectivityText =
  "The server could not be reached. Please check your internet connection and try again.";
export const genericLoadText =
  "An error occurred while loading this content. Please try again later.";

export const classesPath = "/api/v0/classes";
export const classPath = (classId: number | string) =>
  `${classesPath}/${classId}`;
export const sessionPath = (classId: number, sessionId: number) =>
  `${classPath(classId)}/sessions/${sessionId}`;

export type Answer =
  | { status: number; contentType?: string; body?: string }
  | "abort";

/** The answer of a backend which refuses with a JSON message. */
export const jsonAnswer = (
  status: number,
  body: Record<string, unknown> = { message: "refused by the test" },
): Answer => ({
  status,
  contentType: "application/json",
  body: JSON.stringify(body),
});

/** A gateway page instead of the JSON of the backend. */
export const gatewayAnswer = (status: number): Answer => ({
  status,
  contentType: "text/html",
  body: "<html><body>Bad Gateway</body></html>",
});

/**
 * Answers the requests of a method to a path with `answer` instead of asking the
 * backend, the first `times` of them (all by default). `seen()` is the number of
 * requests of that method to that path, answered by the test or not.
 */
export const answerWith = async (
  page: Page,
  method: string,
  path: string,
  answer: Answer,
  times = Infinity,
): Promise<{ seen: () => number }> => {
  let remaining = times;
  let count = 0;

  await page.route(
    (url) => url.pathname === path,
    (route) => {
      if (route.request().method() !== method) {
        return route.fallback();
      }
      count++;
      if (remaining <= 0) {
        return route.fallback();
      }
      remaining--;

      if (answer === "abort") {
        return route.abort("failed");
      }

      return route.fulfill({
        status: answer.status,
        contentType: answer.contentType,
        headers: { "Access-Control-Allow-Origin": "*" },
        body: answer.body,
      });
    },
  );

  return { seen: () => count };
};

/** Lets the requests of a method to a path wait until `release` is called. */
export const holdAnswer = async (
  page: Page,
  method: string,
  path: string,
): Promise<{ release: () => void; seen: () => number }> => {
  let release = (): void => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  let count = 0;

  await page.route(
    (url) => url.pathname === path,
    async (route) => {
      if (route.request().method() !== method) {
        return route.fallback();
      }
      count++;
      await held;
      try {
        await route.continue();
      } catch {
        // the page went away while the request was waiting
      }
    },
  );

  return { release, seen: () => count };
};

export type ConsoleLine = { type: string; text: string };

/** Collects what the page writes to the console, from now on. */
export const watchConsole = (page: Page): { lines: ConsoleLine[] } => {
  const watched = { lines: [] as ConsoleLine[] };
  page.on("console", (message) => {
    watched.lines.push({ type: message.type(), text: message.text() });
  });

  return watched;
};

/** Counts the requests of a method to a path which leave the page. */
export const countRequests = (
  page: Page,
  method: string,
  path: string,
): { count: () => number } => {
  let count = 0;
  page.on("request", (request: Request) => {
    if (
      request.method() === method &&
      new URL(request.url()).pathname === path
    ) {
      count++;
    }
  });

  return { count: () => count };
};

/** The spinner the pages show while a request is outstanding. */
export const spinner = (page: Page): Locator =>
  page.locator(".p-progress-spinner");

export const connectivityMessages = (page: Page): Locator =>
  page.getByText(connectivityText);
export const genericMessages = (page: Page): Locator =>
  page.getByText(genericLoadText);

/**
 * Tells the page that the window has the focus again, until `done` says that
 * the page reacted. The data library asks for new data at most once in a while
 * (it ignores a focus within a few seconds of the last one), so one event is
 * not enough.
 */
export const focusUntil = async (page: Page, done: () => boolean) => {
  await expect(async () => {
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    expect(done()).toBe(true);
  }, "the page did not ask for new data when the window got the focus").toPass({
    intervals: [500, 1000],
    timeout: 20_000,
  });
};

/** Like `focusUntil`, for the browser getting its connection back. */
export const onlineUntil = async (page: Page, done: () => boolean) => {
  await expect(async () => {
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    expect(done()).toBe(true);
  }, "the page did not ask for new data when the connection came back").toPass({
    intervals: [500, 1000],
    timeout: 20_000,
  });
};

/**
 * Looks once, as `expectNotShown` of the task specs does: call it after
 * something which shows that the page has handled the action.
 */
export const expectNone = async (locator: Locator) => {
  expect(await locator.count()).toBe(0);
};

/** A promise which is settled by calling `open`, to hold an answer back. */
export const makeGate = (): { gate: Promise<void>; open: () => void } => {
  let open = (): void => {};
  const gate = new Promise<void>((resolve) => (open = resolve));

  return { gate, open };
};

/**
 * Keeps only the classes `keep` accepts in the answer of the list, so the classes of
 * other specs in the shared database neither fill pages nor get in the way. `keep`
 * is called at each request. The answer waits for `gate` when it is given.
 */
export const routeRealClasses = async (
  page: Page,
  keep: (item: { id: number; name: string }) => boolean,
  gate?: Promise<void>,
) => {
  await page.route(
    (url) => url.pathname === classesPath,
    async (route) => {
      if (route.request().method() !== "GET") {
        return route.fallback();
      }
      try {
        await gate;
        const response = await route.fetch();
        const body: { id: number; name: string }[] = await response.json();
        await route.fulfill({
          response,
          json: body.filter(keep),
        });
      } catch {
        // the page went away while the answer was on its way
      }
    },
  );
};

export const knownErrorTexts = {
  TASK_IN_USE_BY_LESSON_OR_CLASS_WITH_STUDENTS:
    "Cannot perform this action because the task is currently in use by one or more lessons or classes with students.",
  TASK_IN_OTHER_USERS_LESSON:
    "Cannot perform this action because the task is currently in use by one or more other users' lessons.",
  USER_OWNS_CLASSES:
    "Cannot perform this action because the user owns one or more classes.",
  GENERIC_ERROR: "An unexpected error occurred. Please try again later.",
  DUPLICATE_REFERENCE_SOLUTION:
    "Duplicate reference solutions detected. Please ensure all reference solutions are unique.",
};

/**
 * Stops every request to a host which is not the local one, so that a test which
 * ends in a sign-out can never reach an identity provider.
 */
export const blockExternalHosts = async (page: Page) => {
  await page.route(
    (url) => url.hostname !== "localhost" && url.hostname !== "127.0.0.1",
    (route) => route.abort(),
  );
};

/**
 * Records, from before the first page loads and over every navigation, which of
 * the given texts the page has shown at any moment. Read with `shown()`.
 */
export const watchTexts = async (
  page: Page,
  texts: string[],
): Promise<{ shown: () => string[] }> => {
  const seen = new Set<string>();
  await page.exposeFunction("reportShownText", (text: string) => {
    seen.add(text);
  });
  await page.addInitScript((watched: string[]) => {
    const look = (): void => {
      const content = document.body?.innerText ?? "";
      for (const text of watched) {
        if (content.includes(text)) {
          (
            window as unknown as { reportShownText: (t: string) => void }
          ).reportShownText(text);
        }
      }
    };
    new MutationObserver(look).observe(document, {
      childList: true,
      subtree: true,
      characterData: true,
    });
  }, texts);

  return { shown: () => [...seen] };
};

/**
 * Records the keys the page removes from its local storage, from before the first
 * page loads and over every navigation. (The login of the tests is put back into
 * each new document, so the storage itself shows no removal.)
 */
export const watchStorageRemovals = async (
  page: Page,
): Promise<{ removed: () => string[] }> => {
  const keys: string[] = [];
  await page.exposeFunction("reportRemovedKey", (key: string) => {
    keys.push(key);
  });
  await page.addInitScript(() => {
    const original = Storage.prototype.removeItem;
    Storage.prototype.removeItem = function (key: string): void {
      (
        window as unknown as { reportRemovedKey: (k: string) => void }
      ).reportRemovedKey(key);
      original.call(this, key);
    };
  });

  return { removed: () => [...keys] };
};

/** Stops the clock of the page, so that no timer of the page fires on its own. */
export const freezeClock = async (page: Page) => {
  const now = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(now + 100);
};

/** Lets the given number of seconds pass on the frozen clock of the page. */
export const passSeconds = (page: Page, seconds: number) =>
  page.clock.fastForward(seconds * 1000);

/**
 * Moves the time of the frozen clock on without firing a timer of the page, so
 * that the data library sees that time has passed but no retry or refresh starts.
 */
export const jumpSeconds = async (page: Page, seconds: number) => {
  const now = await page.evaluate(() => Date.now());
  await page.clock.setSystemTime(now + seconds * 1000);
};

/**
 * Lets a tenth of a second pass on the frozen clock. The data library hands an
 * event of the window to a timer of zero, which fires with this.
 */
export const tick = (page: Page) => passSeconds(page, 0.1);

/**
 * Creates a class from the class list, within the page: opens the form, fills it,
 * saves, and goes back to the list with the button of the confirmation. The page
 * is not loaded again.
 */
export const createClassFromList = async (page: Page, name: string) => {
  await page.getByTestId("class-create-button").click();
  const form = await ClassFormPageModel.create(page);
  await form.inputs.className.fill(name);
  await form.inputs.teacherId.click();
  await page.locator(`[data-value="${adminUser.id}"]`).click();
  await form.submitButton.click();
  const back = page.getByTestId("go-back-to-class-list");
  await back.waitFor({ state: "visible" });
  await back.click();
  await page.waitForURL((url) => url.pathname.replace(/\/$/, "") === "/class");
};

/**
 * Lets time pass on the frozen clock in steps of five seconds. A timer which the
 * page sets a moment after its data arrived is thereby set at most one step late.
 */
export const passInSteps = async (page: Page, seconds: number) => {
  for (let passed = 0; passed < seconds; passed += 5) {
    await passSeconds(page, Math.min(5, seconds - passed));
  }
};
