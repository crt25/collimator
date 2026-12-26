import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  closeStudents,
  failureIn,
  joinAsStudent,
  loadIntoApp,
  makeLesson,
  passingSolution,
  submitAndWait,
  successIn,
} from "./buttons-and-feedback-helpers";

const patchPath = /\/solutions\/student\/\d+\/reference$/;
const unstarred = "rgba(0, 0, 0, 0)";

test.describe("the star button of the student progress page", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test.afterEach(async () => {
    await closeStudents();
  });

  test("shows the failure icon when the request fails and the success icon when it works", async ({
    page,
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await makeLesson(browser, baseURL!, request, apiURL);
    const student = await joinAsStudent(browser, lesson);
    await loadIntoApp(student, await passingSolution());
    await submitAndWait(student, lesson);
    let failing = true;
    const patches: number[] = [];
    await page.route(patchPath, (route) => {
      if (route.request().method() !== "PATCH") {
        return route.fallback();
      }
      if (failing) {
        patches.push(500);

        return route.fulfill({ status: 500, body: "{}" });
      }
      patches.push(200);

      return route.fallback();
    });
    await page.goto(
      `${baseURL}/class/${lesson.classId}/session/${lesson.sessionId}/task/${lesson.taskIds[0]}/student`,
    );
    const star = page
      .getByTestId("task-instance-progress-list")
      .locator("tbody tr")
      .first()
      .locator("td")
      .nth(2)
      .getByRole("button");
    await expect(star).toBeVisible();
    await expect(star).toHaveCSS("background-color", unstarred);

    await star.click();

    await expect(failureIn(star)).toBeAttached();
    await expect(successIn(star)).toHaveCount(0);
    expect(patches).toEqual([500]);
    // the pointer rests on the button, which colors it
    await page.mouse.move(0, 0);
    await expect(star).toHaveCSS("background-color", unstarred);
    // the result goes away, and the button works again
    await expect(failureIn(star)).toHaveCount(0);
    failing = false;

    await star.click();

    await expect(successIn(star)).toBeAttached();
    await expect(successIn(star)).toHaveCount(0);
    expect(patches).toEqual([500, 200]);
    await page.mouse.move(0, 0);
    await expect(star).not.toHaveCSS("background-color", unstarred);
  });
});
