import { expect, test } from "../../helpers";
import {
  closeJoiners,
  closeStudents,
  createStoredClass,
  createStoredLesson,
  holdAnswer,
  joinAsStudent,
  makeLesson,
  openJoinLink,
  sessionPath,
  unique,
} from "./buttons-and-feedback-helpers";

const anonymousLoginPath = "/api/v0/authentication/login/student/anonymous";

test.describe("the join button of an anonymous lesson", () => {
  test.afterEach(async () => {
    await closeStudents();
    await closeJoiners();
  });

  test("sends the student to the first task of the lesson", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await makeLesson(browser, baseURL!, request, apiURL, {
      tasks: 2,
    });

    const page = await joinAsStudent(browser, lesson, { waitForApp: false });

    expect(new URL(page.url()).pathname).toBe(
      `/class/${lesson.classId}/session/${lesson.sessionId}/task/${lesson.taskIds[0]}/solve`,
    );
  });

  test("is disabled for a lesson without tasks", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const classId = await createStoredClass(
      request,
      apiURL,
      unique("empty lesson class"),
    );
    const { sessionId } = await createStoredLesson(request, apiURL, {
      classId,
      title: unique("empty lesson"),
      taskIds: [],
      isAnonymous: true,
    });
    const taskLessonLink = (
      await makeLesson(browser, baseURL!, request, apiURL)
    ).link;
    const link = taskLessonLink.replace(
      /\/class\/\d+\/session\/\d+/,
      `/class/${classId}/session/${sessionId}`,
    );

    const page = await openJoinLink(browser, link);

    const join = page.getByTestId("join-session-button");
    await expect(join).toBeVisible();
    await expect(join).toBeDisabled();
    await expect(join).toContainText("Join Lesson");
  });

  test("shows a spinner instead of the lesson while the lesson loads", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await makeLesson(browser, baseURL!, request, apiURL);
    let held: Awaited<ReturnType<typeof holdAnswer>> | undefined;

    const page = await openJoinLink(browser, lesson.link, async (student) => {
      held = await holdAnswer(
        student,
        "GET",
        sessionPath(lesson.classId, lesson.sessionId),
      );
    });

    await expect(page.getByRole("progressbar")).toBeVisible();
    await expect(page.getByTestId("join-session-button")).toHaveCount(0);

    held!.release();

    await expect(page.getByTestId("join-session-button")).toBeVisible();
    await expect(page.getByRole("progressbar")).toHaveCount(0);
  });

  test("draws neither the lesson, nor the waiting text, nor a spinner while the anonymous sign-in is pending", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await makeLesson(browser, baseURL!, request, apiURL);
    let held: Awaited<ReturnType<typeof holdAnswer>> | undefined;

    const page = await openJoinLink(browser, lesson.link, async (student) => {
      held = await holdAnswer(student, "POST", anonymousLoginPath);
    });

    // the page has asked for the sign-in and knows that the lesson is anonymous
    await expect.poll(() => held!.seen()).toBe(1);
    await expect(page.getByRole("progressbar")).toHaveCount(0);
    await expect(page.getByTestId("join-session-button")).toHaveCount(0);
    await expect(page.getByText(/Waiting for the teacher/)).toHaveCount(0);

    held!.release();

    await expect(page.getByTestId("join-session-button")).toBeVisible();
  });
});
