import { expect, test } from "../../helpers";
import { answerWith, jsonAnswer } from "../robustness/data-loading-helpers";
import { Lesson } from "./solve-submit-helpers";
import {
  createShowcaseLesson,
  openShowcase,
  prepareStudents,
  readAnalyses,
  referencePath,
  studentsPath,
} from "./showcase-selection-helpers";
import { toastsOf } from "./student-solution-view-helpers";

const isReferencePatch =
  (lesson: Lesson, studentId: number) =>
  (request: { method: () => string; url: () => string }): boolean =>
    request.method() === "PATCH" &&
    new URL(request.url()).pathname === referencePath(lesson, studentId);

test.describe("/class/{id}/session/{id}/task/{id}/showcase: the buttons", () => {
  test("removes a student from the showcase with the close button of the row and unstars the solution", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const lesson = await createShowcaseLesson(request, apiURL);
    const [a, b] = await prepareStudents(request, apiURL, lesson, 2, 2);
    const showcase = await openShowcase(page, baseURL!, lesson);
    await expect(showcase.rows).toHaveCount(2);
    const patched = page.waitForResponse((response) =>
      isReferencePatch(lesson, a.studentId)(response.request()),
    );

    await showcase.closeButton(a.id).click();

    const response = await patched;
    expect(response.status()).toBe(204);
    expect(response.request().postDataJSON()).toEqual({
      isReference: false,
      solutionHashes: [a.hash],
    });
    await showcase.expectIds([b.id]);
    await expect(showcase.row(b.id)).toHaveText(/^1\. /);
    await expect
      .poll(
        async () =>
          (await readAnalyses(request, apiURL, lesson)).find(
            (analysis) => analysis.solutionHash === a.hash,
          )?.isReferenceSolution,
      )
      .toBe(false);
  });

  test("leaves the row in the list and shows nothing when the unstar request fails, and removes it with the next try (known quirk?)", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const lesson = await createShowcaseLesson(request, apiURL);
    const [a, b] = await prepareStudents(request, apiURL, lesson, 2, 2);
    const showcase = await openShowcase(page, baseURL!, lesson);
    await expect(showcase.rows).toHaveCount(2);
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const before = await showcase.ids();
    const failed = await answerWith(
      page,
      "PATCH",
      referencePath(lesson, a.studentId),
      jsonAnswer(500),
      1,
    );

    await showcase.closeButton(a.id).click();

    await expect.poll(() => failed.seen()).toBe(1);
    // the rejected request is not handled by the page
    await expect.poll(() => errors).toEqual(["refused by the test"]);
    await showcase.expectIds(before);
    await expect(showcase.row(a.id)).toBeVisible();
    await expect(showcase.row(b.id)).toBeVisible();
    expect(await toastsOf(page).count()).toBe(0);

    await showcase.closeButton(a.id).click();

    await expect(showcase.row(a.id)).toHaveCount(0);
    await expect(showcase.row(b.id)).toBeVisible();
  });

  test("opens the results of the students of the task with the add button", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const lesson = await createShowcaseLesson(request, apiURL);
    await prepareStudents(request, apiURL, lesson, 1, 1);
    const showcase = await openShowcase(page, baseURL!, lesson);

    await showcase.addResultButton.click();

    await page.waitForURL(`**${studentsPath(lesson)}`);
    await expect(page.getByTestId("task-instance-progress-list")).toBeVisible();
  });

  test("opens the presentation with the ids of the rows in the order they are shown", async ({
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

    // the first click after a drop is swallowed by the list, so try again
    await expect(async () => {
      if (!page.url().includes("/present")) {
        await showcase.openShowcaseButton.click();
      }
      await page.waitForURL(/\/showcase\/present\?selected=/, {
        waitUntil: "commit",
        timeout: 2000,
      });
    }).toPass();
    const url = new URL(page.url());
    expect(url.pathname).toBe(
      `${studentsPath(lesson).replace(/\/student$/, "")}/showcase/present`,
    );
    expect(JSON.parse(url.searchParams.get("selected")!)).toEqual([z, x, y]);
  });

  test("opens the presentation with an empty list of ids when nothing is shown", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const lesson = await createShowcaseLesson(request, apiURL);
    const showcase = await openShowcase(page, baseURL!, lesson);
    await expect(showcase.rows).toHaveCount(0);

    await showcase.openShowcaseButton.click();

    await page.waitForURL(/\/showcase\/present\?selected=/);
    expect(new URL(page.url()).search).toBe("?selected=%5B%5D");
  });
});
