import { expect, test } from "../../helpers";
import {
  closeStudents,
  getLesson,
  joinAsStudent,
  paths,
} from "../task/solve-submit-helpers";
import {
  authenticationKey,
  changeStoredState,
  defaultState,
  expectSignedOut,
  loginAddress,
  seedAdminOnce,
  seedOnce,
  signInButton,
  storedAdminState,
  storedValue,
  userMenu,
} from "./auth-state-helpers";

test.describe("the stored sign-in of an admin", () => {
  test.beforeEach(async ({ context }) => {
    await seedAdminOnce(context);
  });

  test("keeps the admin on the page across a reload", async ({
    page,
    baseURL,
  }) => {
    await page.goto(`${baseURL}/class`);
    await expect(userMenu(page)).toBeVisible();

    await page.reload();

    await expect(userMenu(page)).toBeVisible();
    await expect(signInButton(page)).toHaveCount(0);
    expect(page.url()).toBe(`${baseURL}/class`);
  });

  test("is stored again after the load with the same login and the same key pair", async ({
    page,
    baseURL,
  }) => {
    const before = JSON.parse(storedAdminState());
    await page.goto(`${baseURL}/class`);
    await expect(userMenu(page)).toBeVisible();

    await expect
      .poll(async () => {
        const after = (await storedValue(page, authenticationKey)) as Record<
          string,
          unknown
        >;

        return {
          version: after.version,
          idToken: after.idToken,
          authenticationToken: after.authenticationToken,
          userId: after.userId,
          role: after.role,
          keyPair: after.keyPair,
          saltPublicKey: after.saltPublicKey,
        };
      })
      .toEqual({
        version: "2",
        idToken: before.idToken,
        authenticationToken: before.authenticationToken,
        userId: before.userId,
        role: before.role,
        keyPair: before.keyPair,
        saltPublicKey: before.saltPublicKey,
      });
  });

  test("drops a stored login of another version when it holds a key pair: signed out, and the empty state is stored", async ({
    page,
    baseURL,
  }) => {
    await page.goto(`${baseURL}/class`);
    await expect(userMenu(page)).toBeVisible();
    await changeStoredState(page, { version: "1" });

    await page.reload();

    await expectSignedOut(page);
    expect(page.url()).toBe(loginAddress(baseURL!, "/class"));
    await expect
      .poll(() => storedValue(page, authenticationKey))
      .toEqual(defaultState);
  });
});

test.describe("a visitor", () => {
  test("starts signed out, is sent to the login page and gets the empty state stored", async ({
    page,
    baseURL,
  }) => {
    await page.goto(`${baseURL}/class`);

    await expectSignedOut(page);
    expect(page.url()).toBe(loginAddress(baseURL!, "/class"));
    await expect
      .poll(() => storedValue(page, authenticationKey))
      .toEqual(defaultState);
  });
});

test.describe("a stored state which no sign-in can come from", () => {
  // The version check of the load only applies to a state with a key pair, so
  // a state of version 1 without one is kept and its token lets the holder into
  // the page, until the server refuses the token (the requests are held here).
  test("of another version without a key pair is kept as it is and lets its holder into a page (known quirk?)", async ({
    page,
    baseURL,
  }) => {
    await page.route("**/api/v0/**", (route) => route.abort());
    const stored = {
      version: "1",
      idToken: "an id token",
      authenticationToken: "a token",
      role: "ADMIN",
    };
    await seedOnce(page, { [authenticationKey]: JSON.stringify(stored) });

    await page.goto(`${baseURL}/class`);

    await expect(userMenu(page)).toBeVisible();
    expect(page.url()).toBe(`${baseURL}/class`);
    await expect
      .poll(() => storedValue(page, authenticationKey))
      .toEqual(stored);
  });

  test("of a student without a session token does not let the student into a page of teachers, and stays stored", async ({
    page,
    baseURL,
  }) => {
    const stored = {
      version: "2",
      isAnonymous: false,
      idToken: "an id token",
      role: "STUDENT",
      name: "A Student",
    };
    await seedOnce(page, { [authenticationKey]: JSON.stringify(stored) });

    await page.goto(`${baseURL}/class`);

    await expectSignedOut(page);
    expect(page.url()).toBe(loginAddress(baseURL!, "/class"));
    await expect
      .poll(() => storedValue(page, authenticationKey))
      .toEqual(stored);
  });
});

test.describe("the stored sign-in of an anonymous student", () => {
  test.afterEach(async () => {
    await closeStudents();
  });

  test("keeps the student on the solve page across a reload, with the stored keys", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinAsStudent(browser, lesson, { stub: true });
    const solve = paths(lesson).solve;
    expect(new URL(page.url()).pathname).toBe(solve);
    const before = (await storedValue(page, authenticationKey)) as Record<
      string,
      unknown
    >;

    await page.reload();

    await page.waitForFunction(() =>
      (window as unknown as { appMessages: string[] }).appMessages.includes(
        "loadTask",
      ),
    );
    expect(new URL(page.url()).pathname).toBe(solve);
    const stored = (await storedValue(page, authenticationKey)) as Record<
      string,
      unknown
    >;
    expect(stored).toMatchObject({
      version: "2",
      isAnonymous: true,
      role: "STUDENT",
      sessionId: lesson.sessionId,
      studentId: expect.anything(),
      teacherPublicKey: expect.anything(),
      keyPair: expect.anything(),
    });
    expect(stored.studentId).toEqual(before.studentId);
    expect(stored.teacherPublicKey).toEqual(before.teacherPublicKey);
    expect(stored.keyPair).toEqual(before.keyPair);
    expect(stored.ephemeralKey).toBeUndefined();
    expect(stored.idToken).toBeUndefined();
  });

  test("is sent to the login page by a page of teachers, and the stored state is kept", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinAsStudent(browser, lesson, { stub: true });
    const before = await storedValue(page, authenticationKey);

    await page.goto(`${baseURL}/class`);

    await expectSignedOut(page);
    expect(page.url()).toBe(loginAddress(baseURL!, "/class"));
    await expect
      .poll(() => storedValue(page, authenticationKey))
      .toEqual(before);
  });
});
