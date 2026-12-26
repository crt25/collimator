import { APIRequestContext } from "@playwright/test";
import { expect, test } from "../../helpers";
import { useAdminUser } from "../../authentication-helpers";
import { genericLoadText } from "../robustness/data-loading-helpers";
import {
  adminHeaders,
  closeStudents,
  getLesson,
  paths,
} from "./solve-submit-helpers";
import { chooseFrench } from "./solve-load-helpers";
import {
  countRequestsTo,
  freshLesson,
  solutionPath,
} from "./submission-list-helpers";
import {
  expandButton,
  getSharedStudent,
  joinWithoutWork,
  noSolutionText,
  openViewer,
  tabIds,
} from "./student-solution-view-helpers";
import { getSolutionsControllerFindCurrentAnalysesV0Url } from "@/api/collimator/generated/endpoints/solutions/solutions";

const titleOfTask = async (
  request: APIRequestContext,
  apiURL: string,
  taskId: number,
): Promise<string> => {
  const response = await request.get(`${apiURL}/api/v0/tasks/${taskId}`, {
    headers: adminHeaders(),
  });

  return (await response.json()).title;
};

test.describe("/class/{id}/session/{id}/task/{id}/student/{id}: the page", () => {
  test.afterEach(async () => {
    await closeStudents();
  });

  test("names the student in the title of the browser tab and the task in the heading", async ({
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
    const title = await titleOfTask(request, apiURL, lesson.taskIds[0]);
    const other = await titleOfTask(request, apiURL, lesson.taskIds[1]);

    await openViewer(page, baseURL!, lesson, student.studentId);

    await expect(page).toHaveTitle(
      `ClassMosaic - Student Solution - ${student.nickname}`,
    );
    await expect(page.getByText(title, { exact: true })).toHaveCount(1);
    await expect(page.getByText(student.nickname, { exact: true })).toHaveCount(
      1,
    );
    expect(other).not.toBe(title);
    await expect(page.getByText(other, { exact: true })).toHaveCount(0);
  });

  test("leads back through the class, the lesson and the tasks of the lesson in the breadcrumbs", async ({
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
    const klass = await (
      await request.get(`${apiURL}/api/v0/classes/${lesson.classId}`, {
        headers: adminHeaders(),
      })
    ).json();
    const session = await (
      await request.get(`${apiURL}${paths(lesson).session}`, {
        headers: adminHeaders(),
      })
    ).json();

    await openViewer(page, baseURL!, lesson, student.studentId);

    const crumbs = page.getByRole("navigation", { name: "breadcrumb" });
    await expect(crumbs.getByRole("link")).toHaveText([
      "Home",
      "Classes",
      klass.name,
      "Lessons",
      session.title,
      "Tasks",
    ]);
    await expect(
      crumbs.getByRole("link", { name: klass.name }),
    ).toHaveAttribute("href", new RegExp(`/class/${lesson.classId}(/|$)`));
    await expect(
      crumbs.getByRole("link", { name: session.title }),
    ).toHaveAttribute(
      "href",
      `/class/${lesson.classId}/session/${lesson.sessionId}/progress`,
    );
    await expect(crumbs.getByRole("link", { name: "Tasks" })).toHaveAttribute(
      "href",
      `/class/${lesson.classId}/session/${lesson.sessionId}/task`,
    );
  });

  test("shows the seven tabs of the task and marks the results of the students as the current one", async ({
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

    for (const id of tabIds) {
      await expect(page.getByTestId(id)).toBeVisible();
    }
    await expect(page.getByRole("tab")).toHaveCount(tabIds.length);
    await expect(page.getByRole("tab", { selected: true })).toHaveCount(1);
    await expect(page.getByTestId(tabIds[2])).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  test("says that there is no solution for a student who has stored nothing, and keeps the frame of the page", async ({
    browser,
    baseURL,
    page,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const student = await joinWithoutWork(browser, lesson);

    const app = await openViewer(page, baseURL!, lesson, student.studentId);

    await expect(page.getByText(noSolutionText)).toBeVisible();
    await expect(page.getByTestId(tabIds[2])).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(page.getByText(student.nickname, { exact: true })).toHaveCount(
      1,
    );
    await expect(page).toHaveTitle(
      `ClassMosaic - Student Solution - ${student.nickname}`,
    );
    await expect(page.locator("iframe")).toHaveCount(0);
    await expect(expandButton(page)).toHaveCount(0);
    expect(app.served).toEqual([]);
  });

  test("says that there is no solution for an id which is not a student of the class", async ({
    browser,
    baseURL,
    page,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const unknown = 999_999;

    const app = await openViewer(page, baseURL!, lesson, unknown);

    await expect(page.getByText(noSolutionText)).toBeVisible();
    await expect(page.getByText(genericLoadText)).toHaveCount(0);
    // the description under the heading is a nickname made from the id
    await expect(page.getByText(/^\S+-\d+$/)).toHaveCount(1);
    await expect(page.locator("iframe")).toHaveCount(0);
    expect(app.served).toEqual([]);
  });

  test("shows no solution, no name and an empty end of the title for an id which is not a number (known quirk)", async ({
    browser,
    baseURL,
    page,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);

    // the server answers a direct request for such an address with "Cannot
    // GET": the page is reached by navigating inside the app
    await useAdminUser(page.context());
    await page.goto(`${baseURL}/class`);
    await expect(page.getByTestId("class-list")).toBeVisible();
    const target = `${solutionPath(lesson, 0).replace(/\/0$/, "")}/abc`;
    await page.evaluate(
      (to) =>
        (
          window as unknown as {
            next: { router: { push: (to: string) => void } };
          }
        ).next.router.push(to),
      target,
    );
    await page.waitForURL((url) => url.pathname === target);

    await expect(page.getByText(noSolutionText)).toBeVisible();
    await expect(page).toHaveTitle("ClassMosaic - Student Solution -");
    await expect(page.locator("iframe")).toHaveCount(0);
    await expect(page.getByTestId(tabIds[2])).toBeVisible();
  });

  test("follows the language of the header: title, text and tabs", async ({
    browser,
    baseURL,
    page,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const student = await joinWithoutWork(browser, lesson);
    await openViewer(page, baseURL!, lesson, student.studentId);
    await expect(page.getByText(noSolutionText)).toBeVisible();

    await chooseFrench(page);

    await expect(page.getByText("Aucune solution trouvée.")).toBeVisible();
    await expect(page.getByText(noSolutionText)).toHaveCount(0);
    await expect(page).toHaveTitle(
      new RegExp(`^ClassMosaic - Solution de l'élève - \\S+`),
    );
  });

  test("offers the switch for the names only in a lesson which is not anonymous", async ({
    browser,
    baseURL,
    apiURL,
    request,
    page,
  }, testInfo) => {
    const anonymous = await getLesson(browser, baseURL!, testInfo);
    const named = await freshLesson(browser, baseURL!, request, apiURL, {
      isAnonymous: false,
    });
    expect(named.sessionId).not.toBe(anonymous.sessionId);

    await openViewer(page, baseURL!, anonymous, 999_999);
    await expect(page.getByText(noSolutionText)).toBeVisible();
    await expect(page.getByText("Anonymize Names")).toHaveCount(0);

    await page.goto(`${baseURL}${solutionPath(named, 999_999)}`);
    await expect(page.getByText(noSolutionText)).toBeVisible();
    await expect(
      page.getByRole("checkbox", { name: "Anonymize Names" }),
    ).toBeAttached();
  });

  test("refuses a student who opens the page of the teacher", async ({
    browser,
    baseURL,
    apiURL,
    request,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const own = await joinWithoutWork(browser, lesson);
    const student = await getSharedStudent(
      browser,
      request,
      apiURL,
      lesson,
      testInfo,
    );

    const asked = countRequestsTo(
      own.page,
      "GET",
      getSolutionsControllerFindCurrentAnalysesV0Url(
        lesson.classId,
        lesson.sessionId,
        lesson.taskIds[0],
      ),
    );

    await own.page.goto(`${baseURL}${solutionPath(lesson, student.studentId)}`);

    // the page of the teacher is not drawn for a student: the sign-in of the
    // teachers is shown instead and nothing of the solution is asked for
    await expect(
      own.page.getByRole("heading", { name: "Teacher Login" }),
    ).toBeVisible();
    expect(asked.count).toBe(0);
    await expect(own.page.getByText(noSolutionText)).toHaveCount(0);
    await expect(own.page.locator("iframe")).toHaveCount(0);
    await expect(own.page.getByTestId(tabIds[2])).toHaveCount(0);
  });
});
