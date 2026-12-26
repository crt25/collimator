import { Page } from "@playwright/test";
import { expect, jsonResponse, test } from "../../helpers";
import { fingerprintOf } from "./session-key-crypto-helpers";
import {
  closeJoiners,
  consoleErrors,
  createJoinLesson,
  JoinLesson,
  keyOf,
  keyPairError,
  makeTeacherDesk,
  newVisitor,
  paths,
  publicKeyPath,
  routePublicKey,
  settle,
  storedState,
  StudentJoinPageModel,
  watchRequests,
} from "./student-join-helpers";

/** Nothing the student can read: no button, no waiting text, no error text. */
const expectBlankPage = async (join: StudentJoinPageModel): Promise<void> => {
  await expect(join.joinButton).toHaveCount(0);
  await expect(join.waiting).toHaveCount(0);
  await expect(join.invalidLink).toHaveCount(0);
  await expect(join.loadError).toHaveCount(0);
  expect(await join.visibleText()).toBe("");
};

const expectNoSignIn = async (page: Page): Promise<void> => {
  expect((await storedState(page))?.authenticationToken).toBeUndefined();
};

test.describe("/class/{id}/session/{id}/join: failing key exchange of an anonymous student", () => {
  let lesson: JoinLesson;

  test.beforeEach(async ({ browser, baseURL, request, apiURL }) => {
    lesson = await createJoinLesson(browser, baseURL!, request, apiURL);
  });

  test.afterEach(async () => {
    await closeJoiners();
  });

  test("raises an error of the page when the stored key material cannot be imported, then joins again and replaces the stored keys (known quirk)", async ({
    browser,
  }) => {
    const page = await newVisitor(browser);
    const join = new StudentJoinPageModel(page);
    await join.open(lesson.link);
    await expect(join.joinButton).toBeVisible();
    await expect
      .poll(async () => (await storedState(page))?.authenticationToken)
      .toEqual(expect.any(String));
    await expect
      .poll(async () => (await storedState(page))?.keyPair)
      .toBeTruthy();
    await settle(page);
    await page.evaluate(() => {
      const state = JSON.parse(localStorage.authenticationState);
      state.keyPair.privateKey.x = "AAAA";
      localStorage.authenticationState = JSON.stringify(state);
    });
    const failed = page.waitForEvent("pageerror");
    const requests = watchRequests(page);

    await page.reload();

    expect((await failed).message).toContain(`"x" member`);
    await expect(join.joinButton).toBeVisible();
    await expect
      .poll(
        async () =>
          (
            (await storedState(page))!.keyPair as {
              privateKey: { x: string };
            }
          ).privateKey.x,
      )
      .not.toBe("AAAA");
    const kept = (await storedState(page))!;
    expect(
      (kept.keyPair as { privateKey: { x: string } }).privateKey.x,
    ).toHaveLength(88);
    expect(kept.authenticationToken).toEqual(expect.any(String));
    expect(requests.count("POST", paths(lesson).login)).toBe(1);
  });

  test("behaves alike when the public key request fails, and joins after a reload", async ({
    browser,
  }) => {
    const page = await newVisitor(browser);
    const join = new StudentJoinPageModel(page);
    const errors = consoleErrors(page);
    const key = keyOf(lesson.link);
    let refused = 0;
    await page.route(
      (url) => url.pathname === publicKeyPath(key),
      (route) => {
        if (refused++ === 0) {
          return route.fulfill({
            status: 500,
            contentType: "application/json",
            headers: { "Access-Control-Allow-Origin": "*" },
            body: JSON.stringify({ message: "refused by the test" }),
          });
        }

        return route.fallback();
      },
    );

    await join.open(lesson.link);

    await expect
      .poll(() => errors.some((line) => line.includes(keyPairError)), {
        timeout: 15_000,
      })
      .toBe(true);
    await settle(page);
    await expectBlankPage(join);
    await expectNoSignIn(page);

    await page.reload();

    await expect(join.joinButton).toBeVisible();
    await expect
      .poll(async () => (await storedState(page))?.sessionId)
      .toBe(lesson.sessionId);
    expect((await storedState(page))?.authenticationToken).toEqual(
      expect.any(String),
    );
  });

  test("behaves alike when the public key request drops", async ({
    browser,
  }) => {
    const page = await newVisitor(browser);
    const join = new StudentJoinPageModel(page);
    const errors = consoleErrors(page);
    const requests = watchRequests(page);
    await page.route(
      (url) => url.pathname === publicKeyPath(keyOf(lesson.link)),
      (route) => route.abort("connectionreset"),
    );

    await join.open(lesson.link);

    await expect
      .poll(() => errors.some((line) => line.includes(keyPairError)), {
        timeout: 15_000,
      })
      .toBe(true);
    await expectBlankPage(join);
    await expectNoSignIn(page);
    expect(requests.count("POST", paths(lesson).login)).toBe(0);
  });

  test("behaves alike when the answer holds a public key which is not JSON", async ({
    browser,
  }) => {
    const page = await newVisitor(browser);
    const join = new StudentJoinPageModel(page);
    const errors = consoleErrors(page);
    const requests = watchRequests(page);
    await page.route(
      (url) => url.pathname === publicKeyPath(keyOf(lesson.link)),
      (route) =>
        route.fulfill({
          ...jsonResponse,
          body: JSON.stringify({ publicKey: "not json", teacherId: 1 }),
        }),
    );

    await join.open(lesson.link);

    await expect
      .poll(() => errors.some((line) => line.includes(keyPairError)), {
        timeout: 15_000,
      })
      .toBe(true);
    await expectBlankPage(join);
    await expectNoSignIn(page);
    expect(requests.count("POST", paths(lesson).login)).toBe(0);
  });

  for (const [name, status] of [["a refusal", 403]] as const) {
    test(`stores nothing and logs an error when the sign-in answers with ${name}, and does not try again`, async ({
      browser,
    }) => {
      const page = await newVisitor(browser);
      const join = new StudentJoinPageModel(page);
      const errors = consoleErrors(page);
      const requests = watchRequests(page);
      await page.route(
        (url) => url.pathname === paths(lesson).login,
        (route) =>
          route.fulfill({
            status,
            contentType: "application/json",
            headers: { "Access-Control-Allow-Origin": "*" },
            body: JSON.stringify({ message: "refused by the test" }),
          }),
      );

      await join.open(lesson.link);

      await expect
        .poll(() => errors.some((line) => line.includes(keyPairError)), {
          timeout: 15_000,
        })
        .toBe(true);
      await settle(page);
      await expectBlankPage(join);
      await expectNoSignIn(page);
      expect(requests.count("POST", paths(lesson).login)).toBe(1);
    });
  }

  test("stores nothing and logs an error when the sign-in request drops", async ({
    browser,
  }) => {
    const page = await newVisitor(browser);
    const join = new StudentJoinPageModel(page);
    const errors = consoleErrors(page);
    await page.route(
      (url) => url.pathname === paths(lesson).login,
      (route) => route.abort("connectionreset"),
    );

    await join.open(lesson.link);

    await expect
      .poll(() => errors.some((line) => line.includes(keyPairError)), {
        timeout: 15_000,
      })
      .toBe(true);
    await expectBlankPage(join);
    await expectNoSignIn(page);
  });

  test("accepts a public key which does not match the fingerprint of the link (known quirk)", async ({
    browser,
  }) => {
    const page = await newVisitor(browser);
    const join = new StudentJoinPageModel(page);
    const substitute = await makeTeacherDesk();
    await routePublicKey(page, keyOf(lesson.link), substitute);

    await join.open(lesson.link);

    await expect(join.joinButton).toBeVisible();
    await expect
      .poll(async () => (await storedState(page))?.authenticationToken)
      .toEqual(expect.any(String));
    const served = (await storedState(page))!.teacherPublicKey as JsonWebKey;
    expect(served).toEqual(await substitute.pair.exportPublicKey());
    expect(await fingerprintOf(served)).not.toBe(keyOf(lesson.link));
  });
});
