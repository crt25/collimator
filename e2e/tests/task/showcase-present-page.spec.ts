import { expect, test } from "../../helpers";
import {
  answerWith,
  classPath,
  genericMessages,
  holdAnswer,
  jsonAnswer,
  sessionPath,
  spinner,
} from "../robustness/data-loading-helpers";
import { analysesPathOf } from "../sessions/starred-solutions-helpers";
import { useAdminUser } from "../../authentication-helpers";
import {
  createPresentLesson,
  createShowcaseLesson,
  openPresent,
  PresentPageModel,
  presentBase,
  routeShowApp,
} from "./showcase-present-helpers";

test.describe("/class/{id}/session/{id}/task/{id}/showcase/present: the page", () => {
  test("offers the anonymization switch in a lesson which is not anonymous and not in an anonymous one", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const open = await createShowcaseLesson(request, apiURL, {
      isAnonymous: false,
    });
    const anonymous = await createShowcaseLesson(request, apiURL);
    await useAdminUser(page.context());

    await page.goto(`${baseURL}${presentBase(open)}`);
    const first = await PresentPageModel.create(page);
    await expect(first.heading).toBeVisible();
    await expect(page.getByText("Anonymize Names")).toBeVisible();

    await page.goto(`${baseURL}${presentBase(anonymous)}`);
    const second = await PresentPageModel.create(page);
    await expect(second.heading).toBeVisible();
    await expect(page.getByText("Anonymize Names")).toHaveCount(0);
  });

  test("shows the heading and a spinner and no slides while the analyses load, and the slides after", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const { lesson, students } = await createPresentLesson(request, apiURL, 2);
    await routeShowApp(page);
    const held = await holdAnswer(page, "GET", analysesPathOf(lesson));

    const present = await openPresent(
      page,
      baseURL!,
      lesson,
      students.map((student) => student.id),
    );

    await expect(present.heading).toBeVisible();
    await expect(spinner(page)).toBeVisible();
    await expect(present.previous).toHaveCount(0);
    await expect(present.slides).toHaveCount(0);
    await expect(present.noSelection).toHaveCount(0);

    held.release();

    await expect(present.slides).toHaveCount(2);
    await expect(spinner(page)).toHaveCount(0);
    await present.expectCurrent(`1.${students[0].nickname}`);
  });

  test("shows the error and no slides when the analyses cannot be loaded, below the heading", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const { lesson, students } = await createPresentLesson(request, apiURL, 2);
    await routeShowApp(page);
    await answerWith(page, "GET", analysesPathOf(lesson), jsonAnswer(500));

    const present = await openPresent(
      page,
      baseURL!,
      lesson,
      students.map((student) => student.id),
    );

    await expect(genericMessages(page)).toBeVisible();
    await expect(present.heading).toBeVisible();
    await expect(present.back).toBeVisible();
    await expect(present.previous).toHaveCount(0);
    await expect(present.next).toHaveCount(0);
    await expect(present.slides).toHaveCount(0);
  });

  for (const what of ["class", "lesson", "task"] as const) {
    test(`shows the error without the heading and the slides when the ${what} cannot be loaded`, async ({
      baseURL,
      apiURL,
      request,
      page,
    }) => {
      const { lesson, students } = await createPresentLesson(
        request,
        apiURL,
        1,
      );
      await routeShowApp(page);
      const path =
        what === "class"
          ? classPath(lesson.classId)
          : what === "lesson"
            ? sessionPath(lesson.classId, lesson.sessionId)
            : `/api/v0/tasks/${lesson.taskIds[0]}`;
      await answerWith(page, "GET", path, jsonAnswer(500));

      const present = await openPresent(page, baseURL!, lesson, [
        students[0].id,
      ]);

      await expect(genericMessages(page).first()).toBeVisible();
      await expect(present.back).toBeVisible();
      await expect(present.heading).toHaveCount(0);
      await expect(present.previous).toHaveCount(0);
      await expect(present.slides).toHaveCount(0);
    });
  }

  test("shows only the frame of the page while the task loads, and the presentation after", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const { lesson, students } = await createPresentLesson(request, apiURL, 2);
    await routeShowApp(page);
    const held = await holdAnswer(
      page,
      "GET",
      `/api/v0/tasks/${lesson.taskIds[0]}`,
    );

    const present = await openPresent(page, baseURL!, lesson, [students[0].id]);

    await expect(present.back).toBeVisible();
    await expect(spinner(page)).toBeVisible();
    await expect(present.heading).toHaveCount(0);
    await expect(present.previous).toHaveCount(0);
    await expect(present.noSelection).toHaveCount(0);

    held.release();

    await expect(present.heading).toBeVisible();
    await present.expectCurrent(`1.${students[0].nickname}`);
    await expect(spinner(page)).toHaveCount(0);
  });

  test("asks for the analyses of the class, lesson and task of the address once", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const { lesson, students } = await createPresentLesson(request, apiURL, 1);
    await routeShowApp(page);
    const held = await holdAnswer(page, "GET", analysesPathOf(lesson));
    const other = await holdAnswer(
      page,
      "GET",
      analysesPathOf(lesson, lesson.taskIds[1]),
    );

    await openPresent(page, baseURL!, lesson, [students[0].id]);
    await expect.poll(() => held.seen()).toBe(1);

    expect(other.seen()).toBe(0);
    held.release();
    await expect(
      page.locator('[data-scope="carousel"][data-part="item"]'),
    ).toHaveCount(1);
  });
});
