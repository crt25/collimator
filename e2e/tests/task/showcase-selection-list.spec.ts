import { expect, test } from "../../helpers";
import { useAdminUser } from "../../authentication-helpers";
import {
  analyseReferences,
  createShowcaseLesson,
  initialText,
  instructionsText,
  openShowcase,
  orderValue,
  prepareStudents,
  readAnalyses,
  referenceIds,
  showcasePath,
  ShowcasePageModel,
  solutionIdOf,
  star,
  storeOrderBeforeLoad,
  submitFile,
  loginStudent,
  uniqueProject,
  waitForAnalyses,
} from "./showcase-selection-helpers";

const nameText = /^\d+\. \S+-\d+$/;

test.describe("/class/{id}/session/{id}/task/{id}/showcase: the rows", () => {
  test("shows no row and the help text when nothing is starred and no reference solution is analysed", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const lesson = await createShowcaseLesson(request, apiURL);
    await prepareStudents(request, apiURL, lesson, 1, 0);

    const showcase = await openShowcase(page, baseURL!, lesson);

    await expect(page.getByText(instructionsText)).toBeVisible();
    await expect(showcase.help).toBeVisible();
    await expect(showcase.rows).toHaveCount(0);
    await expect(showcase.addResultButton).toBeVisible();
    await expect(showcase.openShowcaseButton).toBeVisible();
  });

  test("lists a starred student solution with its position and the name of the student, and not an unstarred one", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const lesson = await createShowcaseLesson(request, apiURL);
    const [starred, unstarred] = await prepareStudents(
      request,
      apiURL,
      lesson,
      2,
      1,
    );

    const showcase = await openShowcase(page, baseURL!, lesson);

    await showcase.expectIds([starred.id]);
    await expect(showcase.row(starred.id)).toHaveText(nameText);
    await expect(showcase.row(starred.id)).toHaveText(/^1\. /);
    await expect(showcase.row(unstarred.id)).toHaveCount(0);
  });

  test("lists every starred student and numbers the rows by their position", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const lesson = await createShowcaseLesson(request, apiURL);
    const students = await prepareStudents(request, apiURL, lesson, 3, 3);

    const showcase = await openShowcase(page, baseURL!, lesson);

    await expect(showcase.rows).toHaveCount(3);
    expect((await showcase.ids()).sort()).toEqual(
      students.map((student) => student.id).sort(),
    );
    for (const [index, row] of (await showcase.rows.all()).entries()) {
      await expect(row).toHaveText(new RegExp(`^${index + 1}\\. \\S+-\\d+$`));
    }
  });

  test("lists a task reference solution with its title and a disabled marker instead of a close button", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const lesson = await createShowcaseLesson(request, apiURL, {
      references: [
        [
          { title: "Reference A", file: await uniqueProject() },
          { title: "Reference B", file: await uniqueProject() },
        ],
        [],
      ],
    });
    await analyseReferences(request, apiURL, lesson);
    const ids = await referenceIds(request, apiURL, lesson);

    const showcase = await openShowcase(page, baseURL!, lesson);

    await expect(showcase.rows).toHaveCount(2);
    await expect(showcase.row(ids["Reference A"])).toContainText("Reference A");
    await expect(showcase.row(ids["Reference B"])).toContainText("Reference B");
    for (const id of [ids["Reference A"], ids["Reference B"]]) {
      await expect(showcase.closeButton(id)).toBeDisabled();
      await expect(showcase.closeButton(id)).toHaveText("𝓡");
    }
  });

  test("lists the initial solution of the task as the initial task solution", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const lesson = await createShowcaseLesson(request, apiURL);
    await analyseReferences(request, apiURL, lesson, 0, { initial: true });
    const ids = await referenceIds(request, apiURL, lesson);

    const showcase = await openShowcase(page, baseURL!, lesson);

    await showcase.expectIds([ids["initial"]]);
    await expect(showcase.row(ids["initial"])).toContainText(initialText);
    await expect(showcase.closeButton(ids["initial"])).toBeDisabled();
  });

  test("puts the reference solutions after the students, also for a student starred later", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const lesson = await createShowcaseLesson(request, apiURL, {
      references: [
        [
          { title: "Reference A", file: await uniqueProject() },
          { title: "Reference B", file: await uniqueProject() },
        ],
        [],
      ],
    });
    await analyseReferences(request, apiURL, lesson);
    const ids = await referenceIds(request, apiURL, lesson);
    const references = Object.values(ids).sort();
    const students = await prepareStudents(request, apiURL, lesson, 3, 2);

    const showcase = await openShowcase(page, baseURL!, lesson);

    await expect(showcase.rows).toHaveCount(4);
    let shown = await showcase.ids();
    expect(shown.slice(0, 2).sort()).toEqual(
      [students[0].id, students[1].id].sort(),
    );
    expect(shown.slice(2).sort()).toEqual(references);

    await star(request, apiURL, lesson, students[2]);
    await page.reload();
    await ShowcasePageModel.create(page);

    await expect(showcase.rows).toHaveCount(5);
    shown = await showcase.ids();
    expect(shown.slice(0, 3).sort()).toEqual(
      students.map((student) => student.id).sort(),
    );
    expect(shown.slice(3).sort()).toEqual(references);
  });

  test("places a student starred later after the students of the stored order", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const lesson = await createShowcaseLesson(request, apiURL);
    const [a, b, c] = await prepareStudents(request, apiURL, lesson, 3, 3);
    // b before a, and no entry for c
    await useAdminUser(page.context());
    await storeOrderBeforeLoad(
      page,
      orderValue(lesson.taskIds[0], { [a.id]: 1, [b.id]: 0 }),
    );
    await page.goto(`${baseURL}${showcasePath(lesson)}`);
    const showcase = await ShowcasePageModel.create(page);

    await showcase.expectIds([b.id, a.id, c.id]);
  });

  test("follows the stored order and ignores an id which is not in the lesson", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const lesson = await createShowcaseLesson(request, apiURL);
    const [a, b] = await prepareStudents(request, apiURL, lesson, 2, 2);
    await useAdminUser(page.context());
    await storeOrderBeforeLoad(
      page,
      orderValue(lesson.taskIds[0], {
        [b.id]: 0,
        [a.id]: 1,
        "STUDENT:99999": 2,
      }),
    );
    await page.goto(`${baseURL}${showcasePath(lesson)}`);
    const showcase = await ShowcasePageModel.create(page);

    await showcase.expectIds([b.id, a.id]);
    await expect(showcase.row("STUDENT:99999")).toHaveCount(0);
  });

  test("keeps the default order when the stored order is of another task", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const lesson = await createShowcaseLesson(request, apiURL);
    const students = await prepareStudents(request, apiURL, lesson, 3, 3);
    const showcase = await openShowcase(page, baseURL!, lesson);
    await expect(showcase.rows).toHaveCount(3);
    const defaultOrder = await showcase.ids();
    const reversed = Object.fromEntries(
      [...defaultOrder].reverse().map((id, index) => [id, index]),
    );

    await page.evaluate(
      (value) => localStorage.setItem("showcaseOrder", value),
      orderValue(99_999, reversed),
    );
    await page.reload();
    await ShowcasePageModel.create(page);

    await expect(showcase.rows).toHaveCount(students.length);
    await showcase.expectIds(defaultOrder);
  });

  test("lists the earlier starred version of a student whose latest version is not starred", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const lesson = await createShowcaseLesson(request, apiURL);
    const login = await loginStudent(request, apiURL, lesson);
    const first = await submitFile(
      apiURL,
      lesson,
      login,
      await uniqueProject(),
    );
    await waitForAnalyses(request, apiURL, lesson, [first]);
    await star(request, apiURL, lesson, first);
    const second = await submitFile(
      apiURL,
      lesson,
      login,
      await uniqueProject(),
    );
    await waitForAnalyses(request, apiURL, lesson, [second]);
    const firstId = await solutionIdOf(request, apiURL, lesson, first);
    const secondId = await solutionIdOf(request, apiURL, lesson, second);

    const showcase = await openShowcase(page, baseURL!, lesson);

    await showcase.expectIds([firstId]);
    await expect(showcase.row(secondId)).toHaveCount(0);
    const stored = await readAnalyses(request, apiURL, lesson);
    expect(
      stored.find((analysis) => analysis.solutionHash === second.hash)
        ?.isReferenceSolution,
    ).toBe(false);
  });

  test("lists a starred latest version once", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const lesson = await createShowcaseLesson(request, apiURL);
    const login = await loginStudent(request, apiURL, lesson);
    await submitFile(apiURL, lesson, login, await uniqueProject());
    const second = await submitFile(
      apiURL,
      lesson,
      login,
      await uniqueProject(),
    );
    await waitForAnalyses(request, apiURL, lesson, [second]);
    await star(request, apiURL, lesson, second);
    const secondId = await solutionIdOf(request, apiURL, lesson, second);

    const showcase = await openShowcase(page, baseURL!, lesson);

    await showcase.expectIds([secondId]);
  });

  test("does not list the rows of another task of the lesson", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const lesson = await createShowcaseLesson(request, apiURL);
    const [onFirst] = await prepareStudents(request, apiURL, lesson, 1, 1);
    const [onSecond] = await prepareStudents(
      request,
      apiURL,
      lesson,
      1,
      1,
      lesson.taskIds[1],
    );

    const showcase = await openShowcase(page, baseURL!, lesson);
    await showcase.expectIds([onFirst.id]);

    await page.goto(`${baseURL}${showcasePath(lesson, lesson.taskIds[1])}`);
    await ShowcasePageModel.create(page);
    await showcase.expectIds([onSecond.id]);
  });
});
