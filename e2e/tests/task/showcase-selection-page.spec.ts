import { APIRequestContext } from "@playwright/test";
import { expect, test } from "../../helpers";
import { useAdminUser } from "../../authentication-helpers";
import {
  answerWith,
  classPath,
  holdAnswer,
  jsonAnswer,
  sessionPath,
  spinner,
} from "../robustness/data-loading-helpers";
import { adminHeaders } from "./solve-submit-helpers";
import {
  addResultText,
  createShowcaseLesson,
  loadErrorText,
  openShowcase,
  prepareStudents,
  showcasePath,
  ShowcasePageModel,
  studentsPath,
} from "./showcase-selection-helpers";
import { tabIds } from "./student-solution-view-helpers";
import { getSolutionsControllerFindCurrentAnalysesV0Url } from "@/api/collimator/generated/endpoints/solutions/solutions";

const titleOfTask = async (
  request: APIRequestContext,
  apiURL: string,
  taskId: number,
): Promise<string> =>
  (
    await (
      await request.get(`${apiURL}/api/v0/tasks/${taskId}`, {
        headers: adminHeaders(),
      })
    ).json()
  ).title;

test.describe("/class/{id}/session/{id}/task/{id}/showcase: the page", () => {
  test("names the task in the title of the browser tab and in the heading, and leads back in the breadcrumbs", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const lesson = await createShowcaseLesson(request, apiURL);
    const title = await titleOfTask(request, apiURL, lesson.taskIds[0]);
    const other = await titleOfTask(request, apiURL, lesson.taskIds[1]);

    await openShowcase(page, baseURL!, lesson);

    await expect(page).toHaveTitle(`ClassMosaic - Showcase - ${title}`);
    await expect(page.getByText(title, { exact: true })).toHaveCount(1);
    await expect(page.getByText(other, { exact: true })).toHaveCount(0);
    const crumbs = page.getByRole("navigation", { name: "breadcrumb" });
    await expect(crumbs.getByRole("link")).toHaveText([
      "Home",
      "Classes",
      lesson.className,
      "Lessons",
      lesson.lessonTitle,
      "Tasks",
    ]);
    await expect(
      crumbs.getByRole("link", { name: lesson.lessonTitle }),
    ).toHaveAttribute(
      "href",
      `/class/${lesson.classId}/session/${lesson.sessionId}/progress`,
    );
  });

  test("shows the tabs of the task with the showcase as the current one, and leads to the results of the students with its tab", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const lesson = await createShowcaseLesson(request, apiURL);

    await openShowcase(page, baseURL!, lesson);

    await expect(page.getByRole("tab")).toHaveCount(tabIds.length);
    await expect(page.getByRole("tab", { selected: true })).toHaveCount(1);
    await expect(
      page.getByTestId("task-instance-showcase-tab"),
    ).toHaveAttribute("aria-selected", "true");

    await page.getByTestId("task-instance-student-results-tab").click();

    await page.waitForURL(`**${studentsPath(lesson)}`);
  });

  test("shows the switch for the names of the students for a lesson which is not anonymous", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const lesson = await createShowcaseLesson(request, apiURL, {
      isAnonymous: false,
    });

    await openShowcase(page, baseURL!, lesson);

    await expect(page.getByText("Anonymize Names")).toBeVisible();
  });

  test("hides the switch for the names of the students for an anonymous lesson", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const lesson = await createShowcaseLesson(request, apiURL);
    await prepareStudents(request, apiURL, lesson, 1, 1);

    const showcase = await openShowcase(page, baseURL!, lesson);

    await expect(showcase.rows).toHaveCount(1);
    await expect(page.getByText("Anonymize Names")).toHaveCount(0);
  });

  test("shows a spinner while the analyses load and the rows after them", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const lesson = await createShowcaseLesson(request, apiURL);
    const [a] = await prepareStudents(request, apiURL, lesson, 1, 1);
    await useAdminUser(page.context());
    const held = await holdAnswer(
      page,
      "GET",
      getSolutionsControllerFindCurrentAnalysesV0Url(
        lesson.classId,
        lesson.sessionId,
        lesson.taskIds[0],
      ),
    );

    await page.goto(`${baseURL}${showcasePath(lesson)}`);

    await expect(spinner(page)).toBeVisible();
    await expect.poll(() => held.seen()).toBeGreaterThan(0);
    await expect(
      page.getByText("Sort and preview the showcased solutions."),
    ).toHaveCount(0);

    held.release();

    const showcase = await ShowcasePageModel.create(page);
    await showcase.expectIds([a.id]);
    await expect(spinner(page)).toHaveCount(0);
  });

  test("replaces the rows by an error message when the analyses cannot be loaded and keeps the heading and the tabs", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const lesson = await createShowcaseLesson(request, apiURL);
    const title = await titleOfTask(request, apiURL, lesson.taskIds[0]);
    await useAdminUser(page.context());
    await answerWith(
      page,
      "GET",
      getSolutionsControllerFindCurrentAnalysesV0Url(
        lesson.classId,
        lesson.sessionId,
        lesson.taskIds[0],
      ),
      jsonAnswer(500),
    );

    await page.goto(`${baseURL}${showcasePath(lesson)}`);

    await expect(page.getByText(loadErrorText)).toBeVisible();
    await expect(page.getByRole("listbox")).toHaveCount(0);
    await expect(page.getByText(title, { exact: true })).toHaveCount(1);
    await expect(page.getByTestId("task-instance-showcase-tab")).toBeVisible();
    await expect(page.getByRole("button", { name: addResultText })).toHaveCount(
      0,
    );
  });

  test("replaces the page body by an error message when the task cannot be loaded", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const lesson = await createShowcaseLesson(request, apiURL);
    await useAdminUser(page.context());
    await answerWith(
      page,
      "GET",
      `/api/v0/tasks/${lesson.taskIds[0]}`,
      jsonAnswer(500),
    );

    await page.goto(`${baseURL}${showcasePath(lesson)}`);

    await expect(page.getByText(loadErrorText)).toBeVisible();
    await expect(page.getByTestId("task-instance-showcase-tab")).toHaveCount(0);
    await expect(page.getByRole("button", { name: addResultText })).toHaveCount(
      0,
    );
  });

  test("replaces the page body by an error message when the lesson cannot be loaded", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const lesson = await createShowcaseLesson(request, apiURL);
    await useAdminUser(page.context());
    await answerWith(
      page,
      "GET",
      sessionPath(lesson.classId, lesson.sessionId),
      jsonAnswer(500),
    );

    await page.goto(`${baseURL}${showcasePath(lesson)}`);

    await expect(page.getByText(loadErrorText)).toBeVisible();
    await expect(page.getByTestId("task-instance-showcase-tab")).toHaveCount(0);
    await expect(page.getByRole("button", { name: addResultText })).toHaveCount(
      0,
    );
  });

  test("replaces the page body by an error message when the class cannot be loaded", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const lesson = await createShowcaseLesson(request, apiURL);
    await useAdminUser(page.context());
    await answerWith(page, "GET", classPath(lesson.classId), jsonAnswer(500));

    await page.goto(`${baseURL}${showcasePath(lesson)}`);

    await expect(page.getByText(loadErrorText)).toBeVisible();
    await expect(page.getByRole("button", { name: addResultText })).toHaveCount(
      0,
    );
  });
});
