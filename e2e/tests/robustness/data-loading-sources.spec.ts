/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { classList, progressList } from "../../selectors";
import { ClassFormPageModel } from "../classes/class-form-page-model";
import {
  createStoredClass,
  createStoredLesson,
} from "../sessions/session-form-fields-helpers";
import { createStoredTask, unique } from "../task/task-list-helpers";
import {
  answerWith,
  classesPath,
  classPath,
  connectivityMessages,
  connectivityText,
  countRequests,
  expectNone,
  freezeClock,
  genericMessages,
  holdAnswer,
  jsonAnswer,
  jumpSeconds,
  passSeconds,
  routeRealClasses,
  sessionPath,
  spinner,
  tick,
  watchConsole,
} from "./data-loading-helpers";

const progressPath = (classId: number, sessionId: number) =>
  `/class/${classId}/session/${sessionId}/progress`;

test.describe("the progress page, which needs the class and the lesson", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  /** A class with a lesson of one task, all stored through the API. */
  const storedLesson = async (
    request: Parameters<typeof createStoredClass>[0],
    apiURL: string,
  ) => {
    const classId = await createStoredClass(
      request,
      apiURL,
      unique("progress class"),
    );
    const taskId = await createStoredTask(request, apiURL, {
      title: unique("progress task"),
      description: "A stored description.",
    });
    const lesson = await createStoredLesson(request, apiURL, {
      classId,
      title: unique("progress lesson"),
      taskIds: [taskId],
    });

    return { classId, sessionId: lesson.sessionId, taskId };
  };

  test("shows the table when both are loaded", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { classId, sessionId } = await storedLesson(request, apiURL);

    await page.goto(`${baseURL}${progressPath(classId, sessionId)}`);

    await expect(page.locator(progressList)).toBeVisible();
    await expectNone(genericMessages(page));
    await expect(spinner(page)).toHaveCount(0);
  });

  test("shows the message of the class and no table although the lesson loaded", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { classId, sessionId } = await storedLesson(request, apiURL);
    await answerWith(page, "GET", classPath(classId), jsonAnswer(500));
    const lessons = countRequests(page, "GET", sessionPath(classId, sessionId));

    await page.goto(`${baseURL}${progressPath(classId, sessionId)}`);

    await expect(genericMessages(page)).toHaveCount(1);
    await expect.poll(() => lessons.count()).toBe(1);
    await expect(page.locator(progressList)).toHaveCount(0);
    await expect(spinner(page)).toHaveCount(0);
  });

  test("shows the message of the lesson, the second source, and no table although the class loaded", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { classId, sessionId } = await storedLesson(request, apiURL);
    await answerWith(
      page,
      "GET",
      sessionPath(classId, sessionId),
      jsonAnswer(500),
    );
    const classes = countRequests(page, "GET", classPath(classId));

    await page.goto(`${baseURL}${progressPath(classId, sessionId)}`);

    await expect(genericMessages(page)).toHaveCount(1);
    await expect.poll(() => classes.count()).toBe(1);
    await expect(page.locator(progressList)).toHaveCount(0);
    await expect(spinner(page)).toHaveCount(0);
  });

  test("shows one connectivity message for each source which cannot be reached", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { classId, sessionId } = await storedLesson(request, apiURL);
    await answerWith(page, "GET", classPath(classId), "abort");
    await answerWith(page, "GET", sessionPath(classId, sessionId), "abort");

    await page.goto(`${baseURL}${progressPath(classId, sessionId)}`);

    await expect(connectivityMessages(page)).toHaveCount(2);
    await expectNone(genericMessages(page));
    await expect(page.locator(progressList)).toHaveCount(0);
  });

  test("shows the message of a failed source while the other is still loading, and no spinner", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { classId, sessionId } = await storedLesson(request, apiURL);
    await answerWith(page, "GET", classPath(classId), jsonAnswer(500));
    const held = await holdAnswer(page, "GET", sessionPath(classId, sessionId));

    await page.goto(`${baseURL}${progressPath(classId, sessionId)}`);

    await expect(genericMessages(page)).toHaveCount(1);
    await expect.poll(() => held.seen()).toBe(1);
    await expect(spinner(page)).toHaveCount(0);
    await expect(page.locator(progressList)).toHaveCount(0);

    held.release();

    await expect(genericMessages(page)).toHaveCount(1);
    await expect(page.locator(progressList)).toHaveCount(0);
  });

  test("shows the spinner and no table while one of the sources is outstanding", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { classId, sessionId } = await storedLesson(request, apiURL);
    const held = await holdAnswer(page, "GET", sessionPath(classId, sessionId));

    await page.goto(`${baseURL}${progressPath(classId, sessionId)}`);

    await expect(spinner(page)).toBeVisible();
    await expect(page.locator(progressList)).toHaveCount(0);
    await expectNone(genericMessages(page));

    held.release();

    await expect(page.locator(progressList)).toBeVisible();
    await expect(spinner(page)).toHaveCount(0);
  });

  test("shows the general message and no table when the answer for the lesson has no content", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { classId, sessionId } = await storedLesson(request, apiURL);
    const logs = watchConsole(page);
    await answerWith(page, "GET", sessionPath(classId, sessionId), {
      status: 204,
    });

    await page.goto(`${baseURL}${progressPath(classId, sessionId)}`);

    // the request layer returns nothing, the conversion of the lesson fails
    await expect(genericMessages(page)).toHaveCount(1);
    await expect(page.locator(progressList)).toHaveCount(0);
    await expect(spinner(page)).toHaveCount(0);
    expect(
      logs.lines.some(
        (line) =>
          line.type === "error" &&
          line.text.startsWith("[ErrorMessage] TypeError"),
      ),
    ).toBe(true);
  });
});

