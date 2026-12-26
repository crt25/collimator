import { test } from "../../helpers";
import { useAdminUser } from "../../authentication-helpers";
import {
  analysisWith,
  cellOf,
  expect,
  expectStatus,
  freshId,
  listPath,
  makeLesson,
  mockWork,
  nicknameFor,
  openAs,
  referenceDto,
  rowNamed,
  rowOf,
  solutionDto,
  statusOnTaskPage,
  studentPageOf,
  noSolutionText,
} from "./analysis-data-helpers";

const progressOf = (lesson: { classId: number; sessionId: number }): string =>
  `/class/${lesson.classId}/session/${lesson.sessionId}/progress`;

test.describe("what the lists make of the analyses and solutions of a task", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("shows Complete for a student whose latest analysis passes and Incomplete for one whose fails, on both pages", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await makeLesson(request, apiURL, { isAnonymous: true });
    const passed = freshId();
    const failed = freshId();
    await mockWork(page, lesson, {
      analyses: [
        analysisWith(lesson, {
          studentId: passed,
          hash: "passes",
          tests: [true, true],
        }),
        analysisWith(lesson, {
          studentId: failed,
          hash: "fails",
          tests: [true, false],
        }),
      ],
    });

    await openAs(page, baseURL!, listPath(lesson));
    await expect(statusOnTaskPage(page, passed)).toHaveText("Complete");
    await expect(statusOnTaskPage(page, failed)).toHaveText("Incomplete");

    await openAs(page, baseURL!, progressOf(lesson));
    await expectStatus(
      cellOf(rowNamed(page, nicknameFor(passed)), 1),
      "Complete",
    );
    await expectStatus(
      cellOf(rowNamed(page, nicknameFor(failed)), 1),
      "Incomplete",
    );
  });

  test("lets only an analysis which is the latest count: an older passing one is ignored", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await makeLesson(request, apiURL, { isAnonymous: true });
    const studentId = freshId();
    await mockWork(page, lesson, {
      analyses: [
        analysisWith(lesson, {
          studentId,
          hash: "older",
          tests: [true],
          isLatest: false,
        }),
        analysisWith(lesson, {
          studentId,
          hash: "newer",
          tests: [true, false],
          isLatest: true,
        }),
      ],
    });

    await openAs(page, baseURL!, listPath(lesson));

    await expect(statusOnTaskPage(page, studentId)).toHaveText("Incomplete");
  });

  test("shows Not Started for a student whose analyses are none the latest", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await makeLesson(request, apiURL, { isAnonymous: true });
    const studentId = freshId();
    await mockWork(page, lesson, {
      analyses: [
        analysisWith(lesson, {
          studentId,
          hash: "past",
          tests: [true],
          isLatest: false,
        }),
      ],
    });

    await openAs(page, baseURL!, listPath(lesson));

    await expect(rowOf(page, nicknameFor(studentId))).toHaveCount(1);
    await expect(statusOnTaskPage(page, studentId)).toHaveText("Not Started");
  });

  test("does not give the analysis of one student to another student with a solution", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await makeLesson(request, apiURL, { isAnonymous: true });
    const analysed = freshId();
    const other = freshId();
    await mockWork(page, lesson, {
      analyses: [
        analysisWith(lesson, {
          studentId: analysed,
          hash: "of-analysed",
          tests: [true],
        }),
      ],
      solutions: [solutionDto({ lesson, studentId: other, tests: [] })],
    });

    await openAs(page, baseURL!, listPath(lesson));

    await expect(statusOnTaskPage(page, analysed)).toHaveText("Complete");
    await expect(statusOnTaskPage(page, other)).toHaveText("Incomplete");
  });

  test("lists one row for a student and none for a reference analysis returned with them", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await makeLesson(request, apiURL, { isAnonymous: true });
    const studentId = freshId();
    await mockWork(page, lesson, {
      analyses: [
        analysisWith(lesson, { studentId, hash: "student", tests: [true] }),
      ],
      references: [referenceDto(lesson), referenceDto(lesson)],
    });

    await openAs(page, baseURL!, listPath(lesson));

    await expect(statusOnTaskPage(page, studentId)).toHaveText("Complete");
    await expect(
      page.getByTestId("task-instance-progress-list").locator("tbody tr"),
    ).toHaveCount(1);
  });

  test("shows no solution for a student of whom the analyses have nothing", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await makeLesson(request, apiURL, { isAnonymous: true });
    const analysed = freshId();
    const stranger = freshId();
    await mockWork(page, lesson, {
      analyses: [
        analysisWith(lesson, {
          studentId: analysed,
          hash: "of-analysed",
          tests: [true],
        }),
      ],
    });

    await openAs(page, baseURL!, studentPageOf(lesson, stranger));

    await expect(page.getByText(noSolutionText)).toBeVisible();
    await expect(page.locator("iframe")).toHaveCount(0);
  });
});

