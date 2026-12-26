import { expect, test } from "../../helpers";
import {
  closeStudents,
  getLesson,
  joinAsStudent,
  pushFromApp,
  setStub,
  submitAndWait,
} from "./solve-submit-helpers";
import { chooseFrench } from "./solve-load-helpers";
import {
  analysesOf,
  getSharedStudent,
  loadErrorText,
  noSolutionText,
  openViewer,
  openViewerWithRealApp,
  storedText,
  storeStudent,
  submitAgain,
  submitAsNewStudent,
  taskText,
  toastsOf,
  uniqueSolution,
  waitForLatestAnalysis,
} from "./student-solution-view-helpers";
import { rewriteTask } from "./task-view-helpers";
import { readyForNextSubmit } from "./submission-list-helpers";

test.describe("the solution of a student on the page of the teacher", () => {
  test.afterEach(async () => {
    await closeStudents();
  });

  test("loads the stored solution of the student into the app in the language of the page", async ({
    browser,
    baseURL,
    apiURL,
    request,
    page,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const student = await getSharedStudent(
      browser,
      request,
      apiURL,
      lesson,
      testInfo,
    );

    const app = await openViewer(page, baseURL!, lesson, student.studentId);

    await app.waitForRequests("loadSubmission", 1);
    await expect(page.locator("iframe")).toHaveCount(1);
    expect(app.documents()).toHaveLength(1);
    expect(app.served.map((url) => new URL(url).pathname)).toEqual([
      "/scratch/show",
    ]);
    const [load] = app.requests("loadSubmission");
    expect(load.submission).toBe(student.text);
    expect(load.language).toBe("en");
    expect(app.requests("loadSubmission")).toHaveLength(1);
  });

  test("gives the app the file of the task as the task", async ({
    browser,
    baseURL,
    apiURL,
    request,
    page,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const student = await getSharedStudent(
      browser,
      request,
      apiURL,
      lesson,
      testInfo,
    );
    const expected = await taskText(request, apiURL, lesson.taskIds[0]);

    const app = await openViewer(page, baseURL!, lesson, student.studentId);

    await app.waitForRequests("loadSubmission", 1);
    const [load] = app.requests("loadSubmission");
    expect(load.task).toBe(expected);
    expect(load.task).not.toBe(student.text);
  });

  test("shows only the latest of several submissions", async ({
    browser,
    baseURL,
    apiURL,
    request,
    page,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const first = await submitAsNewStudent(
      browser,
      lesson,
      await uniqueSolution("first"),
    );
    const second = await submitAgain(
      first.page,
      lesson,
      await uniqueSolution("second"),
    );
    expect(second.hash).not.toBe(first.hash);
    await waitForLatestAnalysis(
      request,
      apiURL,
      lesson,
      first.studentId,
      second.hash,
    );
    const firstText = await storedText(request, apiURL, lesson, first.hash);
    const secondText = await storedText(request, apiURL, lesson, second.hash);
    expect(firstText).not.toBe(secondText);

    const app = await openViewer(page, baseURL!, lesson, first.studentId);

    await app.waitForRequests("loadSubmission", 1);
    expect(
      app.requests("loadSubmission").map((load) => load.submission),
    ).toEqual([secondText]);
  });

  test("shows work which the app reported but the student never submitted", async ({
    browser,
    baseURL,
    apiURL,
    request,
    page,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const student = await joinAsStudent(browser, lesson, { stub: true });
    const first = (await uniqueSolution("submitted")).toString("utf-8");
    const work = (await uniqueSolution("work in progress")).toString("utf-8");
    await setStub(student, { content: first });
    const submitted = await (await submitAndWait(student, lesson)).json();
    const studentId = submitted.studentId as number;
    await waitForLatestAnalysis(
      request,
      apiURL,
      lesson,
      studentId,
      submitted.solution.hash,
    );
    const submittedText = await storedText(
      request,
      apiURL,
      lesson,
      submitted.solution.hash,
    );

    await pushFromApp(student, { method: "postSolutionRun", content: work });

    let latest = submitted.solution.hash as string;
    await expect(async () => {
      const own = (await analysesOf(request, apiURL, lesson)).find(
        (analysis) => analysis.studentId === studentId && analysis.isLatest,
      );
      expect(own?.solutionHash).toBeDefined();
      expect(own?.solutionHash).not.toBe(submitted.solution.hash);
      latest = own!.solutionHash;
    }, "the backend did not analyse the work in progress").toPass({
      timeout: 30_000,
    });
    const workText = await storedText(request, apiURL, lesson, latest);
    expect(workText).not.toBe(submittedText);

    const app = await openViewer(page, baseURL!, lesson, studentId);

    await app.waitForRequests("loadSubmission", 1);
    expect(
      app.requests("loadSubmission").map((load) => load.submission),
    ).toEqual([workText]);
  });

  test("shows each student their own work and not the work of another student", async ({
    browser,
    baseURL,
    apiURL,
    request,
    page,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const one = await storeStudent(browser, request, apiURL, lesson);
    const two = await storeStudent(browser, request, apiURL, lesson);
    expect(one.studentId).not.toBe(two.studentId);
    expect(one.text).not.toBe(two.text);

    const app = await openViewer(page, baseURL!, lesson, one.studentId);
    await app.waitForRequests("loadSubmission", 1);
    expect(
      app.requests("loadSubmission").map((load) => load.submission),
    ).toEqual([one.text]);

    await page.goto(
      `${baseURL}/class/${lesson.classId}/session/${lesson.sessionId}/task/${lesson.taskIds[0]}/student/${two.studentId}`,
    );
    await app.waitForRequests("loadSubmission", 2);
    expect(
      app.requests("loadSubmission").map((load) => load.submission),
    ).toEqual([one.text, two.text]);
  });

  test("shows no solution although the student submitted a file which cannot be analysed (known quirk)", async ({
    browser,
    baseURL,
    apiURL,
    request,
    page,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const broken = await joinAsStudent(browser, lesson, { stub: true });
    await setStub(broken, { content: "not a project at all" });
    const upload = await (await submitAndWait(broken, lesson)).json();
    expect(upload.solution.hash).toBeTruthy();
    // a student who comes after, with a real file, is analysed after it
    const control = await storeStudent(browser, request, apiURL, lesson);
    expect(control.studentId).not.toBe(upload.studentId);

    const app = await openViewer(page, baseURL!, lesson, upload.studentId);

    await expect(page.getByText(noSolutionText)).toBeVisible();
    expect(
      (await analysesOf(request, apiURL, lesson)).some(
        (analysis) => analysis.studentId === upload.studentId,
      ),
    ).toBe(false);
    await expect(page.locator("iframe")).toHaveCount(0);
    expect(app.served).toEqual([]);
  });

  test("reloads the solution into the app which is running when the language changes", async ({
    browser,
    baseURL,
    apiURL,
    request,
    page,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const student = await getSharedStudent(
      browser,
      request,
      apiURL,
      lesson,
      testInfo,
    );
    const app = await openViewer(page, baseURL!, lesson, student.studentId);
    await app.waitForRequests("loadSubmission", 1);

    await chooseFrench(page);

    await app.waitForRequests("loadSubmission", 2);
    expect(app.documents()).toHaveLength(1);
    expect(app.requests("loadSubmission").map((load) => load.language)).toEqual(
      ["en", "fr"],
    );
    expect(
      app.requests("loadSubmission").map((load) => load.submission),
    ).toEqual([student.text, student.text]);
  });

  test("starts the app in the language of the page", async ({
    browser,
    baseURL,
    apiURL,
    request,
    page,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const student = await getSharedStudent(
      browser,
      request,
      apiURL,
      lesson,
      testInfo,
    );
    await openViewer(page, baseURL!, lesson, student.studentId);
    await expect(page.locator("iframe")).toHaveCount(1);
    await chooseFrench(page);

    const app = await openViewer(page, baseURL!, lesson, student.studentId);

    await app.waitForRequests("loadSubmission", 1);
    expect(app.requests("loadSubmission").map((load) => load.language)).toEqual(
      ["fr"],
    );
  });

  test("shows a newer submission when the window gets the focus again", async ({
    browser,
    baseURL,
    apiURL,
    request,
    page,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const first = await submitAsNewStudent(
      browser,
      lesson,
      await uniqueSolution("seen first"),
    );
    await waitForLatestAnalysis(
      request,
      apiURL,
      lesson,
      first.studentId,
      first.hash,
    );
    const firstText = await storedText(request, apiURL, lesson, first.hash);
    const app = await openViewer(page, baseURL!, lesson, first.studentId);
    await app.waitForRequests("loadSubmission", 1);

    await readyForNextSubmit(first.page);
    const second = await submitAgain(
      first.page,
      lesson,
      await uniqueSolution("seen later"),
    );
    await waitForLatestAnalysis(
      request,
      apiURL,
      lesson,
      first.studentId,
      second.hash,
    );
    const secondText = await storedText(request, apiURL, lesson, second.hash);
    expect(secondText).not.toBe(firstText);
    // the data library asks again at most once in a few seconds
    await expect(async () => {
      await page.evaluate(() => window.dispatchEvent(new Event("focus")));
      expect(app.requests("loadSubmission").length).toBeGreaterThanOrEqual(2);
    }, "the page did not show the newer submission").toPass({
      intervals: [500, 1000],
      timeout: 25_000,
    });

    // the new file replaces the app: while it downloads, the box shows its
    // spinner, so the new solution goes into a new document of the app
    expect(app.documents()).toHaveLength(2);
    expect(
      app.requests("loadSubmission", 0).map((load) => load.submission),
    ).toEqual([firstText]);
    expect(
      app.requests("loadSubmission", 1).map((load) => load.submission),
    ).toEqual([secondText]);
  });

  test("reports a task type which has no app instead of mounting one", async ({
    browser,
    baseURL,
    apiURL,
    request,
    page,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const student = await getSharedStudent(
      browser,
      request,
      apiURL,
      lesson,
      testInfo,
    );
    await rewriteTask(page, lesson.taskIds[0], (body) => {
      body.type = "OTHER";
    });

    const app = await openViewer(page, baseURL!, lesson, student.studentId);

    await expect(
      page.getByText(
        `The unsupported application type OTHER was selected (Task id ${lesson.taskIds[0]}). Please report this issue.`,
      ),
    ).toBeVisible();
    await expect(page.locator("iframe")).toHaveCount(0);
    await expect(page.getByText(loadErrorText)).toHaveCount(0);
    expect(app.served).toEqual([]);
  });

  test("tells the teacher when the app refuses the solution", async ({
    browser,
    baseURL,
    apiURL,
    request,
    page,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const student = await getSharedStudent(
      browser,
      request,
      apiURL,
      lesson,
      testInfo,
    );

    const app = await openViewer(page, baseURL!, lesson, student.studentId, {
      before: (stub) => stub.behave("loadSubmission", "error"),
    });

    await app.waitForRequests("loadSubmission", 1);
    await expect(
      toastsOf(page).filter({
        hasText: "Cannot load submission: the app refused loadSubmission",
      }),
    ).toHaveCount(1);
    await expect(page.locator("iframe")).toHaveCount(1);
  });

  test("shows the stored file in the real app without an error", async ({
    browser,
    baseURL,
    apiURL,
    request,
    page,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const student = await getSharedStudent(
      browser,
      request,
      apiURL,
      lesson,
      testInfo,
    );

    await openViewerWithRealApp(page, baseURL!, lesson, student.studentId);

    const frame = page.frameLocator("iframe");
    await expect(page.locator("iframe")).toHaveCount(1);
    // the app draws the blocks of the project, among them the assertion
    await expect(frame.locator(".blocklyBlockCanvas").first()).toBeAttached({
      timeout: 60_000,
    });
    await expect(frame.locator("body")).toContainText(student.name, {
      timeout: 60_000,
    });
    await expect(toastsOf(page)).toHaveCount(0);
    expect(page.url()).toContain(`/student/${student.studentId}`);
  });
});