test.describe("a list which fails after it was shown", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("keeps the rows, shows no message and logs the failure when a refresh fails", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const classId = await createStoredClass(
      request,
      apiURL,
      unique("kept class"),
    );
    const logs = watchConsole(page);
    await page.clock.install();
    await routeRealClasses(page, (item) => item.id === classId);
    await page.goto(`${baseURL}/class`);
    await expect(page.getByTestId(`class-${classId}-name`)).toBeVisible();
    await freezeClock(page);
    await passSeconds(page, 6);
    const failing = await answerWith(page, "GET", classesPath, jsonAnswer(500));

    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await tick(page);

    await expect.poll(() => failing.seen()).toBe(1);
    await expect
      .poll(() =>
        logs.lines.some(
          (line) =>
            line.type === "error" &&
            line.text.startsWith("[MultiSwrContent] Failed to load:"),
        ),
      )
      .toBe(true);
    await expect(page.getByTestId(`class-${classId}-name`)).toBeVisible();
    await expectNone(genericMessages(page));
    await expectNone(connectivityMessages(page));
  });
});

test.describe("a list which failed", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  /** The class list answers the first request with 500, then with the real list. */
  const openFailingOnce = async (
    page: Parameters<typeof freezeClock>[0],
    baseURL: string,
    classId: number,
  ) => {
    await page.clock.install();
    await routeRealClasses(page, (item) => item.id === classId);
    const failing = await answerWith(
      page,
      "GET",
      classesPath,
      jsonAnswer(500),
      1,
    );
    await page.goto(`${baseURL}/class`);
    await expect(genericMessages(page)).toHaveCount(1);

    return failing;
  };

  test("asks again by itself and replaces the message with the list", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const classId = await createStoredClass(
      request,
      apiURL,
      unique("retried class"),
    );
    const failing = await openFailingOnce(page, baseURL!, classId);
    await freezeClock(page);
    await passSeconds(page, 4);
    expect(failing.seen()).toBe(1);

    // the retry is due after 5 to 10 seconds
    await passSeconds(page, 7);

    await expect(page.getByTestId(`class-${classId}-name`)).toBeVisible();
    await expect(genericMessages(page)).toHaveCount(0);
    expect(failing.seen()).toBe(2);
  });

  test("asks again when the window gets the focus", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const classId = await createStoredClass(
      request,
      apiURL,
      unique("focused class"),
    );
    await openFailingOnce(page, baseURL!, classId);
    await freezeClock(page);
    // the window ignores a focus in the first seconds after the list was shown;
    // the retry timer does not fire while the clock is frozen
    await jumpSeconds(page, 6);

    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await tick(page);

    await expect(page.getByTestId(`class-${classId}-name`)).toBeVisible();
    await expect(genericMessages(page)).toHaveCount(0);
  });

  test("asks again when the connection comes back", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const classId = await createStoredClass(
      request,
      apiURL,
      unique("online class"),
    );
    await openFailingOnce(page, baseURL!, classId);
    await freezeClock(page);
    await jumpSeconds(page, 6);

    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await tick(page);

    await expect(page.getByTestId(`class-${classId}-name`)).toBeVisible();
    await expect(genericMessages(page)).toHaveCount(0);
  });

  test("stays failed while nothing makes the page ask again", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const classId = await createStoredClass(
      request,
      apiURL,
      unique("failed class"),
    );
    const failing = await openFailingOnce(page, baseURL!, classId);
    await freezeClock(page);

    // time has passed for the page, as in the two tests above, but nothing
    // told it to look again and the timer of the retry has not fired
    await jumpSeconds(page, 6);
    await tick(page);

    expect(failing.seen()).toBe(1);
    await expect(genericMessages(page)).toHaveCount(1);
    await expect(page.getByText(connectivityText)).toHaveCount(0);
    await expect(page.getByTestId(`class-${classId}-name`)).toHaveCount(0);
    await expect(page.locator(classList).locator("table")).toHaveCount(0);
  });
});

test.describe("/class/{id}/detail", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("shows a spinner for ever and asks for nothing when the id is not a number (known quirk?)", async ({
    page,
    baseURL,
  }) => {
    // the server only knows the pages of numbers: reach the page from the app
    await page.goto(`${baseURL}/class`);
    await expect(page.getByTestId("class-list")).toBeVisible();
    const asked: string[] = [];
    page.on("request", (request) => {
      const { pathname } = new URL(request.url());
      if (pathname.startsWith("/api/")) {
        asked.push(`${request.method()} ${pathname}`);
      }
    });

    await page.evaluate(() =>
      (
        window as unknown as {
          next: { router: { push: (to: string) => void } };
        }
      ).next.router.push("/class/abc/detail"),
    );

    await page.waitForURL((url) => url.pathname === "/class/abc/detail");
    await expect(spinner(page)).toBeVisible();
    // the footer of the page is there: the page has been drawn
    await expect(page.getByRole("link", { name: "Impressum" })).toBeVisible();
    await expectNone(genericMessages(page));
    await expectNone(connectivityMessages(page));
    await expect(page.locator("form")).toHaveCount(0);
    expect(asked).toEqual([]);
    await expect(spinner(page)).toBeVisible();
  });

  test("loads the class into the form", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const name = unique("detail class");
    const classId = await createStoredClass(request, apiURL, name);

    await page.goto(`${baseURL}/class/${classId}/detail`);

    const form = await ClassFormPageModel.create(page);
    await expect(form.inputs.className).toHaveValue(name);
    await expect(
      page.locator("p").filter({ hasText: name }).first(),
    ).toBeVisible();
    await expect(spinner(page)).toHaveCount(0);
  });
});