test.describe("which stored solution decides the status", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("takes the solution with the later time: a later failing one beats an earlier passing one", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await makeLesson(request, apiURL, { isAnonymous: true });
    const studentId = freshId();
    await mockWork(page, lesson, {
      solutions: [
        solutionDto({ lesson, studentId, tests: [true], at: 0 }),
        solutionDto({ lesson, studentId, tests: [true, false], at: 5 }),
      ],
    });

    await openAs(page, baseURL!, listPath(lesson));

    await expect(statusOnTaskPage(page, studentId)).toHaveText("Incomplete");
  });

  test("takes the solution with the later time in the other order of the list as well", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await makeLesson(request, apiURL, { isAnonymous: true });
    const studentId = freshId();
    await mockWork(page, lesson, {
      solutions: [
        solutionDto({ lesson, studentId, tests: [true], at: 5 }),
        solutionDto({ lesson, studentId, tests: [true, false], at: 0 }),
      ],
    });

    await openAs(page, baseURL!, listPath(lesson));

    await expect(statusOnTaskPage(page, studentId)).toHaveText("Complete");
  });

  test("takes the solution with the greater id when two have the same time", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await makeLesson(request, apiURL, { isAnonymous: true });
    const failsLast = freshId();
    const passesLast = freshId();
    const base = freshId();
    await mockWork(page, lesson, {
      solutions: [
        solutionDto({
          lesson,
          studentId: failsLast,
          tests: [false],
          id: base + 2,
        }),
        solutionDto({
          lesson,
          studentId: failsLast,
          tests: [true],
          id: base + 1,
        }),
        solutionDto({
          lesson,
          studentId: passesLast,
          tests: [true],
          id: base + 4,
        }),
        solutionDto({
          lesson,
          studentId: passesLast,
          tests: [false],
          id: base + 3,
        }),
      ],
    });

    await openAs(page, baseURL!, listPath(lesson));

    await expect(statusOnTaskPage(page, failsLast)).toHaveText("Incomplete");
    await expect(statusOnTaskPage(page, passesLast)).toHaveText("Complete");
  });

  test("compares the times as instants, not as text, when they carry different offsets", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await makeLesson(request, apiURL, { isAnonymous: true });
    const studentId = freshId();
    // 13:00 at +02:00 is 11:00 UTC: earlier than 12:30 UTC although its text
    // is greater
    const earlier = {
      ...solutionDto({ lesson, studentId, tests: [true] }),
      happenedAt: "2026-01-01T13:00:00+02:00",
    };
    const later = {
      ...solutionDto({ lesson, studentId, tests: [true, false] }),
      happenedAt: "2026-01-01T12:30:00+00:00",
    };
    await mockWork(page, lesson, { solutions: [earlier, later] });

    await openAs(page, baseURL!, listPath(lesson));

    await expect(statusOnTaskPage(page, studentId)).toHaveText("Incomplete");
  });

  test("prefers the tests of the solution over those of the analysis", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await makeLesson(request, apiURL, { isAnonymous: true });
    const studentId = freshId();
    await mockWork(page, lesson, {
      solutions: [solutionDto({ lesson, studentId, tests: [true] })],
      analyses: [
        analysisWith(lesson, { studentId, hash: "edited", tests: [false] }),
      ],
    });

    await openAs(page, baseURL!, listPath(lesson));

    await expect(statusOnTaskPage(page, studentId)).toHaveText("Complete");
  });

  test("falls back to the tests of the analysis when the solution has none, and is Incomplete when neither has", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await makeLesson(request, apiURL, { isAnonymous: true });
    const passes = freshId();
    const fails = freshId();
    const neither = freshId();
    await mockWork(page, lesson, {
      solutions: [passes, fails, neither].map((studentId) =>
        solutionDto({ lesson, studentId, tests: [] }),
      ),
      analyses: [
        analysisWith(lesson, {
          studentId: passes,
          hash: "analysis-passes",
          tests: [true],
        }),
        analysisWith(lesson, {
          studentId: fails,
          hash: "analysis-fails",
          tests: [true, false],
        }),
        analysisWith(lesson, {
          studentId: neither,
          hash: "analysis-none",
          tests: [],
        }),
      ],
    });

    await openAs(page, baseURL!, listPath(lesson));

    await expect(statusOnTaskPage(page, passes)).toHaveText("Complete");
    await expect(statusOnTaskPage(page, fails)).toHaveText("Incomplete");
    await expect(statusOnTaskPage(page, neither)).toHaveText("Incomplete");
  });
});
