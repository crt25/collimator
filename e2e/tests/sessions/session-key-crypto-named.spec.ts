/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { APIRequestContext, Browser } from "@playwright/test";
import { expect, test } from "../../helpers";
import {
  closeJoiners,
  createJoinLesson,
  joinUrl,
  localStudentState,
  makeTeacherDesk,
  newVisitor,
  playTeacher,
  replayLessonData,
  routePublicKey,
  settle,
  storedState,
  storeOnce,
  StudentJoinPageModel,
} from "./student-join-helpers";
import { decodeBase64 } from "@/utilities/crypto/base64";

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
) => {
  const lesson = await createJoinLesson(browser, baseURL, request, apiURL, {
    isAnonymous: false,
  });
  const desk = await makeTeacherDesk();
  const other = await makeTeacherDesk();
  const page = await newVisitor(browser);
  await storeOnce(page, localStudentState("Key Student"));
  await routePublicKey(page, desk.fingerprint, desk);
  const teacher = await playTeacher(page, desk);
  await replayLessonData(page, request, apiURL, lesson);
  await page.clock.install();

  return {
    lesson,
    desk,
    other,
    page,
    teacher,
    join: new StudentJoinPageModel(page),
    link: joinUrl(baseURL, lesson.classId, lesson.sessionId, desk.fingerprint),
  };
};

test.describe("/class/{id}/session/{id}/join: the key shared with the teacher by a signed-in student", () => {
  test.afterEach(async () => {
    await closeJoiners();
  });

  test("sends a request which only the shared key opens and is admitted by the answer of the teacher", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const { lesson, other, teacher, join, page, link } = await arrive(
      browser,
      baseURL!,
      request,
      apiURL,
    );
    await join.open(link);
    await expect.poll(() => teacher.requests.length).toBe(1);
    const [frame] = teacher.requests;
    const studentKey = JSON.parse(frame.studentPublicKey) as JsonWebKey;
    expect(studentKey).toMatchObject({ kty: "EC", crv: "P-521" });
    expect(studentKey.d).toBeUndefined();
    expect(await teacher.decryptLast()).toMatchObject({
      classId: lesson.classId,
    });
    const impostorKey = await other.pair.deriveSharedEphemeralKey(studentKey);
    await expect(
      impostorKey.decryptString(
        decodeBase64(frame.encryptedAuthenticationRequest),
      ),
    ).rejects.toThrow();

    await teacher.answer({ token: "token of the key test", studentId: 7210 });

    await expect(join.joinButton).toBeVisible();
    await expect
      .poll(async () => (await storedState(page))?.authenticationToken)
      .toBe("token of the key test");
    expect(await storedState(page)).toMatchObject({
      role: "STUDENT",
      isAnonymous: false,
      studentId: 7210,
      pseudonym: "teacher-made-pseudonym",
      sessionId: lesson.sessionId,
    });
  });

  test("restores the admitted student after a reload, with a key shared with the teacher again", async ({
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
    );
    await join.open(link);
    await expect.poll(() => teacher.requests.length).toBe(1);
    await teacher.answer({ token: "token kept over a reload" });
    await expect(join.joinButton).toBeVisible();
    await expect
      .poll(async () => (await storedState(page))?.authenticationToken)
      .toBe("token kept over a reload");
    const before = await storedState(page);

    await page.reload();

    await expect(join.joinButton).toBeVisible();
    await expect(join.taskTitle(lesson.taskIds[0])).toBeVisible();
    await settle(page);
    expect(teacher.requests).toHaveLength(1);
    expect(await storedState(page)).toEqual(before);
  });
});
