import { Locator } from "@playwright/test";
import { test } from "../../helpers";
import { useAdminUser } from "../../authentication-helpers";
import {
  analysesBody,
  analysisLesson,
  comparisonTag,
  nicknameFor,
  openWith,
  referenceAnalysis,
  studentAnalysis,
  expect,
} from "./analysis-page-helpers";

test.describe("the names the analysis page gives to the analyses it is sent", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("names a reference analysis by its title and the initial solution of the task by a fixed label", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    const references = [
      referenceAnalysis(lesson, {
        parts: [{ statements: 2 }],
        title: "the title of the model",
      }),
      referenceAnalysis(lesson, {
        parts: [{ statements: 3 }],
        title: "never shown for the initial one",
        initial: true,
      }),
    ];

    await openWith(page, baseURL!, lesson, analysesBody([], references));

    await expect(comparisonTag(page, "the title of the model")).toBeVisible();
    await expect(comparisonTag(page, "Initial task solution")).toBeVisible();
    await expect(
      comparisonTag(page, "never shown for the initial one"),
    ).toHaveCount(0);
  });

  test("selects one analysis for comparison with a click on a name, and two with the same stored solution at once (known quirk)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    const cards = (id: number): Locator =>
      page.getByTestId(`star-analysis-STUDENT:${id}-button`);
    const other = studentAnalysis(lesson, {
      studentId: 1002,
      solutionId: 9002,
      parts: [{ statements: 4 }],
    });
    const plain = studentAnalysis(lesson, {
      studentId: 1001,
      solutionId: 9001,
      parts: [{ statements: 2 }],
    });
    // a starred copy of the same stored solution: the page identifies an
    // analysis by the stored solution, so both have one identity
    const starred = {
      ...studentAnalysis(lesson, {
        studentId: 1001,
        solutionId: 9001,
        parts: [{ statements: 2 }],
        starred: true,
      }),
      solutionHash: "starred-copy",
    };
    await openWith(
      page,
      baseURL!,
      lesson,
      analysesBody([plain, starred, other]),
    );

    await comparisonTag(page, nicknameFor(1002)).click();
    await expect(cards(9002)).toHaveCount(1);

    await expect(comparisonTag(page, nicknameFor(1001))).toHaveCount(2);
    await comparisonTag(page, nicknameFor(1001)).first().click();
    await expect(cards(9001)).toHaveCount(2);
    await expect(cards(9002)).toHaveCount(1);
  });
});
