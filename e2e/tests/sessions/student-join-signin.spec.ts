import { expect, test } from "../../helpers";
import {
  closeJoiners,
  consoleErrors,
  createJoinLesson,
  failRequest,
  holdRequest,
  keyPairError,
  keyOf,
  newVisitor,
  paths,
  publicKeyPath,
  storedState,
  StudentJoinPageModel,
  authenticationKey,
  watchRequests,
} from "./student-join-helpers";

test.describe("/class/{id}/session/{id}/join: signing in", () => {
  test.afterEach(async () => {
    await closeJoiners();
  });

  test("asks for the teacher key first and signs the student in once", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await createJoinLesson(browser, baseURL!, request, apiURL);
    const page = await newVisitor(browser);
    const join = new StudentJoinPageModel(page);
    const requests = watchRequests(page);
    const login = page.waitForRequest(
      (candidate) =>
        candidate.method() === "POST" &&
        new URL(candidate.url()).pathname === paths(lesson).login,
    );

    await join.open(lesson.link);

    expect((await login).postDataJSON()).toEqual({
      classId: lesson.classId,
      sessionId: lesson.sessionId,
    });
    await expect(join.joinButton).toBeVisible();
    const relevant = [
      `GET ${paths(lesson).isAnonymous}`,
      `GET ${publicKeyPath(keyOf(lesson.link))}`,
      `POST ${paths(lesson).login}`,
    ];
    expect(requests.all().filter((entry) => relevant.includes(entry))).toEqual(
      relevant,
    );
  });

  test("stores the student as an anonymous student of the lesson", async ({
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
    const state = (await storedState(page))!;
    expect(state).toMatchObject({
      role: "STUDENT",
      isAnonymous: true,
      sessionId: lesson.sessionId,
    });
    expect(state.authenticationToken).toEqual(expect.any(String));
    expect(state.idToken).toBeUndefined();
    expect(state.name).toEqual(expect.any(String));
  });

  test("shows the lesson again without a new sign-in to a student who is signed in for the lesson", async ({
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
    const before = await storedState(page);
    const requests = watchRequests(page);

    await join.open(lesson.link);

    await expect(join.joinButton).toBeVisible();
    await expect(join.taskTitle(lesson.taskIds[0])).toBeVisible();
    expect(requests.count("POST", paths(lesson).login)).toBe(0);
    expect(requests.count("GET", publicKeyPath(keyOf(lesson.link)))).toBe(0);
    expect((await storedState(page))?.studentId).toBe(before?.studentId);
  });

  test("admits a student who is signed in for another lesson to this lesson", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const first = await createJoinLesson(browser, baseURL!, request, apiURL);
    const second = await createJoinLesson(browser, baseURL!, request, apiURL);
    const page = await newVisitor(browser);
    const join = new StudentJoinPageModel(page);
    await join.open(first.link);
    await expect(join.joinButton).toBeVisible();
    await expect
      .poll(async () => (await storedState(page))?.sessionId)
      .toBe(first.sessionId);
    const firstState = await storedState(page);
    const held = await holdRequest(page, "POST", paths(second).login);

    await join.open(second.link);

    await expect(join.waiting).toBeVisible();
    await expect(join.joinButton).toHaveCount(0);
    await expect.poll(held.seen).toBe(1);
    held.release();
    await expect(join.joinButton).toBeVisible();
    await expect(join.taskTitle(second.taskIds[0])).toBeVisible();
    await expect
      .poll(async () => (await storedState(page))?.sessionId)
      .toBe(second.sessionId);
    expect((await storedState(page))?.studentId).not.toBe(
      firstState?.studentId,
    );
  });

  test("shows nothing at all while the sign-in of a new visitor is running", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await createJoinLesson(browser, baseURL!, request, apiURL);
    const page = await newVisitor(browser);
    const join = new StudentJoinPageModel(page);
    const held = await holdRequest(page, "POST", paths(lesson).login);

    await join.open(lesson.link);

    await expect.poll(held.seen).toBe(1);
    await expect(join.waiting).toHaveCount(0);
    await expect(join.joinButton).toHaveCount(0);
    await expect(join.invalidLink).toHaveCount(0);
    expect(await join.visibleText()).toBe("");
    held.release();
    await expect(join.joinButton).toBeVisible();
  });

  test("shows only the header and a spinner while it is not known whether the lesson is anonymous", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await createJoinLesson(browser, baseURL!, request, apiURL);
    const page = await newVisitor(browser);
    const join = new StudentJoinPageModel(page);
    const requests = watchRequests(page);
    const held = await holdRequest(page, "GET", paths(lesson).isAnonymous);

    await join.open(lesson.link);

    await expect.poll(held.seen).toBe(1);
    await expect(page).toHaveTitle("ClassMosaic - Join Lesson");
    await expect(page.locator(".p-progress-spinner")).toBeVisible();
    await expect(join.waiting).toHaveCount(0);
    await expect(join.joinButton).toHaveCount(0);
    expect(requests.count("GET", publicKeyPath(keyOf(lesson.link)))).toBe(0);
    expect(requests.count("POST", paths(lesson).login)).toBe(0);
    held.release();
    await expect(join.joinButton).toBeVisible();
  });

  test("leaves the page blank, with an error in the console and no retry, when the sign-in fails (known quirk)", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await createJoinLesson(browser, baseURL!, request, apiURL);
    const page = await newVisitor(browser);
    const join = new StudentJoinPageModel(page);
    const errors = consoleErrors(page);
    const requests = watchRequests(page);
    await failRequest(page, "POST", paths(lesson).login, 500);

    await join.open(lesson.link);

    await expect
      .poll(() => errors.some((line) => line.startsWith(keyPairError)))
      .toBe(true);
    await expect(join.joinButton).toHaveCount(0);
    await expect(join.waiting).toHaveCount(0);
    expect(await join.visibleText()).toBe("");
    expect(requests.count("POST", paths(lesson).login)).toBe(1);
    expect(await storedState(page)).not.toMatchObject({ role: "STUDENT" });
  });

  test("signs the student out when the stored sign-in is no longer accepted", async ({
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
    await page.evaluate((key) => {
      const state = JSON.parse(window.localStorage.getItem(key)!);
      state.authenticationToken = "not-a-token";
      window.localStorage.setItem(key, JSON.stringify(state));
    }, authenticationKey);
    const signOut = page.waitForRequest(
      (candidate) =>
        new URL(candidate.url()).pathname.replace(/\/$/, "") === "/logout",
    );

    await page.reload();

    await signOut;
    await expect(page).not.toHaveURL(/\/join/);
    await expect(join.joinButton).toHaveCount(0);
    await expect
      .poll(() => storedState(page))
      .not.toHaveProperty("role", "STUDENT");
  });
});

