/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { APIRequestContext, Browser } from "@playwright/test";
import { expect, test } from "../../helpers";
import {
  closeJoiners,
  consoleErrors,
  createJoinLesson,
  freeze,
  joinUrl,
  keyPairError,
  localStudentState,
  makeTeacherDesk,
  newVisitor,
  pass,
  playTeacher,
  replayLessonData,
  routePublicKey,
  settle,
  solvePath,
  storedState,
  storeOnce,
  StudentJoinPageModel,
} from "./student-join-helpers";

const studentName = "Test Student";

/**
 * A student who is signed in on this device (the test stores that sign-in; fast
 * mode has no identity provider) opens the link of a lesson which is not
 * anonymous. The teacher's key and machine are played by the test.
 */
const arrive = async (
  browser: Browser,
  baseURL: string,
  request: APIRequestContext,
  apiURL: string,
  options: { clock?: boolean; replay?: boolean; shownKey?: "other" } = {},
) => {
  const lesson = await createJoinLesson(browser, baseURL, request, apiURL, {
    isAnonymous: false,
  });
  const desk = await makeTeacherDesk();
  const other = await makeTeacherDesk();
  const stored = localStudentState(studentName);
  const page = await newVisitor(browser);
  await storeOnce(page, stored);
  await routePublicKey(
    page,
    desk.fingerprint,
    desk,
    options.shownKey === "other" ? other : desk,
  );
  const teacher = await playTeacher(page, desk);
  if (options.replay) {
    await replayLessonData(page, request, apiURL, lesson);
  }
  if (options.clock) {
    await page.clock.install();
  }

  return {
    lesson,
    desk,
    other,
    page,
    teacher,
    join: new StudentJoinPageModel(page),
    link: joinUrl(baseURL, lesson.classId, lesson.sessionId, desk.fingerprint),
    idToken: JSON.parse(stored).idToken as string,
  };
};

