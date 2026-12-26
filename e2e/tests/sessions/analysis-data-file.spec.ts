import { test } from "../../helpers";
import { useAdminUser } from "../../authentication-helpers";
import { routeBridgeApp } from "../task/embedded-app-bridge-helpers";
import { answerWith, jsonAnswer } from "../robustness/data-loading-helpers";
import {
  analysesPath,
  analysisWith,
  answerDownloads,
  expect,
  forgedLesson,
  freshId,
  listPath,
  mockWork,
  noSolutionText,
  openAs,
  solutionDto,
  statusOnTaskPage,
  studentPageOf,
} from "./analysis-data-helpers";

const genericError = "An error occurred while loading this content.";

test.describe("the file of a student's solution on the page of the student", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("downloads the file of the latest analysis only and loads it into the app, with the login", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await forgedLesson(page, request, apiURL);
    const studentId = freshId();
    await mockWork(page, lesson, {
      analyses: [
        analysisWith(lesson, {
          studentId,
          hash: "hash-old",
          tests: [true],
          isLatest: false,
        }),
        analysisWith(lesson, { studentId, hash: "hash-new", tests: [true] }),
      ],
    });
    const downloads = await answerDownloads(page, lesson, {
      "hash-old": "the old file",
      "hash-new": "the new file",
    });
    const app = await routeBridgeApp(page);

    await openAs(page, baseURL!, studentPageOf(lesson, studentId));

    await app.waitForRequests("loadSubmission", 1);
    await expect(page.locator("iframe")).toHaveCount(1);
    expect(app.requests("loadSubmission")[0].submission).toBe("the new file");
    expect(downloads.map((download) => download.hash)).toEqual(["hash-new"]);
    expect(downloads[0].authorization).toMatch(/^Bearer \S+/);
  });

  test("says that there is no solution and downloads nothing for a student without an analysis", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await forgedLesson(page, request, apiURL);
    await mockWork(page, lesson);
    const downloads = await answerDownloads(page, lesson, {});
    const app = await routeBridgeApp(page);

    await openAs(page, baseURL!, studentPageOf(lesson, freshId()));

    await expect(page.getByText(noSolutionText)).toBeVisible();
    await expect(page.locator("iframe")).toHaveCount(0);
    expect(downloads).toEqual([]);
    expect(app.served).toEqual([]);
  });

  test("shows the error in place of the app when the file cannot be downloaded", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await forgedLesson(page, request, apiURL);
    const studentId = freshId();
    await mockWork(page, lesson, {
      analyses: [
        analysisWith(lesson, { studentId, hash: "hash-gone", tests: [true] }),
      ],
    });
    await answerDownloads(page, lesson, { "hash-gone": 404 });
    const app = await routeBridgeApp(page);

    await openAs(page, baseURL!, studentPageOf(lesson, studentId));

    await expect(page.getByText(genericError)).toBeVisible();
    await expect(page.locator("iframe")).toHaveCount(0);
    expect(app.served).toEqual([]);
  });

  test("opens the same file in the dialog of the expand button", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await forgedLesson(page, request, apiURL);
    const studentId = freshId();
    await mockWork(page, lesson, {
      analyses: [
        analysisWith(lesson, { studentId, hash: "hash-big", tests: [true] }),
      ],
    });
    const downloads = await answerDownloads(page, lesson, {
      "hash-big": "the file to enlarge",
    });
    const app = await routeBridgeApp(page);
    await openAs(page, baseURL!, studentPageOf(lesson, studentId));
    await app.waitForRequests("loadSubmission", 1);

    await page.locator("iframe").locator("xpath=../../button").click();

    const dialog = page.getByTestId("task-modal");
    await expect(dialog.getByRole("heading")).toHaveText("View solution");
    await app.waitForRequests("loadSubmission", 2);
    expect(
      app.requests("loadSubmission").map((load) => load.submission),
    ).toEqual(["the file to enlarge", "the file to enlarge"]);
    expect(new Set(downloads.map((download) => download.hash))).toEqual(
      new Set(["hash-big"]),
    );
  });
});

test.describe("an answer with analyses which cannot be read", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("shows the error on the page of a student when the syntax tree of an analysis is not JSON", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await forgedLesson(page, request, apiURL);
    const studentId = freshId();
    await mockWork(page, lesson, {
      analyses: [
        {
          ...analysisWith(lesson, { studentId, hash: "broken", tests: [true] }),
          genericAst: "not json",
        },
      ],
    });
    const downloads = await answerDownloads(page, lesson, { broken: "file" });

    await openAs(page, baseURL!, studentPageOf(lesson, studentId));

    await expect(page.getByText(genericError)).toBeVisible();
    await expect(page.getByText(noSolutionText)).toHaveCount(0);
    expect(downloads).toEqual([]);
  });

  test("shows no row for the student of an analysis whose syntax tree is not JSON and no message on the list of the task (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await forgedLesson(page, request, apiURL);
    const broken = freshId();
    const other = freshId();
    await mockWork(page, lesson, {
      analyses: [
        {
          ...analysisWith(lesson, {
            studentId: broken,
            hash: "broken",
            tests: [true],
          }),
          genericAst: "not json",
        },
      ],
      solutions: [solutionDto({ lesson, studentId: other, tests: [true] })],
    });

    await openAs(page, baseURL!, listPath(lesson));

    await expect(statusOnTaskPage(page, other)).toHaveText("Complete");
    await expect(
      page.getByTestId("task-instance-progress-list").locator("tbody tr"),
    ).toHaveCount(1);
    await expect(page.getByText(genericError)).toHaveCount(0);
  });

  test("fails the page of a student when the analyses cannot be loaded", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await forgedLesson(page, request, apiURL);
    await answerWith(page, "GET", analysesPath(lesson), jsonAnswer(500));
    const downloads = await answerDownloads(page, lesson, {});

    await openAs(page, baseURL!, studentPageOf(lesson, freshId()));

    await expect(page.getByText(genericError)).toBeVisible();
    await expect(page.getByText(noSolutionText)).toHaveCount(0);
    expect(downloads).toEqual([]);
  });
});
