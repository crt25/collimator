import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { adminHeaders } from "../task/solve-submit-helpers";
import {
  answerWith,
  classPath,
  connectivityText,
  createStoredClass,
  createStoredLesson,
  createUpdateSetup,
  detailRoute,
  genericLoadText,
  heading,
  holdAnswer,
  lessonPath,
  openDetail,
  tab,
  UpdateSetup,
  unique,
} from "./session-update-helpers";

test.describe("/class/{id}/session/{id}/detail loading", () => {
  let setup: UpdateSetup;

  test.beforeEach(async ({ context, request, apiURL }) => {
    await useAdminUser(context);
    setup = await createUpdateSetup(request, apiURL);
  });

  test("shows nothing of the content while the class is outstanding and everything once it arrived", async ({
    page,
    baseURL,
  }) => {
    const held = await holdAnswer(page, "GET", classPath(setup.classId));

    await page.goto(`${baseURL}${detailRoute(setup)}`);
    await expect.poll(() => held.seen()).toBeGreaterThan(0);

    await expect(page.getByTestId("session-form")).toHaveCount(0);
    await expect(heading(page, setup.title)).toHaveCount(0);
    await expect(tab(page, "Lesson Details")).toHaveCount(0);
    await expect(page.getByText(genericLoadText)).toHaveCount(0);

    held.release();

    await expect(page.getByTestId("session-form")).toBeVisible();
    await expect(heading(page, setup.title)).toHaveCount(1);
    await expect(tab(page, "Lesson Details")).toBeVisible();
  });

  test("shows nothing of the content while the lesson is outstanding and everything once it arrived", async ({
    page,
    baseURL,
  }) => {
    const held = await holdAnswer(
      page,
      "GET",
      lessonPath(setup.classId, setup.sessionId),
    );

    await page.goto(`${baseURL}${detailRoute(setup)}`);
    await expect.poll(() => held.seen()).toBeGreaterThan(0);

    await expect(page.getByTestId("session-form")).toHaveCount(0);
    await expect(heading(page, setup.title)).toHaveCount(0);
    await expect(page.getByText(genericLoadText)).toHaveCount(0);

    held.release();

    await expect(page.getByTestId("session-form")).toBeVisible();
    await expect(heading(page, setup.title)).toHaveCount(1);
  });

  test("shows the load error and no form when the lesson request fails", async ({
    page,
    baseURL,
  }) => {
    await answerWith(page, "GET", lessonPath(setup.classId, setup.sessionId), {
      status: 500,
      contentType: "application/json",
      body: "{}",
    });

    await page.goto(`${baseURL}${detailRoute(setup)}`);

    await expect(page.getByText(genericLoadText)).toBeVisible();
    await expect(page.getByTestId("session-form")).toHaveCount(0);
    await expect(heading(page, setup.title)).toHaveCount(0);
  });

  test("shows the connection error and no form when the lesson request is dropped", async ({
    page,
    baseURL,
  }) => {
    await answerWith(
      page,
      "GET",
      lessonPath(setup.classId, setup.sessionId),
      "abort",
    );

    await page.goto(`${baseURL}${detailRoute(setup)}`);

    await expect(page.getByText(connectivityText)).toBeVisible();
    await expect(page.getByTestId("session-form")).toHaveCount(0);
    await expect(page.getByText(genericLoadText)).toHaveCount(0);
  });

  test("shows the load error and no form when the class request fails although the lesson arrived", async ({
    page,
    baseURL,
  }) => {
    await answerWith(page, "GET", classPath(setup.classId), {
      status: 500,
      contentType: "application/json",
      body: "{}",
    });

    await page.goto(`${baseURL}${detailRoute(setup)}`);

    await expect(page.getByText(genericLoadText)).toBeVisible();
    await expect(page.getByTestId("session-form")).toHaveCount(0);
    await expect(heading(page, setup.title)).toHaveCount(0);
  });

  test("shows the load error for a lesson which does not exist", async ({
    page,
    baseURL,
  }) => {
    await page.goto(
      `${baseURL}/class/${setup.classId}/session/${setup.sessionId + 100000}/detail`,
    );

    await expect(page.getByText(genericLoadText)).toBeVisible();
    await expect(page.getByTestId("session-form")).toHaveCount(0);
  });

  test("shows the load error for a lesson which was deleted", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const deleted = await request.delete(
      `${apiURL}${lessonPath(setup.classId, setup.sessionId)}`,
      { headers: adminHeaders() },
    );
    expect(deleted.ok()).toBe(true);

    await page.goto(`${baseURL}${detailRoute(setup)}`);

    await expect(page.getByText(genericLoadText)).toBeVisible();
    await expect(page.getByTestId("session-form")).toHaveCount(0);
  });

  test("shows the load error for a lesson of another class", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const otherClassId = await createStoredClass(
      request,
      apiURL,
      unique("other class"),
    );
    const other = await createStoredLesson(request, apiURL, {
      classId: otherClassId,
      title: unique("other lesson"),
    });

    await page.goto(
      `${baseURL}/class/${setup.classId}/session/${other.sessionId}/detail`,
    );

    await expect(page.getByText(genericLoadText)).toBeVisible();
    await expect(page.getByTestId("session-form")).toHaveCount(0);
    await expect(heading(page, other.title)).toHaveCount(0);
  });

  // The page asks for no lesson when its id is not a number, and then neither
  // loads nor fails: no spinner, no error, no content. Undecided.
  test("shows an empty page for a lesson id which is not a number (known quirk?)", async ({
    page,
    baseURL,
  }) => {
    // the server only knows numeric ids, so the route is reached by a
    // navigation inside the page, from the page of another lesson
    await openDetail(page, baseURL!, setup);
    const lessonRequests: string[] = [];
    page.on("request", (request) => {
      if (new URL(request.url()).pathname.includes("/sessions/")) {
        lessonRequests.push(request.url());
      }
    });

    await page.evaluate(
      (route) =>
        (
          window as unknown as {
            next: { router: { push: (url: string) => void } };
          }
        ).next.router.push(route),
      `/class/${setup.classId}/session/abc/detail`,
    );
    await page.waitForURL(`**/class/${setup.classId}/session/abc/detail`);
    // the class has loaded, which shows that the page is settled
    await expect(
      page.getByRole("navigation", { name: "breadcrumb" }),
    ).toContainText(setup.className);

    await expect(page.getByTestId("session-form")).toHaveCount(0);
    await expect(page.getByText(genericLoadText)).toHaveCount(0);
    await expect(page.getByText(connectivityText)).toHaveCount(0);
    await expect(page.getByRole("progressbar")).toHaveCount(0);
    await expect(tab(page, "Lesson Details")).toHaveCount(0);
    expect(lessonRequests).toEqual([]);

    // control: the same page with the real id is a full page
    const form = await openDetail(page, baseURL!, setup);
    await expect(form.inputs.title).toHaveValue(setup.title);
  });
});
