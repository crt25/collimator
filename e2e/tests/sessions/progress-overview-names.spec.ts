import { test } from "../../helpers";
import { useAdminUser } from "../../authentication-helpers";
import {
  adminKey,
  anonymizeSwitch,
  bodyRows,
  cannotDecryptText,
  chooseFrench,
  closeStudents,
  expect,
  freshId,
  freshLesson,
  freshStudentId,
  infoIcon,
  insertStudent,
  makeLesson,
  mockWork,
  namesOnPage,
  nicknameFor,
  openDatabase,
  openProgress,
  passing,
  rowNamed,
  solutionDto,
  submittedStudent,
  toggleAnonymization,
} from "./progress-overview-helpers";

const real = "Ada Lovelace";

test.describe("/class/{id}/session/{id}/progress: the names", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test.afterEach(async () => {
    await closeStudents();
  });

  test("names an anonymous student by the nickname of the id, without a mark for the identity", async ({
    browser,
    baseURL,
    page,
    request,
    apiURL,
  }) => {
    const lesson = await freshLesson(browser, baseURL!, request, apiURL);
    const student = await submittedStudent(browser, lesson, {
      passed: [passing],
    });

    await openProgress(page, baseURL!, lesson);

    const name = namesOnPage(page);
    await expect(name).toHaveText(nicknameFor(student.studentId));
    expect(student.nickname).toBe(nicknameFor(student.studentId));
    await expect(infoIcon(name)).toHaveCount(0);
  });

  test("derives the nickname from the id: an animal chosen by the id and a number", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await makeLesson(request, apiURL, { isAnonymous: true });
    await mockWork(page, lesson, {
      solutions: [solutionDto({ lesson, studentId: 7007, tests: [true] })],
    });

    await openProgress(page, baseURL!, lesson);

    await expect(namesOnPage(page)).toHaveText("giraffe-67");
  });

  test("shows the nickname in the language of the header", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await makeLesson(request, apiURL, { isAnonymous: true });
    await mockWork(page, lesson, {
      solutions: [solutionDto({ lesson, studentId: 7007, tests: [true] })],
    });
    await openProgress(page, baseURL!, lesson);
    await expect(namesOnPage(page)).toHaveText(nicknameFor(7007, "en"));

    await chooseFrench(page);

    expect(nicknameFor(7007, "fr")).not.toBe(nicknameFor(7007, "en"));
    await expect(namesOnPage(page)).toHaveText(nicknameFor(7007, "fr"));
    await expect(infoIcon(namesOnPage(page))).toHaveCount(0);
  });

  test("shows the nickname without a mark for a student of the class, with the switch on", async ({
    page,
    baseURL,
    request,
    apiURL,
    workerConfig,
  }) => {
    const lesson = await makeLesson(request, apiURL, { isAnonymous: false });
    const studentId = freshStudentId();
    const db = await openDatabase(workerConfig);
    try {
      const key = await adminKey(db);
      await insertStudent(db, lesson.classId, {
        studentId,
        keyPairId: key.id,
        pseudonym: await key.encrypt(real),
      });
    } finally {
      await db.end();
    }

    await openProgress(page, baseURL!, lesson);

    await expect(anonymizeSwitch(page)).toBeChecked();
    await expect(namesOnPage(page)).toHaveText(nicknameFor(studentId));
    await expect(infoIcon(namesOnPage(page))).toHaveCount(0);
    await expect(page.getByText(real)).toHaveCount(0);
    expect(
      await page.evaluate(() => localStorage.getItem("anonymization")),
    ).toBeNull();
  });

  test("shows the nickname and an info icon for an identity which cannot be decrypted, when the names are shown, and keeps the choice", async ({
    page,
    baseURL,
    request,
    apiURL,
    workerConfig,
  }) => {
    const lesson = await makeLesson(request, apiURL, { isAnonymous: false });
    const studentId = freshStudentId();
    const db = await openDatabase(workerConfig);
    try {
      await insertStudent(db, lesson.classId, { studentId });
    } finally {
      await db.end();
    }
    await openProgress(page, baseURL!, lesson);
    await expect(namesOnPage(page)).toHaveText(nicknameFor(studentId));

    await toggleAnonymization(page);

    await expect(anonymizeSwitch(page)).not.toBeChecked();
    await expect(namesOnPage(page)).toHaveText(
      `${nicknameFor(studentId)} ${cannotDecryptText}`,
    );
    await expect(infoIcon(namesOnPage(page)).locator("title")).toHaveText(
      cannotDecryptText,
    );
    expect(
      await page.evaluate(() => localStorage.getItem("anonymization")),
    ).toBe(JSON.stringify({ showActualName: true }));

    await page.reload();

    await expect(anonymizeSwitch(page)).not.toBeChecked();
    await expect(namesOnPage(page)).toHaveText(
      `${nicknameFor(studentId)} ${cannotDecryptText}`,
    );
  });

  test("shows the real name when the names are shown and the key of the teacher can decrypt it, and the nickname again when they are hidden", async ({
    page,
    baseURL,
    request,
    apiURL,
    workerConfig,
  }) => {
    const lesson = await makeLesson(request, apiURL, { isAnonymous: false });
    const studentId = freshStudentId();
    const db = await openDatabase(workerConfig);
    try {
      const key = await adminKey(db);
      await insertStudent(db, lesson.classId, {
        studentId,
        keyPairId: key.id,
        pseudonym: await key.encrypt(real),
      });
    } finally {
      await db.end();
    }
    await openProgress(page, baseURL!, lesson);
    await expect(namesOnPage(page)).toHaveText(nicknameFor(studentId));

    await toggleAnonymization(page);

    await expect(namesOnPage(page)).toHaveText(real);
    await expect(infoIcon(namesOnPage(page))).toHaveCount(0);

    await toggleAnonymization(page);

    await expect(namesOnPage(page)).toHaveText(nicknameFor(studentId));
  });

  test("keeps the choice to show names in an anonymous lesson, where it shows the nickname with a mark and offers no switch to undo it (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await makeLesson(request, apiURL, { isAnonymous: true });
    const studentId = freshId();
    await mockWork(page, lesson, {
      solutions: [solutionDto({ lesson, studentId, tests: [true] })],
    });
    await page.addInitScript(() =>
      localStorage.setItem(
        "anonymization",
        JSON.stringify({ showActualName: true }),
      ),
    );

    await openProgress(page, baseURL!, lesson);

    await expect(bodyRows(page)).toHaveCount(1);
    await expect(rowNamed(page, nicknameFor(studentId))).toHaveCount(1);
    await expect(namesOnPage(page)).toHaveText(
      `${nicknameFor(studentId)} ${cannotDecryptText}`,
    );
    await expect(anonymizeSwitch(page)).toHaveCount(0);
  });
});