test.describe("/class/{id}/session/{id}/join: a signed-in student of a lesson which is not anonymous", () => {
  test.afterEach(async () => {
    await closeJoiners();
  });

  test("waits for the teacher and sends the teacher an encrypted request with the id token", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const { lesson, desk, teacher, join, link, idToken } = await arrive(
      browser,
      baseURL!,
      request,
      apiURL,
    );

    await join.open(link);

    await expect(join.waiting).toBeVisible();
    await expect.poll(() => teacher.requests.length).toBe(1);
    const [frame] = teacher.requests;
    expect(frame.teacherId).toBe(desk.teacherId);
    expect(JSON.parse(frame.studentPublicKey)).toMatchObject({ kty: "EC" });
    expect(await teacher.decryptLast()).toEqual({
      classId: lesson.classId,
      idToken,
    });
    await expect(join.joinButton).toHaveCount(0);
  });

  test("repeats the request every five seconds until the teacher answers", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const { teacher, join, page, link } = await arrive(
      browser,
      baseURL!,
      request,
      apiURL,
      { clock: true },
    );
    await join.open(link);
    await expect.poll(() => teacher.requests.length).toBe(1);
    await freeze(page);

    await pass(page, 5);
    await expect.poll(() => teacher.requests.length).toBe(2);
    await pass(page, 5);
    await expect.poll(() => teacher.requests.length).toBe(3);

    await expect(join.waiting).toBeVisible();
  });

  test("admits the student with the answer of the teacher and stores what the answer holds", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const { lesson, teacher, join, page, link } = await arrive(
      browser,
      baseURL!,
      request,
      apiURL,
      { replay: true },
    );
    await join.open(link);
    await expect.poll(() => teacher.requests.length).toBe(1);

    await teacher.answer({
      token: "token of the test",
      studentId: 7123,
      pseudonym: "pseudonym of the test",
    });

    await expect(join.joinButton).toBeVisible();
    await expect(join.waiting).toHaveCount(0);
    await expect(join.taskTitle(lesson.taskIds[0])).toBeVisible();
    await expect
      .poll(async () => (await storedState(page))?.authenticationToken)
      .toBe("token of the test");
    expect(await storedState(page)).toMatchObject({
      role: "STUDENT",
      isAnonymous: false,
      studentId: 7123,
      sessionId: lesson.sessionId,
      pseudonym: "pseudonym of the test",
      name: studentName,
    });
  });

  test("sends no further request after the teacher has answered", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const { teacher, join, page, link } = await arrive(
      browser,
      baseURL!,
      request,
      apiURL,
      { clock: true, replay: true },
    );
    await join.open(link);
    await expect.poll(() => teacher.requests.length).toBe(1);
    await freeze(page);
    await teacher.answer();
    await expect(join.joinButton).toBeVisible();

    await pass(page, 10);
    await settle(page);

    expect(teacher.requests).toHaveLength(1);
  });

  test("opens the first task of the lesson for an admitted student", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const { lesson, teacher, join, page, link } = await arrive(
      browser,
      baseURL!,
      request,
      apiURL,
      { replay: true },
    );
    await join.open(link);
    await expect.poll(() => teacher.requests.length).toBe(1);
    await teacher.answer();
    await expect(join.joinButton).toBeVisible();

    await join.joinButton.click();

    await page.waitForURL(
      (url) => url.pathname === solvePath(lesson, lesson.taskIds[0]),
    );
  });

  test("offers the sign-in while the student waits and the user menu once the student is admitted", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const { teacher, join, link } = await arrive(
      browser,
      baseURL!,
      request,
      apiURL,
      { replay: true },
    );
    await join.open(link);

    await expect(join.waiting).toBeVisible();
    await expect(join.signInButton).toBeVisible();
    await expect(join.userMenu).toHaveCount(0);

    await expect.poll(() => teacher.requests.length).toBe(1);
    await teacher.answer();

    await expect(join.userMenu).toBeVisible();
    await expect(join.signInButton).toHaveCount(0);
  });

  test("keeps a student waiting for good when the answer cannot be decrypted (known quirk)", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const { other, teacher, join, page, link } = await arrive(
      browser,
      baseURL!,
      request,
      apiURL,
      { clock: true, replay: true },
    );
    await join.open(link);
    await expect.poll(() => teacher.requests.length).toBe(1);
    await freeze(page);

    await teacher.answer({ encryptWith: other, token: "forged token" });
    await settle(page);
    await pass(page, 10);
    await settle(page);

    await expect(join.waiting).toBeVisible();
    expect(teacher.requests).toHaveLength(1);

    await teacher.answer({ token: "right token" });
    await settle(page);

    await expect(join.waiting).toBeVisible();
    await expect(join.joinButton).toHaveCount(0);
    expect((await storedState(page))?.authenticationToken).toBeUndefined();
  });

  test("keeps waiting, sends no request and logs an error when the key of the teacher does not match the link", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const { teacher, join, page, link } = await arrive(
      browser,
      baseURL!,
      request,
      apiURL,
      { shownKey: "other" },
    );
    const errors = consoleErrors(page);

    await join.open(link);

    await expect
      .poll(() => errors.some((line) => line.startsWith(keyPairError)))
      .toBe(true);
    await expect(join.waiting).toBeVisible();
    await settle(page);
    expect(teacher.requests).toHaveLength(0);
    await expect(join.joinButton).toHaveCount(0);
  });

  test("keeps sending requests to the teacher after the student has left the page (known quirk)", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const { teacher, join, page, link } = await arrive(
      browser,
      baseURL!,
      request,
      apiURL,
      { clock: true },
    );
    await join.open(link);
    await expect.poll(() => teacher.requests.length).toBe(1);
    await freeze(page);

    await page.evaluate(() =>
      (
        window as unknown as {
          next: { router: { push: (url: string) => Promise<boolean> } };
        }
      ).next.router.push("/impressum"),
    );
    await expect(page).toHaveURL(/\/impressum$/);
    await expect(join.waiting).toHaveCount(0);
    const before = teacher.requests.length;

    await pass(page, 10);

    await expect
      .poll(() => teacher.requests.length)
      .toBeGreaterThanOrEqual(before + 1);
  });
});
