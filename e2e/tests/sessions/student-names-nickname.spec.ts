import { test } from "../../helpers";
import { useAdminUser } from "../../authentication-helpers";
import { joinAsStudent } from "../task/solve-submit-helpers";
import {
  analysisWithTree,
  animalPart,
  chooseFrench,
  closeStudents,
  excludedNumbers,
  expect,
  fakeStudent,
  freshLesson,
  lessonPath,
  makeLesson,
  mockWork,
  namesOnPage,
  nameOf,
  newClass,
  nicknameFor,
  nicknameOf,
  numberPart,
  openProgress,
  pagerButton,
  referenceWithTree,
  stubStudents,
  studentIdOf,
  tree,
} from "./student-names-helpers";

test.describe("the nicknames of the students", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test.afterEach(async () => {
    await closeStudents();
  });

  test("names an anonymous student in the header of the solve page by an animal and a number chosen by the id", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await freshLesson(browser, baseURL!, request, apiURL);
    const student = await joinAsStudent(browser, lesson, { stub: true });
    const studentId = await studentIdOf(student);

    const nickname = await nicknameOf(student);

    expect(nickname).toMatch(/^\S.*-\d+$/);
    expect(nickname).toBe(nicknameFor(studentId));
    await expect(student.getByText(`Student: ${nickname}`)).toBeVisible();
  });

  test("names the student in French after the language is switched, with the same number", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await freshLesson(browser, baseURL!, request, apiURL);
    const student = await joinAsStudent(browser, lesson, { stub: true });
    const studentId = await studentIdOf(student);
    const english = await nicknameOf(student);

    await chooseFrench(student);

    const french = nicknameFor(studentId, "fr");
    await expect(
      student.getByText(`\u00c9l\u00e8ve : ${french}`),
    ).toBeVisible();
    expect(animalPart(french)).not.toBe(animalPart(english));
    expect(numberPart(french)).toBe(numberPart(english));
  });

  test("names a fixed id in French, in the roster of a class", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const classId = await newClass(request, apiURL);
    await stubStudents(page, classId, [fakeStudent(null, undefined, 7007)]);
    await page.goto(`${baseURL}/class/${classId}/students`);
    await expect(nameOf(page, 7007)).toHaveText("giraffe-67");

    await chooseFrench(page);

    await expect(nameOf(page, 7007)).toHaveText("girafe-67");
  });

  test("shows the teacher the nickname the student sees in the header, on the analysis page", async ({
    browser,
    baseURL,
    request,
    apiURL,
    page,
  }) => {
    const lesson = await freshLesson(browser, baseURL!, request, apiURL);
    const student = await joinAsStudent(browser, lesson, { stub: true });
    const studentId = await studentIdOf(student);
    const nickname = await nicknameOf(student);
    await mockWork(page, lesson, {
      analyses: [
        analysisWithTree({
          lesson,
          studentId,
          tree: tree("break", 3),
          solutionId: 1,
        }),
      ],
      references: [referenceWithTree(lesson)],
    });

    await page.goto(`${baseURL}${lessonPath(lesson)}/analysis`);

    await expect(page.getByText(nickname, { exact: true })).toHaveCount(1);
    await expect(page.getByText("Student solutions")).toBeVisible();
  });

  test("gives students with consecutive ids different animals", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const classId = await newClass(request, apiURL);
    await stubStudents(page, classId, [
      fakeStudent(null, undefined, 7001),
      fakeStudent(null, undefined, 7002),
    ]);

    await page.goto(`${baseURL}/class/${classId}/students`);

    await expect(nameOf(page, 7001)).toHaveText("frog-61");
    await expect(nameOf(page, 7002)).toHaveText("galliform-62");
  });

  test("names a hundred students by an animal and a number which is never an excluded one", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await makeLesson(request, apiURL, { isAnonymous: false });
    const ids = Array.from({ length: 100 }, (_, index) => 8000 + index);
    await stubStudents(
      page,
      lesson.classId,
      ids.map((id) => fakeStudent(null, undefined, id)),
    );

    await openProgress(page, baseURL!, lesson);

    // ten rows to a page: read the ten pages one after the other
    const names: string[] = [];
    for (let pageNumber = 1; pageNumber <= 10; pageNumber++) {
      await expect(namesOnPage(page)).toHaveCount(10);
      await expect(pagerButton(page, "Next")).toHaveCount(1);
      names.push(
        ...(await namesOnPage(page).allInnerTexts()).map((text) => text.trim()),
      );
      if (pageNumber < 10) {
        await pagerButton(page, "Next").click();
        await expect(namesOnPage(page).first()).not.toHaveText(names.at(-10)!);
      }
    }
    await expect(pagerButton(page, "Next")).toBeDisabled();
    expect(names).toHaveLength(100);
    for (const name of names) {
      expect(name).toMatch(/^\S.*-\d+$/);
      expect(excludedNumbers.map(String)).not.toContain(numberPart(name));
      expect(Number(numberPart(name))).toBeLessThan(100);
    }
    // the animals repeat only every 288 ids, so a hundred ids give a hundred animals
    expect(new Set(names.map(animalPart)).size).toBe(100);
  });

  test("gives ids which differ by the number of animals the same animal", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const classId = await newClass(request, apiURL);
    await stubStudents(page, classId, [
      fakeStudent(null, undefined, 7001),
      fakeStudent(null, undefined, 7289),
    ]);

    await page.goto(`${baseURL}/class/${classId}/students`);

    await expect(nameOf(page, 7001)).toHaveText("frog-61");
    await expect(nameOf(page, 7289)).toHaveText("frog-12");
  });
});