test.describe("/class/{id}/session/{id}/join: a second lesson in the same page", () => {
  test.afterEach(async () => {
    await closeJoiners();
  });

  test("does not sign the student in again when another lesson is opened inside the page, until it is loaded afresh (known quirk)", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const first = await createJoinLesson(browser, baseURL!, request, apiURL);
    const second = await createJoinLesson(browser, baseURL!, request, apiURL);
    const page = await newVisitor(browser);
    const join = new StudentJoinPageModel(page);
    await join.open(first.link);
    await expect(join.joinButton).toBeVisible();
    await expect
      .poll(async () => (await storedState(page))?.sessionId)
      .toBe(first.sessionId);
    const requests = watchRequests(page);
    const secondUrl = new URL(second.link);

    await page.evaluate(
      (target) =>
        (
          window as unknown as {
            next: { router: { push: (url: string) => Promise<boolean> } };
          }
        ).next.router.push(target),
      `${secondUrl.pathname}${secondUrl.search}`,
    );

    await expect(join.waiting).toBeVisible();
    await expect
      .poll(() => requests.count("GET", paths(second).isAnonymous))
      .toBe(1);
    await expect(join.waiting).toBeVisible();
    expect(requests.count("POST", paths(second).login)).toBe(0);
    expect((await storedState(page))?.sessionId).toBe(first.sessionId);

    await page.reload();

    await expect(join.joinButton).toBeVisible();
    await expect
      .poll(async () => (await storedState(page))?.sessionId)
      .toBe(second.sessionId);
  });
});
