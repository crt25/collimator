/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { Page } from "@playwright/test";
import { expect, test } from "../../helpers";
import { fingerprintOf } from "./session-key-crypto-helpers";
import {
  closeJoiners,
  createJoinLesson,
  JoinLesson,
  keyOf,
  newVisitor,
  paths,
  publicKeyPath,
  storedState,
  StudentJoinPageModel,
  watchRequests,
} from "./student-join-helpers";

type Jwk = { kty?: string; crv?: string; x?: string; y?: string; d?: string };

const stored = async (page: Page): Promise<Record<string, unknown>> => {
  await expect
    .poll(async () => (await storedState(page))?.authenticationToken)
    .toEqual(expect.any(String));

  return (await storedState(page))!;
};

const pairOf = (state: Record<string, unknown>) =>
  state.keyPair as { privateKey: Jwk; publicKey: Jwk };

test.describe("/class/{id}/session/{id}/join: the keys of an anonymous student", () => {
  let lesson: JoinLesson;

  test.beforeEach(async ({ browser, baseURL, request, apiURL }) => {
    lesson = await createJoinLesson(browser, baseURL!, request, apiURL);
  });

  test.afterEach(async () => {
    await closeJoiners();
  });

  test("stores an authenticated context with the keys after the join", async ({
    browser,
  }) => {
    const page = await newVisitor(browser);
    const join = new StudentJoinPageModel(page);

    await join.open(lesson.link);
    await expect(join.joinButton).toBeVisible();

    const state = await stored(page);
    expect(state).toMatchObject({
      version: "2",
      role: "STUDENT",
      isAnonymous: true,
      sessionId: lesson.sessionId,
    });
    expect(state.studentId).toEqual(expect.any(Number));
    expect(state.authenticationToken).not.toBe("");
    expect(state.teacherPublicKey).toMatchObject({ kty: "EC" });
    expect(state.keyPair).toBeDefined();
    expect(state.saltPublicKey).toBeDefined();
    expect(state.idToken).toBeUndefined();
    expect(state.ephemeralKey).toBeUndefined();
    expect(state.pseudonym).toBeUndefined();
  });

  test("stores a P-521 key pair with a private part and a separate P-521 salt key", async ({
    browser,
  }) => {
    const page = await newVisitor(browser);
    await new StudentJoinPageModel(page).open(lesson.link);

    const state = await stored(page);

    const { privateKey, publicKey } = pairOf(state);
    const salt = state.saltPublicKey as Jwk;
    expect(privateKey).toMatchObject({ kty: "EC", crv: "P-521" });
    expect(privateKey.d).toEqual(expect.any(String));
    expect(publicKey).toMatchObject({ kty: "EC", crv: "P-521" });
    expect(publicKey.d).toBeUndefined();
    expect(publicKey.x).toBe(privateKey.x);
    expect(publicKey.y).toBe(privateKey.y);
    expect(salt).toMatchObject({ kty: "EC", crv: "P-521" });
    expect(salt.d).toBeUndefined();
    expect(salt.x).not.toBe(publicKey.x);
  });

  test("stores the public key the server answered, which matches the fingerprint of the link", async ({
    browser,
  }) => {
    const page = await newVisitor(browser);
    const answer = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === publicKeyPath(keyOf(lesson.link)),
    );

    await new StudentJoinPageModel(page).open(lesson.link);

    const served = JSON.parse((await (await answer).json()).publicKey);
    const state = await stored(page);
    expect(state.teacherPublicKey).toEqual(served);
    expect(await fingerprintOf(served)).toBe(keyOf(lesson.link));
  });

  test("gives two students of one lesson different keys and ids", async ({
    browser,
  }) => {
    const first = await newVisitor(browser);
    const second = await newVisitor(browser);

    await new StudentJoinPageModel(first).open(lesson.link);
    await new StudentJoinPageModel(second).open(lesson.link);

    const one = await stored(first);
    const two = await stored(second);
    expect(pairOf(one).publicKey.x).not.toBe(pairOf(two).publicKey.x);
    expect((one.saltPublicKey as Jwk).x).not.toBe((two.saltPublicKey as Jwk).x);
    expect(one.studentId).not.toBe(two.studentId);
    expect(one.authenticationToken).not.toBe(two.authenticationToken);
  });

  test("keeps the stored keys over a reload and signs in no more", async ({
    browser,
  }) => {
    const page = await newVisitor(browser);
    const join = new StudentJoinPageModel(page);
    await join.open(lesson.link);
    await expect(join.joinButton).toBeVisible();
    const before = await stored(page);
    const requests = watchRequests(page);

    await page.reload();

    await expect(join.joinButton).toBeVisible();
    await expect(join.taskTitle(lesson.taskIds[0])).toBeVisible();
    expect(await storedState(page)).toEqual(before);
    expect(requests.count("POST", paths(lesson).login)).toBe(0);
  });

  test("replaces the stored keys and the lesson when the student opens the link of another lesson", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const other = await createJoinLesson(browser, baseURL!, request, apiURL);
    const page = await newVisitor(browser);
    const join = new StudentJoinPageModel(page);
    await join.open(lesson.link);
    await expect(join.joinButton).toBeVisible();
    const before = await stored(page);
    const login = page.waitForRequest(
      (candidate) =>
        candidate.method() === "POST" &&
        new URL(candidate.url()).pathname === paths(other).login,
    );

    await join.open(other.link);

    expect((await login).postDataJSON()).toEqual({
      classId: other.classId,
      sessionId: other.sessionId,
    });
    await expect
      .poll(async () => (await storedState(page))?.sessionId)
      .toBe(other.sessionId);
    const after = (await storedState(page))!;
    expect(pairOf(after).publicKey.x).not.toBe(pairOf(before).publicKey.x);
    expect(after.studentId).not.toBe(before.studentId);
  });

  test("joins again with new keys when the stored context has another version", async ({
    browser,
  }) => {
    const page = await newVisitor(browser);
    const join = new StudentJoinPageModel(page);
    await join.open(lesson.link);
    await expect(join.joinButton).toBeVisible();
    const before = await stored(page);
    await page.evaluate(() => {
      const state = JSON.parse(localStorage.authenticationState);
      state.version = "1";
      localStorage.authenticationState = JSON.stringify(state);
    });
    const login = page.waitForRequest(
      (candidate) =>
        candidate.method() === "POST" &&
        new URL(candidate.url()).pathname === paths(lesson).login,
    );

    await join.open(lesson.link);

    await login;
    await expect(join.joinButton).toBeVisible();
    const after = await stored(page);
    expect(after.version).toBe("2");
    expect(pairOf(after).publicKey.x).not.toBe(pairOf(before).publicKey.x);
  });
});
