import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  addFilter,
  analysesBody,
  cardNames,
  comparisonTag,
  criteria,
  expectKnownDefect,
  groupHeadings,
  groupSection,
  heading,
  nicknameFor,
  openComparison,
  press,
  readOut,
  referenceAnalysis,
  referenceBox,
  students,
  studentBox,
  tagTexts,
  thumbs,
  toggleGrouping,
} from "./code-comparison-helpers";

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the solutions listed under Comparison", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("shows the heading and the groups with no card and no app before anything is chosen", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { app } = await openComparison(
      page,
      baseURL!,
      request,
      apiURL,
      (lesson) =>
        analysesBody(students(lesson, [{ statements: 2 }, { statements: 5 }])),
    );

    await expect(heading(page, "Comparison")).toBeVisible();
    await expect(groupHeadings(page)).toHaveText(["Group: A"]);
    await expect(comparisonTag(page, nicknameFor(1001))).toBeVisible();
    expect(await cardNames(page)).toEqual([]);
    await expect(page.locator("iframe")).toHaveCount(0);
    expect(app.served).toEqual([]);
  });

  test("lists all solutions in one open group without splits, under the headings for students and references", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openComparison(page, baseURL!, request, apiURL, (lesson) =>
      analysesBody(students(lesson, [{ statements: 2 }, { statements: 30 }]), [
        referenceAnalysis(lesson, {
          parts: [{ statements: 4 }],
          title: "model",
        }),
      ]),
    );

    await expect(groupHeadings(page)).toHaveText(["Group: A"]);
    await expect(
      page.getByRole("button", { name: "Group: A" }),
    ).toHaveAttribute("aria-expanded", "true");
    await expect(heading(page, "Student solutions")).toBeVisible();
    await expect(heading(page, "Reference solutions")).toBeVisible();
    await expect(tagTexts(studentBox(page))).resolves.toHaveLength(2);
    await expect(tagTexts(referenceBox(page))).resolves.toEqual(["model"]);
  });

  test("names a student tag after the student and a reference tag after its title, the initial one 'Initial task solution'", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openComparison(page, baseURL!, request, apiURL, (lesson) =>
      analysesBody(
        students(lesson, [
          { statements: 1 },
          { statements: 2 },
          { statements: 3 },
        ]),
        [
          referenceAnalysis(lesson, {
            parts: [{ statements: 1 }],
            initial: true,
          }),
          referenceAnalysis(lesson, {
            parts: [{ statements: 2 }],
            title: "model answer",
          }),
        ],
      ),
    );

    await expect
      .poll(() => tagTexts(studentBox(page)))
      .toEqual([nicknameFor(1001), nicknameFor(1002), nicknameFor(1003)]);
    await expect
      .poll(async () => [...(await tagTexts(referenceBox(page)))].sort())
      .toEqual(["Initial task solution", "model answer"]);
  });

  test("orders the student tags by the text of the solution id, so id 10 comes before id 9 (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openComparison(page, baseURL!, request, apiURL, (lesson) =>
      analysesBody(
        students(lesson, [
          { statements: 1, solutionId: 9, studentId: 1001 },
          { statements: 2, solutionId: 10, studentId: 1002 },
          { statements: 3, solutionId: 100, studentId: 1003 },
        ]),
      ),
    );

    await expect
      .poll(() => tagTexts(studentBox(page)))
      .toEqual([nicknameFor(1002), nicknameFor(1003), nicknameFor(1001)]);
  });

  test("orders the reference tags by the text of the reference id and not by their titles (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openComparison(page, baseURL!, request, apiURL, (lesson) =>
      analysesBody(students(lesson, [{ statements: 1 }]), [
        {
          ...referenceAnalysis(lesson, {
            parts: [{ statements: 1 }],
            title: "alpha",
          }),
          referenceSolutionId: 9,
        },
        {
          ...referenceAnalysis(lesson, {
            parts: [{ statements: 2 }],
            title: "zulu",
          }),
          referenceSolutionId: 10,
        },
      ]),
    );

    await expect
      .poll(() => tagTexts(referenceBox(page)))
      .toEqual(["zulu", "alpha"]);
  });

  test("keeps the heading of an empty section when a group has no reference solution", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openComparison(page, baseURL!, request, apiURL, (lesson) =>
      analysesBody(students(lesson, [{ statements: 1 }])),
    );

    await expect(heading(page, "Reference solutions")).toBeVisible();
    await expect(heading(page, "Student solutions")).toBeVisible();
    await expect(comparisonTag(page, nicknameFor(1001))).toBeVisible();
    expect(await tagTexts(referenceBox(page))).toEqual([]);
  });

  test("keeps the heading of an empty section when a group has only reference solutions", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openComparison(page, baseURL!, request, apiURL, (lesson) =>
      analysesBody(
        [],
        [
          referenceAnalysis(lesson, {
            parts: [{ statements: 1 }],
            title: "only model",
          }),
        ],
      ),
    );

    await expect(comparisonTag(page, "only model")).toBeVisible();
    await expect(heading(page, "Student solutions")).toBeVisible();
    expect(await tagTexts(studentBox(page))).toEqual([]);
  });

  test("hides the tags of a group with its trigger, shows them again with the next click and keeps the chosen cards", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openComparison(page, baseURL!, request, apiURL, (lesson) =>
      analysesBody(students(lesson, [{ statements: 1 }, { statements: 2 }])),
    );
    await comparisonTag(page, nicknameFor(1001)).click();
    await expect.poll(() => cardNames(page)).toEqual([nicknameFor(1001)]);
    const trigger = page.getByRole("button", { name: "Group: A" });

    await trigger.click();

    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await expect(heading(page, "Student solutions")).toBeHidden();
    await expect(heading(page, "Reference solutions")).toBeHidden();
    await expect(comparisonTag(page, nicknameFor(1002))).toBeHidden();
    expect(await cardNames(page)).toEqual([nicknameFor(1001)]);

    await trigger.click();

    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    await expect(heading(page, "Student solutions")).toBeVisible();
    await expect(comparisonTag(page, nicknameFor(1002))).toBeVisible();
    expect(await cardNames(page)).toEqual([nicknameFor(1001)]);
  });

  test("still lists a solution which a filter leaves out when the groups are manual, and compares it", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openComparison(page, baseURL!, request, apiURL, (lesson) =>
      analysesBody(
        students(lesson, [
          { statements: 1, tests: [true, true, true] },
          { statements: 2, tests: [true, true, false] },
          { statements: 3, tests: [true, false, false] },
        ]),
      ),
    );
    const form = await addFilter(page, criteria.test);
    await press(page, thumbs(form).nth(0), "ArrowRight", 3);
    await expect(readOut(form)).toHaveText("3 - 3");

    await expect(comparisonTag(page, nicknameFor(1002))).toBeVisible();
    await comparisonTag(page, nicknameFor(1002)).click();

    await expect.poll(() => cardNames(page)).toEqual([nicknameFor(1002)]);
    await expect
      .poll(() => tagTexts(studentBox(page)))
      .toEqual([nicknameFor(1001), nicknameFor(1002), nicknameFor(1003)]);
  });

  test("drops a solution which a filter leaves out, with its card, when the groups are automatic, and brings both back with the filter removed (known quirk)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openComparison(page, baseURL!, request, apiURL, (lesson) =>
      analysesBody(
        students(lesson, [
          { statements: 1, tests: [true, true, true], starred: true },
          { statements: 2, tests: [true, true, false] },
          { statements: 3, tests: [true, false, false] },
        ]),
      ),
    );
    await comparisonTag(page, nicknameFor(1003)).click();
    await expect.poll(() => cardNames(page)).toEqual([nicknameFor(1003)]);
    const form = await addFilter(page, criteria.test);
    await press(page, thumbs(form).nth(0), "ArrowRight", 2);
    await expect(readOut(form)).toHaveText("3 - 3");
    await expect.poll(() => cardNames(page)).toEqual([nicknameFor(1003)]);

    await toggleGrouping(page);

    await expect.poll(() => cardNames(page)).toEqual([]);
    await expect(comparisonTag(page, nicknameFor(1003))).toHaveCount(0);
    await expect(comparisonTag(page, nicknameFor(1001))).toBeVisible();

    await thumbs(form).nth(0).focus();
    await press(page, thumbs(form).nth(0), "ArrowLeft", 2);

    await expect(comparisonTag(page, nicknameFor(1003))).toBeVisible();
    await expect.poll(() => cardNames(page)).toEqual([nicknameFor(1003)]);
  });

  test("puts the clusters in groups A and B with their solutions, the starred one listed under the student solutions", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openComparison(page, baseURL!, request, apiURL, (lesson) =>
      analysesBody(
        students(lesson, [
          { statements: 1, starred: true },
          { statements: 2 },
          { statements: 29 },
          { statements: 30, starred: true },
        ]),
      ),
    );

    await toggleGrouping(page);

    await expect(groupHeadings(page)).toHaveText(["Group: A", "Group: B"]);
    const near = groupSection(page, "A");
    const far = groupSection(page, "B");
    await expect(comparisonTag(near, nicknameFor(1001))).toBeVisible();
    await expect(comparisonTag(near, nicknameFor(1002))).toBeVisible();
    await expect(comparisonTag(near, nicknameFor(1003))).toHaveCount(0);
    await expect(comparisonTag(far, nicknameFor(1003))).toBeVisible();
    await expect(comparisonTag(far, nicknameFor(1004))).toBeVisible();
    await expect(
      comparisonTag(
        near
          .getByRole("heading", { name: "Student solutions", exact: true })
          .locator(".."),
        nicknameFor(1001),
      ),
    ).toBeVisible();
  });

  test("marks the tag of a starred student solution with a star and no other tag", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openComparison(page, baseURL!, request, apiURL, (lesson) =>
      analysesBody(
        students(lesson, [{ statements: 1, starred: true }, { statements: 2 }]),
        [
          referenceAnalysis(lesson, {
            parts: [{ statements: 1 }],
            title: "model",
          }),
        ],
      ),
    );

    await expect(
      comparisonTag(page, nicknameFor(1001)).locator("svg"),
    ).toHaveCount(1);
    await expect(
      comparisonTag(page, nicknameFor(1002)).locator("svg"),
    ).toHaveCount(0);
    await expect(comparisonTag(page, "model").locator("svg")).toHaveCount(0);
  });

  test("sorts the 27th group between B and C because the labels are compared as text (known defect)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const count = 27;
    await openComparison(page, baseURL!, request, apiURL, (lesson) =>
      analysesBody(
        students(
          lesson,
          Array.from({ length: count }, (_, index) => ({
            statements: (index + 1) * 10,
            starred: true,
          })),
        ),
      ),
    );

    await toggleGrouping(page);

    await expect(groupHeadings(page)).toHaveCount(count);
    // correct: the groups follow the order in which they are named, so the
    // third is C
    await expectKnownDefect(
      expect(groupHeadings(page).nth(2)).toHaveText("Group: C", {
        timeout: 3000,
      }),
    );
    // seen: the labels are compared as text
    const labels = (await groupHeadings(page).allInnerTexts()).map((text) =>
      text.replace("Group: ", ""),
    );
    expect(labels.slice(0, 4)).toEqual(["A", "B", "BA", "C"]);
    expect(labels.at(-1)).toBe("Z");
  });
});
