import { Page } from "@playwright/test";
import { expect, test } from "../../helpers";
import { useAdminUser } from "../../authentication-helpers";
import { routeBridgeApp } from "./embedded-app-bridge-helpers";
import { taskFilePath } from "./solve-load-helpers";
import { Lesson } from "./solve-submit-helpers";
import {
  analyseReferences,
  createShowcaseLesson,
  nameInText,
  prepareStudents,
  readAnalyses,
  referenceIds,
  ShowcasePageModel,
  showcasePath,
  uniqueProject,
} from "./showcase-selection-helpers";
import { getSolutionsControllerDownloadOneV0Url } from "@/api/collimator/generated/endpoints/solutions/solutions";

/** Opens the page with the stand-in for the app which shows the solution. */
const openWithApp = async (
  page: Page,
  baseURL: string,
  lesson: Lesson,
): Promise<{
  app: Awaited<ReturnType<typeof routeBridgeApp>>;
  showcase: ShowcasePageModel;
}> => {
  await useAdminUser(page.context());
  const app = await routeBridgeApp(page);
  await page.goto(`${baseURL}${showcasePath(lesson)}`);
  const showcase = await ShowcasePageModel.create(page);

  return { app, showcase };
};

/** Counts the GET requests which leave the page for a path. */
const countGets = (page: Page, path: string): { count: number } => {
  const counter = { count: 0 };
  page.on("request", (request) => {
    if (
      request.method() === "GET" &&
      new URL(request.url()).pathname === path
    ) {
      counter.count++;
    }
  });

  return counter;
};

const downloadPath = (lesson: Lesson, hash: string): string =>
  getSolutionsControllerDownloadOneV0Url(
    lesson.classId,
    lesson.sessionId,
    lesson.taskIds[0],
    hash,
  );

