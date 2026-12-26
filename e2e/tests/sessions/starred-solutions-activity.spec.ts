import { test } from "../../helpers";
import { joinAsStudent, pushFromApp } from "../task/solve-submit-helpers";
import {
  analysesOf,
  uniqueSolution,
} from "../task/student-solution-view-helpers";
import { nicknameOf, studentIdOf } from "../task/submission-list-helpers";
import {
  analysesPathOf,
  analysisPath,
  closeStudents,
  countRequestsTo,
  expect,
  expectStarred,
  freshLesson,
  openList,
  referencePath,
  resultIcon,
  rowOf,
  starButton,
  storedOf,
  tagOf,
} from "./starred-solutions-helpers";

test.describe("/class/{id}/session/{id}/task/{id}/student: work which was never submitted", () => {
  test.afterEach(async () => {
    await closeStudents();
  });

  test("lets the teacher star the work the app reported, which the analysis page does not list", async ({
    browser,
    baseURL,
    request,
    apiURL,
    page,
  }) => {
    const lesson = await freshLesson(browser, baseURL!, request, apiURL);
    const student = await joinAsStudent(browser, lesson, { stub: true });
    const work = (await uniqueSolution("work in progress")).toString("utf-8");
    await pushFromApp(student, { method: "postSolutionRun", content: work });
    const studentId = await studentIdOf(student);
    const nickname = await nicknameOf(student);
    let hash = "";
    await expect(async () => {
      const own = (await analysesOf(request, apiURL, lesson)).find(
        (analysis) => analysis.studentId === studentId && analysis.isLatest,
      );
      expect(own?.solutionHash).toBeDefined();
      hash = own!.solutionHash;
    }, "the backend did not analyse the work in progress").toPass({
      timeout: 30_000,
    });
    await openList(page, baseURL!, lesson);
    const button = starButton(rowOf(page, nickname));
    await expect(button).toBeVisible();
    const patches = countRequestsTo(
      page,
      "PATCH",
      referencePath(lesson, studentId),
    );

    await button.click();

    await expect(resultIcon(button)).toHaveAttribute(
      "data-testid",
      "success-icon",
    );
    await expectStarred(page, button);
    expect(patches.bodies).toEqual([
      { isReference: true, solutionHashes: [hash] },
    ]);
    expect(await storedOf(page, lesson, studentId)).toEqual([
      { hash, isLatest: true, starred: true },
    ]);

    // the page asks for the solutions of students and leaves out the starred
    // ones which are not the latest: the answer does not hold the work
    const listed = page.waitForResponse(
      (response) =>
        response.request().method() === "GET" &&
        new URL(response.url()).pathname === analysesPathOf(lesson) &&
        response.url().includes("studentSolutionsOnly=true"),
    );
    await page.goto(`${baseURL}${analysisPath(lesson)}`);

    const answer = await (await listed).json();
    expect(
      answer.studentAnalyses.map(
        (analysis: { solutionHash: string }) => analysis.solutionHash,
      ),
    ).not.toContain(hash);
    await expect(
      page.getByRole("heading", { name: "Comparison" }),
    ).toBeVisible();
    await expect(tagOf(page, nickname)).toHaveCount(0);
  });
});
