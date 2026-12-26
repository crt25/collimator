import { expect, test } from "../../helpers";
import {
  adminKey,
  anonymizeSwitch,
  nameOf,
  openDatabase,
  toggleAnonymization,
} from "../classes/class-students-helpers";
import { createStoredLesson } from "./session-form-fields-helpers";
import {
  admit,
  admitAs,
  classStudents,
  closeStudents,
  closeTeachers,
  createStoredClass,
  decryptToken,
  freshSub,
  newPair,
  newStudent,
  openStudentsPage,
  send,
  startLesson,
  validContent,
} from "./student-admission-helpers";
import { nicknameFor } from "./progress-overview-helpers";
import { getSessionsControllerFindOneV0Url } from "@/api/collimator/generated/endpoints/sessions/sessions";

test.describe("a teacher's browser admits a student who asks to join", () => {
  test.afterEach(async () => {
    closeStudents();
    await closeTeachers();
  });

  test("answers a valid request with a token, a student id and a pseudonym", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const { classId, teacher, student } = await startLesson(
      browser,
      baseURL!,
      request,
      apiURL,
    );

    const { answer, token } = await admitAs(teacher, student, classId);

    expect(student.answers).toHaveLength(1);
    expect(typeof answer.studentId).toBe("number");
    expect(answer.pseudonym).toMatch(/^[A-Za-z0-9+/]+=*$/);
    expect(token).toMatch(/\S+/);
    expect(token).not.toBe(answer.authenticationToken);
    expect(teacher.errors).toEqual([]);
  });

  test("answers with a token which signs the student in at the backend", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const { classId, teacher, student } = await startLesson(
      browser,
      baseURL!,
      request,
      apiURL,
    );
    const { sessionId } = await createStoredLesson(request, apiURL, {
      classId,
      title: `admission lesson ${Date.now()}`,
      isAnonymous: false,
    });
    const lessonUrl = `${apiURL}${getSessionsControllerFindOneV0Url(classId, sessionId)}`;

    const { token } = await admitAs(teacher, student, classId);

    const signedIn = await request.get(lessonUrl, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(signedIn.status()).toBe(200);
    const changed = `${token.slice(0, -1)}${token.endsWith("0") ? "1" : "0"}`;
    const refused = await request.get(lessonUrl, {
      headers: { Authorization: `Bearer ${changed}` },
    });
    expect(refused.status()).toBe(401);
  });

  test("stores the student in the class with the pseudonym of the answer and the key pair of the teacher", async ({
    browser,
    baseURL,
    request,
    apiURL,
    workerConfig,
  }) => {
    const { classId, teacher, student } = await startLesson(
      browser,
      baseURL!,
      request,
      apiURL,
    );
    const db = await openDatabase(workerConfig);

    try {
      const teacherKeyPairId = (await adminKey(db)).id;

      const { answer } = await admitAs(teacher, student, classId);

      expect(await classStudents(request, apiURL, classId)).toEqual([
        {
          studentId: answer.studentId,
          pseudonym: answer.pseudonym,
          keyPairId: teacherKeyPairId,
        },
      ]);
    } finally {
      await db.end();
    }
  });

  test("keeps the name of the student in the pseudonym, which the teacher sees when the names are shown", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const { classId, teacher, student } = await startLesson(
      browser,
      baseURL!,
      request,
      apiURL,
    );
    const { answer } = await admitAs(teacher, student, classId, {
      name: "Ada Lovelace",
    });

    await openStudentsPage(teacher, baseURL!, classId);

    await expect(nameOf(teacher.page, answer.studentId)).toHaveText(
      nicknameFor(answer.studentId),
    );
    await toggleAnonymization(teacher.page);
    await expect(anonymizeSwitch(teacher.page)).not.toBeChecked();
    await expect(nameOf(teacher.page, answer.studentId)).toHaveText(
      "Ada Lovelace",
    );
  });

  test("answers the same student again with the same student id and pseudonym and a new token", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const { classId, teacher, student } = await startLesson(
      browser,
      baseURL!,
      request,
      apiURL,
    );
    const sub = freshSub();
    const first = await admitAs(teacher, student, classId, { sub });
    const device = await newPair(student);

    const second = await admitAs(teacher, student, classId, { sub }, device);

    expect(second.answer.studentId).toBe(first.answer.studentId);
    expect(second.answer.pseudonym).toBe(first.answer.pseudonym);
    expect(second.token).not.toBe(first.token);
    expect(await classStudents(request, apiURL, classId)).toHaveLength(1);
  });

  test("keeps the pseudonym and the name of the first admission when the same student comes back with another name (known quirk: a changed name never reaches the class)", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const { classId, teacher, student } = await startLesson(
      browser,
      baseURL!,
      request,
      apiURL,
    );
    const sub = freshSub();
    const first = await admitAs(teacher, student, classId, {
      sub,
      name: "Ada Lovelace",
    });

    const second = await admitAs(teacher, student, classId, {
      sub,
      name: "Ada King",
    });

    expect(second.answer.pseudonym).toBe(first.answer.pseudonym);
    await openStudentsPage(teacher, baseURL!, classId);
    await toggleAnonymization(teacher.page);
    await expect(nameOf(teacher.page, first.answer.studentId)).toHaveText(
      "Ada Lovelace",
    );
  });

  test("gives a different student of the same class a student id and a pseudonym of their own", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const { classId, teacher, student } = await startLesson(
      browser,
      baseURL!,
      request,
      apiURL,
    );

    const ada = await admitAs(teacher, student, classId, {
      name: "Ada Lovelace",
    });
    const grace = await admitAs(teacher, student, classId, {
      name: "Grace Hopper",
    });

    expect(grace.answer.studentId).not.toBe(ada.answer.studentId);
    expect(grace.answer.pseudonym).not.toBe(ada.answer.pseudonym);
    const stored = await classStudents(request, apiURL, classId);
    expect(stored.map((s) => s.studentId).sort()).toEqual(
      [ada.answer.studentId, grace.answer.studentId].sort(),
    );
    await openStudentsPage(teacher, baseURL!, classId);
    await toggleAnonymization(teacher.page);
    await expect(nameOf(teacher.page, ada.answer.studentId)).toHaveText(
      "Ada Lovelace",
    );
    await expect(nameOf(teacher.page, grace.answer.studentId)).toHaveText(
      "Grace Hopper",
    );
  });

  test("makes the same person a new student in another class of the same teacher", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const { classId, teacher, student } = await startLesson(
      browser,
      baseURL!,
      request,
      apiURL,
    );
    const otherClassId = await createStoredClass(
      request,
      apiURL,
      `admission second class ${Date.now()}`,
    );
    const sub = freshSub();

    const inFirst = await admitAs(teacher, student, classId, { sub });
    const inSecond = await admitAs(teacher, student, otherClassId, { sub });

    expect(inSecond.answer.studentId).not.toBe(inFirst.answer.studentId);
    expect(inSecond.answer.pseudonym).not.toBe(inFirst.answer.pseudonym);
    expect(
      (await classStudents(request, apiURL, classId)).map((s) => s.studentId),
    ).toEqual([inFirst.answer.studentId]);
    expect(
      (await classStudents(request, apiURL, otherClassId)).map(
        (s) => s.studentId,
      ),
    ).toEqual([inSecond.answer.studentId]);
  });

  test("answers two students who ask at the same time, each on their own socket", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const { classId, teacher, student } = await startLesson(
      browser,
      baseURL!,
      request,
      apiURL,
    );
    const other = await newStudent(baseURL!, request, apiURL);

    const [ada, grace] = await Promise.all([
      admitAs(teacher, student, classId, { name: "Ada Lovelace" }),
      admitAs(teacher, other, classId, { name: "Grace Hopper" }),
    ]);

    expect(student.answers).toHaveLength(1);
    expect(other.answers).toHaveLength(1);
    expect(ada.answer.studentId).not.toBe(grace.answer.studentId);
    await openStudentsPage(teacher, baseURL!, classId);
    await toggleAnonymization(teacher.page);
    await expect(nameOf(teacher.page, ada.answer.studentId)).toHaveText(
      "Ada Lovelace",
    );
    await expect(nameOf(teacher.page, grace.answer.studentId)).toHaveText(
      "Grace Hopper",
    );
  });

  test("answers a request which the student repeats on the same socket again", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const { classId, teacher, student } = await startLesson(
      browser,
      baseURL!,
      request,
      apiURL,
    );
    const content = await validContent(teacher, classId);
    const first = await admit(teacher, student, content);

    await send(student, content);

    await expect
      .poll(() => student.answers.length, { message: "two answers" })
      .toBe(2);
    const [, again] = student.answers;
    expect(again.studentId).toBe(first.answer.studentId);
    expect(again.pseudonym).toBe(first.answer.pseudonym);
    expect(await decryptToken(first.key, again)).not.toBe(first.token);
    expect(await classStudents(request, apiURL, classId)).toHaveLength(1);
  });
});
