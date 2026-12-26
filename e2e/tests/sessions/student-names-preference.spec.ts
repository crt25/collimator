import { test } from "../../helpers";
import { useAdminUser } from "../../authentication-helpers";
import { joinAsStudent } from "../task/solve-submit-helpers";
import {
  anonymizeSwitch,
  closeStudents,
  expect,
  fakeStudent,
  freshLesson,
  lessonWithStudent,
  newClass,
  openProgress,
  startWithChoice,
  stubStudents,
  watchConsole,
} from "./student-names-helpers";

const errorScreen = "Application error: a client-side exception has occurred";

test.describe("a stored choice or a roster which the pages cannot read", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test.afterEach(async () => {
    await closeStudents();
  });

  test("breaks the page when the stored choice is not valid JSON (known quirk)", async ({
    page,
    baseURL,
    request,
    apiURL,
    workerConfig,
  }) => {
    const { lesson } = await lessonWithStudent(request, apiURL, workerConfig);
    await startWithChoice(page, "not json");
    const watched = watchConsole(page);

    await openProgress(page, baseURL!, lesson);

    await expect(page.getByText(errorScreen)).toBeVisible();
    await expect(page.getByTestId("progress-list")).toHaveCount(0);
    expect(
      watched.lines.some(
        (line) => line.type === "error" && line.text.includes("SyntaxError"),
      ),
    ).toBe(true);
  });

  test("breaks the page when the stored choice is null (known quirk)", async ({
    page,
    baseURL,
    request,
    apiURL,
    workerConfig,
  }) => {
    const { lesson } = await lessonWithStudent(request, apiURL, workerConfig);
    await startWithChoice(page, "null");
    const watched = watchConsole(page);

    await openProgress(page, baseURL!, lesson);

    await expect(page.getByText(errorScreen)).toBeVisible();
    await expect(page.getByTestId("progress-list")).toHaveCount(0);
    expect(
      watched.lines.some(
        (line) => line.type === "error" && line.text.includes("TypeError"),
      ),
    ).toBe(true);
  });

  test("breaks the page of the students of a class for a student whose id is not a number (known quirk)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const classId = await newClass(request, apiURL);
    await stubStudents(page, classId, [
      fakeStudent(null, undefined, "abc" as unknown as number),
    ]);
    const watched = watchConsole(page);

    await page.goto(`${baseURL}/class/${classId}/students`);

    await expect(page.getByText(errorScreen)).toBeVisible();
    expect(
      watched.lines.some(
        (line) => line.type === "error" && line.text.includes("TypeError"),
      ),
    ).toBe(true);
  });

  test("does not offer the switch in the header of a student", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await freshLesson(browser, baseURL!, request, apiURL);
    const student = await joinAsStudent(browser, lesson, { stub: true });

    await expect(student.getByText(/^Student: \S+/)).toBeVisible();
    await expect(anonymizeSwitch(student)).toHaveCount(0);
  });
});
