import { test } from "../../helpers";
import { useAdminUser } from "../../authentication-helpers";
import { answerWith, jsonAnswer } from "../robustness/data-loading-helpers";
import {
  analysesPath,
  analysesPattern,
  analysisWith,
  expect,
  freshId,
  listPath,
  makeLesson,
  mockWork,
  nicknameFor,
  openAs,
  recordRequests,
  rowOf,
  solutionDto,
  statusOnTaskPage,
  taskOfRequest,
} from "./analysis-data-helpers";

const progressOf = (lesson: { classId: number; sessionId: number }): string =>
  `/class/${lesson.classId}/session/${lesson.sessionId}/progress`;

const taskPage = (
  lesson: { classId: number; sessionId: number },
  taskId: number,
  page: string,
): string =>
  `/class/${lesson.classId}/session/${lesson.sessionId}/task/${taskId}/${page}`;

test.describe("the requests for the analyses of a task", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("asks for the analyses on the page of a task without any filter", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await makeLesson(request, apiURL, { isAnonymous: true });
    const asked = recordRequests(page, analysesPattern(lesson));

    await openAs(page, baseURL!, listPath(lesson));

    await expect.poll(() => asked.length).toBeGreaterThan(0);
    for (const address of new Set(asked)) {
      expect(address).toBe(analysesPath(lesson));
    }
  });

  test("asks for the submitted solutions only and without past stars on the analysis page", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await makeLesson(request, apiURL, { isAnonymous: true });
    const asked = recordRequests(page, analysesPattern(lesson));

    await openAs(
      page,
      baseURL!,
      taskPage(lesson, lesson.taskIds[0], "analysis"),
    );

    await expect.poll(() => asked.length).toBeGreaterThan(0);
    for (const address of new Set(asked)) {
      const url = new URL(address, "http://localhost");
      expect(url.pathname).toBe(analysesPath(lesson));
      expect(Object.fromEntries(url.searchParams)).toEqual({
        studentSolutionsOnly: "true",
        ignoreStarredSolutions: "true",
      });
    }
  });

  for (const name of ["showcase", "dissimilar-solutions", "dissimilar-pairs"]) {
    test(`asks for the analyses on the ${name} page without any filter`, async ({
      page,
      baseURL,
      request,
      apiURL,
    }) => {
      const lesson = await makeLesson(request, apiURL, { isAnonymous: true });
      const asked = recordRequests(page, analysesPattern(lesson));

      await openAs(page, baseURL!, taskPage(lesson, lesson.taskIds[0], name));

      await expect.poll(() => asked.length).toBeGreaterThan(0);
      for (const address of new Set(asked)) {
        expect(address).toBe(analysesPath(lesson));
      }
    });
  }

  test("asks once for every task of the lesson on the progress page, without filters", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await makeLesson(request, apiURL, {
      isAnonymous: true,
      taskCount: 2,
    });
    const asked = recordRequests(page, analysesPattern(lesson));

    await openAs(page, baseURL!, progressOf(lesson));

    await expect
      .poll(() => new Set(asked.map(taskOfRequest)).size)
      .toBe(lesson.taskIds.length);
    expect([...new Set(asked)].sort()).toEqual(
      lesson.taskIds.map((taskId) => analysesPath(lesson, taskId)).sort(),
    );
    expect(asked.some((address) => address.includes("/task/-1/"))).toBe(false);
  });
});

test.describe("when the analyses of a task cannot be used", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("builds the list of a task from the solutions, without a message, when the analyses fail (known quirk?)", async ({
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
    await answerWith(page, "GET", analysesPath(lesson), jsonAnswer(500));

    await openAs(page, baseURL!, listPath(lesson));

    await expect(rowOf(page, nicknameFor(studentId))).toHaveCount(1);
    await expect(statusOnTaskPage(page, studentId)).toHaveText("Complete");
    await expect(
      page.getByText("An error occurred while loading this content."),
    ).toHaveCount(0);
  });

  test("loses the analyses of every task when those of one task fail: a student known only from a good task is not listed (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await makeLesson(request, apiURL, {
      isAnonymous: true,
      taskCount: 2,
    });
    const fromSolution = freshId();
    const fromAnalysis = freshId();
    await mockWork(page, lesson, {
      solutions: [
        solutionDto({ lesson, studentId: fromSolution, tests: [true] }),
      ],
      analyses: [
        analysisWith(lesson, {
          studentId: fromAnalysis,
          hash: "good-task-analysis",
          tests: [true],
        }),
      ],
    });
    await answerWith(
      page,
      "GET",
      analysesPath(lesson, lesson.taskIds[1]),
      jsonAnswer(500),
    );

    await openAs(page, baseURL!, progressOf(lesson));

    const rows = page.getByTestId("progress-list").locator("tbody tr");
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText(nicknameFor(fromSolution));
    await expect(
      page.getByText("An error occurred while loading this content."),
    ).toHaveCount(0);
  });
});