test.describe("/class/{id}/session/{id}/task/{id}/showcase: the preview", () => {
  test("shows the solution of a clicked row in the app and takes the help text away", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const lesson = await createShowcaseLesson(request, apiURL);
    const [a, b] = await prepareStudents(request, apiURL, lesson, 2, 2);
    const taskDownloads = countGets(page, taskFilePath(lesson.taskIds[0]));
    const solutionDownloads = countGets(page, downloadPath(lesson, a.hash));
    const { app, showcase } = await openWithApp(page, baseURL!, lesson);
    await expect(showcase.help).toBeVisible();
    await expect(page.locator("iframe")).toHaveCount(0);

    await showcase.select(a.id);

    await expect(showcase.help).toHaveCount(0);
    await expect(page.locator("iframe")).toHaveCount(1);
    await app.waitForRequests("loadSubmission", 1);
    expect(app.served.at(-1)).toContain("/scratch/show");
    expect(app.requests("loadSubmission")[0].submission).toContain(
      nameInText(a.text),
    );
    expect(app.requests("loadSubmission")[0].submission).not.toContain(
      nameInText(b.text),
    );
    await expect(showcase.row(b.id)).toHaveAttribute("aria-selected", "false");
    expect(taskDownloads.count).toBe(1);
    expect(solutionDownloads.count).toBe(1);
  });

  test("switches the preview to the solution of another clicked row", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const lesson = await createShowcaseLesson(request, apiURL);
    const [a, b] = await prepareStudents(request, apiURL, lesson, 2, 2);
    const secondDownloads = countGets(page, downloadPath(lesson, b.hash));
    const { app, showcase } = await openWithApp(page, baseURL!, lesson);
    await showcase.select(a.id);
    await app.waitForRequests("loadSubmission", 1);

    await showcase.select(b.id);

    await app.waitForRequests("loadSubmission", 2);
    expect(app.requests("loadSubmission")[1].submission).toContain(
      nameInText(b.text),
    );
    expect(app.requests("loadSubmission")[1].submission).not.toContain(
      nameInText(a.text),
    );
    await expect(showcase.row(a.id)).toHaveAttribute("aria-selected", "false");
    await expect(showcase.row(b.id)).toHaveAttribute("aria-selected", "true");
    expect(secondDownloads.count).toBe(1);
  });

  test("keeps a row selected and its solution shown when the row is clicked again", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const lesson = await createShowcaseLesson(request, apiURL);
    const [a] = await prepareStudents(request, apiURL, lesson, 1, 1);
    const { app, showcase } = await openWithApp(page, baseURL!, lesson);
    await showcase.select(a.id);
    await app.waitForRequests("loadSubmission", 1);

    await showcase.row(a.id).click();

    await expect(showcase.row(a.id)).toHaveAttribute("aria-selected", "true");
    await expect(showcase.help).toHaveCount(0);
    await expect(page.locator("iframe")).toHaveCount(1);
  });

  test("keeps the selected row selected and the preview as it was when the rows are moved", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const lesson = await createShowcaseLesson(request, apiURL);
    await prepareStudents(request, apiURL, lesson, 2, 2);
    const { app, showcase } = await openWithApp(page, baseURL!, lesson);
    await expect(showcase.rows).toHaveCount(2);
    const [a, b] = await showcase.ids();
    await showcase.select(b);
    await app.waitForRequests("loadSubmission", 1);
    const analyses = await readAnalyses(request, apiURL, lesson);
    const hashOfB = analyses.find((x) => x.solutionId === b)!.solutionHash;
    const downloads = countGets(page, downloadPath(lesson, hashOfB));

    await showcase.drag(a, b);

    await showcase.expectIds([b, a]);
    await expect(showcase.row(b)).toHaveAttribute("aria-selected", "true");
    await expect(showcase.row(a)).toHaveAttribute("aria-selected", "false");
    expect(app.requests("loadSubmission")).toHaveLength(1);
    expect(downloads.count).toBe(0);
  });

  test("shows the solution of a reference solution when its row is clicked", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const file = await uniqueProject();
    const lesson = await createShowcaseLesson(request, apiURL, {
      references: [[{ title: "Reference A", file }], []],
    });
    await analyseReferences(request, apiURL, lesson);
    const id = (await referenceIds(request, apiURL, lesson))["Reference A"];
    const hash = (await readAnalyses(request, apiURL, lesson)).find(
      (analysis) => analysis.solutionId === id,
    )!.solutionHash;
    const downloads = countGets(page, downloadPath(lesson, hash));
    const { app, showcase } = await openWithApp(page, baseURL!, lesson);

    await showcase.select(id);

    await app.waitForRequests("loadSubmission", 1);
    expect(app.requests("loadSubmission")[0].submission).toContain(
      nameInText(file.toString("utf-8")),
    );
    expect(downloads.count).toBe(1);
    await expect(showcase.help).toHaveCount(0);
  });

  test("does not select a row when its close button is clicked", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const lesson = await createShowcaseLesson(request, apiURL);
    const [a, b] = await prepareStudents(request, apiURL, lesson, 2, 2);
    const downloads = countGets(page, downloadPath(lesson, a.hash));
    const { app, showcase } = await openWithApp(page, baseURL!, lesson);
    await expect(showcase.rows).toHaveCount(2);

    await showcase.closeButton(a.id).click();

    await expect(showcase.rows).toHaveCount(1);
    await showcase.expectIds([b.id]);
    await expect(showcase.row(b.id)).toHaveAttribute("aria-selected", "false");
    await expect(showcase.help).toBeVisible();
    expect(app.requests("loadSubmission")).toHaveLength(0);
    expect(downloads.count).toBe(0);
  });

  test("keeps the solution of the selected row shown after the row is removed (known quirk?)", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const lesson = await createShowcaseLesson(request, apiURL);
    const [a, b] = await prepareStudents(request, apiURL, lesson, 2, 2);
    const { app, showcase } = await openWithApp(page, baseURL!, lesson);
    await showcase.select(a.id);
    await app.waitForRequests("loadSubmission", 1);

    await showcase.closeButton(a.id).click();

    await showcase.expectIds([b.id]);
    await expect(showcase.help).toHaveCount(0);
    await expect(page.locator("iframe")).toHaveCount(1);
    expect(app.requests("loadSubmission")).toHaveLength(1);
    expect(app.requests("loadSubmission")[0].submission).toContain(
      nameInText(a.text),
    );
  });
});
