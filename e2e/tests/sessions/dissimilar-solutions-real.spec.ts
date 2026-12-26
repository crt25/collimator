import { Browser, APIRequestContext, Page } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { joinAsStudent } from "../task/solve-submit-helpers";
import { genericMessages } from "../robustness/data-loading-helpers";
import checkXPositionWithAssertion from "./tasks/scratch/check-x-position-with-assertion";
import {
  closeStudents,
  freshLesson,
  openAnalysed,
  realStudent,
} from "./starred-solutions-helpers";
import {
  field,
  nicknameFor,
  panes,
  shownIds,
  solutionsPath,
} from "./dissimilar-solutions-helpers";

test.describe("/class/{id}/session/{id}/task/{id}/dissimilar-solutions: real solutions", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test.afterEach(async () => {
    await closeStudents();
  });

  test("shows two of three real solutions in the real app, each with the nickname of its student", async ({
    page,
    browser,
    baseURL,
    request,
    apiURL,
  }: {
    page: Page;
    browser: Browser;
    baseURL: string | undefined;
    request: APIRequestContext;
    apiURL: string;
  }) => {
    const lesson = await freshLesson(browser, baseURL!, request, apiURL);
    const files = [
      await checkXPositionWithAssertion.solutions.correct[0](),
      await checkXPositionWithAssertion.solutions.incorrect[0](),
      await checkXPositionWithAssertion.solutions.incorrect[1](),
    ];
    const students = [];
    for (const file of files) {
      students.push(await realStudent(browser, lesson, file));
    }
    for (const student of students) {
      await openAnalysed(page, baseURL!, lesson, student);
    }
    const studentIds = students.map((student) => student.studentId);

    await page.goto(`${baseURL}${solutionsPath(lesson)}`);
    await field(page).waitFor();

    await expect(field(page)).toHaveValue("2");
    await expect(panes(page)).toHaveCount(2);
    await expect
      .poll(async () => (await shownIds(page, studentIds)).length)
      .toBe(2);
    const shown = await shownIds(page, studentIds);
    expect(new Set(shown).size).toBe(2);
    for (const id of shown) {
      await expect(
        page.getByText(nicknameFor(id), { exact: true }),
      ).toHaveCount(1);
    }
    await expect(genericMessages(page)).toHaveCount(0);
    for (const frame of await panes(page).all()) {
      await expect(frame).toHaveAttribute("src", /\/show/);
    }
    // the second incorrect solution has a loop: it differs from the two others
    expect(shown).toContain(studentIds[2]);
  });

  test("sends a student who opens the page to the teacher login and asks for no analyses", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }: {
    browser: Browser;
    baseURL: string | undefined;
    request: APIRequestContext;
    apiURL: string;
  }) => {
    const lesson = await freshLesson(browser, baseURL!, request, apiURL);
    const student = await joinAsStudent(browser, lesson, {
      stub: true,
      waitForApp: false,
    });
    const analyses: number[] = [];
    student.on("response", (response) => {
      if (response.url().includes("/analyses")) {
        analyses.push(response.status());
      }
    });

    await student.goto(`${baseURL}${solutionsPath(lesson)}`);

    await expect(
      student.getByRole("heading", { name: "Teacher Login" }),
    ).toBeVisible();
    await expect(student.locator("iframe")).toHaveCount(0);
    await expect(field(student)).toHaveCount(0);
    expect(analyses).toEqual([]);
  });
});
