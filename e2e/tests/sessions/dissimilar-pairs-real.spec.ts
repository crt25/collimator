import { Browser, APIRequestContext, Page } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { routeBridgeApp } from "../task/embedded-app-bridge-helpers";
import checkXPositionWithAssertion from "./tasks/scratch/check-x-position-with-assertion";
import {
  closeStudents,
  freshLesson,
  openAnalysed,
  realStudent,
} from "./starred-solutions-helpers";
import {
  nicknameFor,
  numberField,
  pagePath,
  shownPairs,
} from "./dissimilar-pairs-helpers";

test.describe("/class/{id}/session/{id}/task/{id}/dissimilar-pairs: real solutions", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test.afterEach(async () => {
    await closeStudents();
  });

  test("shows the solutions of two real students who submitted different work as one row with two panes", async ({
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
    const students = [
      await realStudent(
        browser,
        lesson,
        await checkXPositionWithAssertion.solutions.incorrect[0](),
      ),
      await realStudent(
        browser,
        lesson,
        await checkXPositionWithAssertion.solutions.incorrect[1](),
      ),
    ];
    for (const student of students) {
      await openAnalysed(page, baseURL!, lesson, student);
    }
    const studentIds = students.map((student) => student.studentId);

    await routeBridgeApp(page);
    await page.goto(`${baseURL}${pagePath(lesson)}`);
    await numberField(page, "pairs").waitFor();

    await expect
      .poll(async () =>
        (await shownPairs(page, studentIds)).map((text) =>
          text
            .split("-")
            .map(Number)
            .sort((a, b) => a - b)
            .join("-"),
        ),
      )
      .toEqual([[...studentIds].sort((a, b) => a - b).join("-")]);
    await expect(page.locator("iframe")).toHaveCount(2);
    for (const id of studentIds) {
      await expect(
        page.getByText(nicknameFor(id), { exact: true }),
      ).toHaveCount(1);
    }
  });
});
