import { expect, test } from "../../helpers";
import { useAdminUser } from "../../authentication-helpers";
import {
  analyseReferences,
  createShowcaseLesson,
  instructionsText,
  openShowcase,
  prepareStudents,
  showcasePath,
  ShowcasePageModel,
  storeOrderBeforeLoad,
  uniqueProject,
} from "./showcase-selection-helpers";

const referenceTask = async (
  request: Parameters<typeof createShowcaseLesson>[0],
  apiURL: string,
): ReturnType<typeof createShowcaseLesson> =>
  createShowcaseLesson(request, apiURL, {
    references: [
      [
        { title: "Reference A", file: await uniqueProject() },
        { title: "Reference B", file: await uniqueProject() },
      ],
      [],
    ],
  });

test.describe("/class/{id}/session/{id}/task/{id}/showcase: the order", () => {
  test("moves a row to another place, renumbers the rows and stores the order", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const lesson = await createShowcaseLesson(request, apiURL);
    await prepareStudents(request, apiURL, lesson, 3, 3);
    const showcase = await openShowcase(page, baseURL!, lesson);
    await expect(showcase.rows).toHaveCount(3);
    const [x, y, z] = await showcase.ids();

    await showcase.drag(z, x);

    await showcase.expectIds([z, x, y]);
    for (const [index, row] of (await showcase.rows.all()).entries()) {
      await expect(row).toHaveText(new RegExp(`^${index + 1}\\. `));
    }
    await expect
      .poll(() => showcase.stored(lesson.taskIds[0]))
      .toEqual({ [z]: 0, [x]: 1, [y]: 2 });
  });

  test("keeps the dragged order after the page is loaded again", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const lesson = await createShowcaseLesson(request, apiURL);
    await prepareStudents(request, apiURL, lesson, 3, 3);
    const showcase = await openShowcase(page, baseURL!, lesson);
    await expect(showcase.rows).toHaveCount(3);
    const [x, y, z] = await showcase.ids();
    await showcase.drag(z, x);
    await showcase.expectIds([z, x, y]);

    await page.reload();
    await ShowcasePageModel.create(page);

    await showcase.expectIds([z, x, y]);
  });

  test("keeps a reference solution moved above the students at the small index it was dropped on", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const lesson = await referenceTask(request, apiURL);
    await analyseReferences(request, apiURL, lesson);
    await prepareStudents(request, apiURL, lesson, 2, 2);
    const showcase = await openShowcase(page, baseURL!, lesson);
    await expect(showcase.rows).toHaveCount(4);
    const [s1, s2, r1, r2] = await showcase.ids();

    await showcase.drag(r1, s1);

    await showcase.expectIds([r1, s1, s2, r2]);
    await expect
      .poll(() => showcase.stored(lesson.taskIds[0]))
      .toEqual({ [r1]: 0, [s1]: 1, [s2]: 2, [r2]: Number.MAX_SAFE_INTEGER });
    await page.reload();
    await ShowcasePageModel.create(page);
    await showcase.expectIds([r1, s1, s2, r2]);
  });

  test("stores the reference solutions which stay at the end counted back from the largest safe integer", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const lesson = await referenceTask(request, apiURL);
    await analyseReferences(request, apiURL, lesson);
    await prepareStudents(request, apiURL, lesson, 2, 2);
    const showcase = await openShowcase(page, baseURL!, lesson);
    await expect(showcase.rows).toHaveCount(4);
    const [s1, s2, r1, r2] = await showcase.ids();

    await showcase.drag(s2, s1);

    await showcase.expectIds([s2, s1, r1, r2]);
    await expect
      .poll(() => showcase.stored(lesson.taskIds[0]))
      .toEqual({
        [s2]: 0,
        [s1]: 1,
        [r1]: Number.MAX_SAFE_INTEGER - 1,
        [r2]: Number.MAX_SAFE_INTEGER,
      });
  });

  test("orders a list of reference solutions only, and keeps its order after the page is loaded again", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const lesson = await referenceTask(request, apiURL);
    await analyseReferences(request, apiURL, lesson);
    const showcase = await openShowcase(page, baseURL!, lesson);
    await expect(showcase.rows).toHaveCount(2);
    const [r1, r2] = await showcase.ids();

    await showcase.drag(r2, r1);

    await showcase.expectIds([r2, r1]);
    await page.reload();
    await ShowcasePageModel.create(page);
    await showcase.expectIds([r2, r1]);
  });

  test("stores the indexes of a list of reference solutions only above the largest safe integer (known quirk?)", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const lesson = await referenceTask(request, apiURL);
    await analyseReferences(request, apiURL, lesson);
    const showcase = await openShowcase(page, baseURL!, lesson);
    await expect(showcase.rows).toHaveCount(2);
    const [r1, r2] = await showcase.ids();

    await showcase.drag(r2, r1);

    await showcase.expectIds([r2, r1]);
    const stored = await showcase.stored(lesson.taskIds[0]);
    // the first one is the largest safe integer, the second one is not safe
    expect(stored).toEqual({
      [r2]: Number.MAX_SAFE_INTEGER,
      [r1]: Number.MAX_SAFE_INTEGER + 1,
    });
    expect(Number.isSafeInteger(stored![r1])).toBe(false);
  });

  test("keeps the order of each task apart", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const lesson = await createShowcaseLesson(request, apiURL);
    await prepareStudents(request, apiURL, lesson, 2, 2);
    await prepareStudents(request, apiURL, lesson, 2, 2, lesson.taskIds[1]);
    const first = await openShowcase(page, baseURL!, lesson);
    await expect(first.rows).toHaveCount(2);
    const [a1, a2] = await first.ids();
    await first.drag(a2, a1);
    await first.expectIds([a2, a1]);

    const second = await openShowcase(
      page,
      baseURL!,
      lesson,
      lesson.taskIds[1],
    );
    await expect(second.rows).toHaveCount(2);
    const [b1, b2] = await second.ids();
    expect(await second.stored(lesson.taskIds[1])).toBeUndefined();

    await second.drag(b2, b1);

    await second.expectIds([b2, b1]);
    await expect
      .poll(() => second.stored(lesson.taskIds[1]))
      .toEqual({ [b2]: 0, [b1]: 1 });
    expect(await second.stored(lesson.taskIds[0])).toEqual({
      [a2]: 0,
      [a1]: 1,
    });
    const value = (await second.storedValue()) as {
      orderIndexByTaskAndSolutionId: Record<string, unknown>;
    };
    expect(Object.keys(value.orderIndexByTaskAndSolutionId).sort()).toEqual(
      lesson.taskIds.map(String).sort(),
    );
  });

  test("shows the error page of the application instead of the showcase when the stored order cannot be read (known quirk?)", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const lesson = await createShowcaseLesson(request, apiURL);
    await prepareStudents(request, apiURL, lesson, 1, 1);
    await useAdminUser(page.context());
    await storeOrderBeforeLoad(page, "{");
    await page.goto(`${baseURL}${showcasePath(lesson)}`);

    await expect(
      page.getByText("Application error: a client-side exception has occurred"),
    ).toBeVisible();
    await expect(page.getByText(instructionsText)).toHaveCount(0);
  });
});
