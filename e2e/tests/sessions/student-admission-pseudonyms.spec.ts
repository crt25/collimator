import { expect, test } from "../../helpers";
import {
  openDatabase,
  randomPseudonym,
} from "../classes/class-students-helpers";
import {
  admitAs,
  classStudents,
  closeStudents,
  closeTeachers,
  freshSub,
  newStudent,
  startLesson,
} from "./student-admission-helpers";

test.describe("a teacher's browser finds or makes the pseudonym of a student", () => {
  test.afterEach(async () => {
    closeStudents();
    await closeTeachers();
  });

  test("answers a new pseudonym when the stored one cannot be read, which the class does not hold (known quirk)", async ({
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
    const sub = freshSub();
    const first = await admitAs(teacher, student, classId, { sub });
    const unreadable = randomPseudonym();
    const db = await openDatabase(workerConfig);
    try {
      await db.query(
        `UPDATE "AuthenticatedStudent" SET "pseudonym" = $1 WHERE "studentId" = $2`,
        [Buffer.from(unreadable, "base64"), first.answer.studentId],
      );
    } finally {
      await db.end();
    }

    const second = await admitAs(teacher, student, classId, { sub });

    // the student is found by the identifier and keeps the stored pseudonym
    expect(second.answer.studentId).toBe(first.answer.studentId);
    const [stored] = await classStudents(request, apiURL, classId);
    expect(stored.pseudonym).toBe(unreadable);
    // but the answer carries a pseudonym which was made for this request
    expect(second.answer.pseudonym).not.toBe(stored.pseudonym);
    expect(second.answer.pseudonym).not.toBe(first.answer.pseudonym);
  });

  test("stores a student once who asks twice at the same time for the first time, and answers one pseudonym which was not stored (known quirk)", async ({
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
    const sub = freshSub();

    const [one, two] = await Promise.all([
      admitAs(teacher, student, classId, { sub }),
      admitAs(teacher, other, classId, { sub }),
    ]);

    const stored = await classStudents(request, apiURL, classId);
    expect(stored).toHaveLength(1);
    expect(two.answer.studentId).toBe(one.answer.studentId);
    // each request made a pseudonym of its own, the backend kept the first
    const answered = [one.answer.pseudonym, two.answer.pseudonym];
    expect(answered).toContain(stored[0].pseudonym);
    expect(new Set(answered).size).toBe(2);
  });
});
