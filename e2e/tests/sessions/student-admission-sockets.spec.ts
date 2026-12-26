import { expect, test } from "../../helpers";
import { authenticationKey } from "../app-shell/app-shell-helpers";
import { openDatabase } from "../classes/class-students-helpers";
import { createStoredClass as createClassOf } from "../classes/class-update-helpers";
import {
  admit,
  admitAs,
  classStudents,
  closeStudents,
  closeTeachers,
  createTeacherUser,
  decryptToken,
  newStudent,
  openTeacher,
  send,
  sendUntilRefused,
  startLesson,
  validContent,
  waitUntilOnline,
} from "./student-admission-helpers";

test.describe("a teacher's browser answers over its socket", () => {
  test.afterEach(async () => {
    closeStudents();
    await closeTeachers();
  });

  test("answers from every browser of the teacher and keeps one student", async ({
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
    const second = await openTeacher(browser, baseURL!, {
      provider: teacher.provider,
    });
    await waitUntilOnline(second, student);

    await send(student, content);

    await expect
      .poll(() => student.answers.length, { message: "both browsers answer" })
      .toBe(3);
    const [, fromOne, fromTwo] = student.answers;
    expect(fromOne.studentId).toBe(first.answer.studentId);
    expect(fromTwo.studentId).toBe(first.answer.studentId);
    expect(await decryptToken(first.key, fromOne)).toMatch(/\S+/);
    expect(await decryptToken(first.key, fromTwo)).toMatch(/\S+/);
    expect(await classStudents(request, apiURL, classId)).toHaveLength(1);
  });

  test("answers from any page and keeps answering after a move inside the app", async ({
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
      { path: "/task" },
    );
    await admitAs(teacher, student, classId);
    const sockets = teacher.sockets.length;
    await teacher.page.evaluate(() => {
      (window as unknown as { stays: boolean }).stays = true;
    });

    await teacher.page.getByRole("link", { name: "Home" }).click();
    await expect(teacher.page).toHaveURL(`${baseURL}/`);
    await admitAs(teacher, student, classId);

    expect(student.answers).toHaveLength(2);
    // the page was not loaded again, and no new socket was opened
    expect(
      await teacher.page.evaluate(
        () => (window as unknown as { stays?: boolean }).stays,
      ),
    ).toBe(true);
    expect(teacher.sockets).toHaveLength(sockets);
  });

  test("connects again after the page is loaded again and answers", async ({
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
    await admitAs(teacher, student, classId);
    const sockets = teacher.sockets.length;

    await teacher.reload();
    await admitAs(teacher, student, classId);

    expect(student.answers).toHaveLength(2);
    expect(teacher.sockets).toHaveLength(sockets + 1);
  });

  test("is refused by the backend when no teacher browser is online, and answers once one is", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const student = await newStudent(baseURL!, request, apiURL);

    const exception = await sendUntilRefused(student, {
      classId: 1,
      idToken: "not used",
    });

    expect(exception).toMatchObject({
      status: "error",
      message: "Internal server error",
    });
    expect(student.answers).toEqual([]);
    const { classId, teacher } = await startLesson(
      browser,
      baseURL!,
      request,
      apiURL,
    );
    await admitAs(teacher, student, classId);
    expect(student.answers).toHaveLength(1);
  });

  test("does not answer when the browser is no longer signed in", async ({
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
      { signIn: "once" },
    );
    await admitAs(teacher, student, classId);
    await teacher.page.evaluate((key) => {
      window.localStorage.removeItem(key);
    }, authenticationKey);
    await teacher.reload();

    const exception = await sendUntilRefused(
      student,
      await validContent(teacher, classId),
    );

    expect(exception).toMatchObject({ message: "Internal server error" });
    expect(student.answers).toHaveLength(1);
    expect(teacher.errors).toEqual([]);
  });

  test("answers from the browser of a teacher who is no admin", async ({
    browser,
    baseURL,
    request,
    apiURL,
    workerConfig,
  }) => {
    const db = await openDatabase(workerConfig);
    try {
      const user = await createTeacherUser(request, apiURL, db);
      const classId = await createClassOf(
        request,
        apiURL,
        `admission teacher class ${Date.now()}`,
        user.id,
      );
      const teacher = await openTeacher(browser, baseURL!, {
        login: user.login,
      });
      const student = await newStudent(
        baseURL!,
        request,
        apiURL,
        user.fingerprint,
      );

      const { answer } = await admitAs(teacher, student, classId);

      expect(student.answers).toHaveLength(1);
      expect(teacher.errors).toEqual([]);
      expect(
        (await classStudents(request, apiURL, classId)).map(
          (stored) => stored.studentId,
        ),
      ).toEqual([answer.studentId]);
    } finally {
      await db.end();
    }
  });

  test("logs a connection which is never established and stays usable", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    // the socket library gives up on a handshake after twenty seconds
    test.setTimeout(90_000);
    const { classId, teacher } = await startLesson(
      browser,
      baseURL!,
      request,
      apiURL,
      {
        // the socket opens and nothing answers
        prepare: (page) => page.routeWebSocket(/socket\.io/, () => {}),
      },
    );

    await expect
      .poll(
        () =>
          teacher.consoleErrors.some((text) =>
            text.startsWith(
              "[WebSocketProvider] connection error Error: timeout",
            ),
          ),
        { message: "the failed connection is logged", timeout: 40_000 },
      )
      .toBe(true);
    expect(teacher.errors).toEqual([]);
    await expect(
      teacher.page.getByTestId(`class-${classId}-name`),
    ).toBeVisible();
  });
});
