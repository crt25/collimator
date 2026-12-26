/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { Page } from "@playwright/test";
import { expect, test } from "../../helpers";
import { useAdminUser } from "../../authentication-helpers";
import { createStoredClass } from "./session-form-fields-helpers";
import {
  closeJoiners,
  consoleErrors,
  createJoinLesson,
  invalidLinkText,
  joinUrl,
  keyOf,
  keyPairError,
  newVisitor,
  paths,
  publicKeyPath,
  storedState,
  StudentJoinPageModel,
  watchRequests,
  withoutKey,
} from "./student-join-helpers";

const publicKeyPrefix = "/api/v0/authentication/public-key/";

const answered = (page: Page, path: string) =>
  page.waitForResponse(
    (response) =>
      response.request().method() === "GET" &&
      new URL(response.url()).pathname === path,
  );

const askedForKey = (requests: ReturnType<typeof watchRequests>): boolean =>
  requests.paths("GET").some((path) => path.startsWith(publicKeyPrefix));

test.describe("/class/{id}/session/{id}/join: the link", () => {
  test.afterEach(async () => {
    await closeJoiners();
  });

  test("shows nothing to a visitor who opens a link without a key and starts no sign-in (known quirk)", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await createJoinLesson(browser, baseURL!, request, apiURL);
    const page = await newVisitor(browser);
    const join = new StudentJoinPageModel(page);
    const requests = watchRequests(page);
    const known = answered(page, paths(lesson).isAnonymous);

    await join.open(withoutKey(lesson));

    await known;
    await expect(join.joinButton).toHaveCount(0);
    await expect(join.waiting).toHaveCount(0);
    await expect(join.invalidLink).toHaveCount(0);
    expect(await join.visibleText()).toBe("");
    expect(askedForKey(requests)).toBe(false);
    expect(requests.count("POST", paths(lesson).login)).toBe(0);
  });

  test("tells a student who is already signed in that a link without a key is invalid", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await createJoinLesson(browser, baseURL!, request, apiURL);
    const page = await newVisitor(browser);
    const join = new StudentJoinPageModel(page);
    await join.open(lesson.link);
    await expect(join.joinButton).toBeVisible();
    await expect
      .poll(async () => (await storedState(page))?.sessionId)
      .toBe(lesson.sessionId);

    await join.open(withoutKey(lesson));

    await expect(page.getByText(invalidLinkText)).toBeVisible();
    await expect(join.joinButton).toHaveCount(0);
  });

  test("leaves the page blank, without a message and without a sign-in, for a key the server does not know (known quirk)", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await createJoinLesson(browser, baseURL!, request, apiURL);
    const page = await newVisitor(browser);
    const join = new StudentJoinPageModel(page);
    const requests = watchRequests(page);
    const errors = consoleErrors(page);
    const unknown = "0".repeat(16);
    const refused = answered(page, publicKeyPath(unknown));

    await join.open(
      joinUrl(baseURL!, lesson.classId, lesson.sessionId, unknown),
    );

    expect((await refused).status()).toBe(404);
    await expect
      .poll(() => errors.some((line) => line.startsWith(keyPairError)))
      .toBe(true);
    await expect(join.joinButton).toHaveCount(0);
    await expect(join.waiting).toHaveCount(0);
    await expect(join.invalidLink).toHaveCount(0);
    expect(await join.visibleText()).toBe("");
    expect(requests.count("POST", paths(lesson).login)).toBe(0);
  });

  test("sends a visitor who is not signed in to the student login of a lesson which is not anonymous", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await createJoinLesson(browser, baseURL!, request, apiURL, {
      isAnonymous: false,
    });
    const page = await newVisitor(browser);
    const join = new StudentJoinPageModel(page);
    const requests = watchRequests(page);

    await join.open(lesson.link);

    await page.waitForURL(
      `${baseURL}/login/student?classId=${lesson.classId}&sessionId=${lesson.sessionId}&key=${keyOf(lesson.link)}`,
    );
    expect(askedForKey(requests)).toBe(false);
    expect(requests.count("POST", paths(lesson).login)).toBe(0);
  });

  test("sends a signed-in teacher or admin to the student login of a lesson which is not anonymous", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await createJoinLesson(browser, baseURL!, request, apiURL, {
      isAnonymous: false,
    });
    const page = await newVisitor(browser, (opened) =>
      useAdminUser(opened.context()),
    );
    const join = new StudentJoinPageModel(page);

    await join.open(lesson.link);

    await page.waitForURL(
      `${baseURL}/login/student?classId=${lesson.classId}&sessionId=${lesson.sessionId}&key=${keyOf(lesson.link)}`,
    );
  });

  test("signs an admin who opens the link of an anonymous lesson in as an anonymous student, replacing the sign-in (known quirk)", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await createJoinLesson(browser, baseURL!, request, apiURL);
    const page = await newVisitor(browser, (opened) =>
      useAdminUser(opened.context()),
    );
    const join = new StudentJoinPageModel(page);

    await join.open(lesson.link);

    await expect(join.joinButton).toBeVisible();
    await expect
      .poll(async () => (await storedState(page))?.sessionId)
      .toBe(lesson.sessionId);
    expect(await storedState(page)).toMatchObject({
      role: "STUDENT",
      isAnonymous: true,
    });
    expect((await storedState(page))?.userId).toBeUndefined();
  });

  test("keeps the spinner, without a message and without a sign-in, for a lesson which does not exist (known quirk)", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await createJoinLesson(browser, baseURL!, request, apiURL);
    const page = await newVisitor(browser);
    const join = new StudentJoinPageModel(page);
    const requests = watchRequests(page);
    const missing = 999999999;
    const refused = answered(
      page,
      paths({ ...lesson, sessionId: missing }).isAnonymous,
    );

    await join.open(
      joinUrl(baseURL!, lesson.classId, missing, keyOf(lesson.link)),
    );

    expect((await refused).status()).toBe(404);
    await expect(page.locator(".p-progress-spinner")).toBeVisible();
    await expect(join.joinButton).toHaveCount(0);
    await expect(join.waiting).toHaveCount(0);
    await expect(join.invalidLink).toHaveCount(0);
    expect(askedForKey(requests)).toBe(false);
  });

  test("treats a lesson of another class like a lesson which does not exist (known quirk)", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await createJoinLesson(browser, baseURL!, request, apiURL);
    const otherClass = await createStoredClass(
      request,
      apiURL,
      `other class ${Date.now()}`,
    );
    const page = await newVisitor(browser);
    const join = new StudentJoinPageModel(page);
    const requests = watchRequests(page);
    const refused = answered(
      page,
      paths({ ...lesson, classId: otherClass }).isAnonymous,
    );

    await join.open(
      joinUrl(baseURL!, otherClass, lesson.sessionId, keyOf(lesson.link)),
    );

    expect((await refused).status()).toBe(404);
    await expect(page.locator(".p-progress-spinner")).toBeVisible();
    await expect(join.joinButton).toHaveCount(0);
    await expect(join.waiting).toHaveCount(0);
    expect(askedForKey(requests)).toBe(false);
    expect(
      requests.count("POST", paths({ ...lesson, classId: otherClass }).login),
    ).toBe(0);
  });

  test("keeps the spinner and sends no request for ids which are not numbers (known quirk)", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    // the stack answers a direct request for such an address with "Cannot GET",
    // so the page is reached from inside the app
    const lesson = await createJoinLesson(browser, baseURL!, request, apiURL);
    const page = await newVisitor(browser);
    const join = new StudentJoinPageModel(page);
    await join.open(lesson.link);
    await expect(join.joinButton).toBeVisible();
    const requests = watchRequests(page);

    await page.evaluate(() =>
      (
        window as unknown as {
          next: { router: { push: (url: string) => Promise<boolean> } };
        }
      ).next.router.push("/class/abc/session/def/join?key=x"),
    );

    await expect(page.locator(".p-progress-spinner")).toBeVisible();
    await expect(join.joinButton).toHaveCount(0);
    await expect(join.waiting).toHaveCount(0);
    expect(
      requests
        .paths("GET")
        .filter((path) => path.startsWith("/api/") && /abc|def|NaN/.test(path)),
    ).toEqual([]);
  });
});
