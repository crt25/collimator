import { expect, test } from "../../helpers";
import { answerWith, jsonAnswer } from "../robustness/data-loading-helpers";
import { nicknameFor } from "../sessions/progress-overview-helpers";
import {
  expandButton,
  loadErrorText,
  modal,
  taskText,
  waitForLoads,
} from "./student-solution-view-helpers";
import {
  createPresentLesson,
  downloadPath,
  openPresent,
  PresentPageModel,
  presentBase,
  routeShowApp,
} from "./showcase-present-helpers";
import {
  createShowcaseLesson,
  nameInText,
  openShowcase,
  prepareStudents,
} from "./showcase-selection-helpers";

const numbered = PresentPageModel.numbered;

test.describe("/class/{id}/session/{id}/task/{id}/showcase/present: the code of the slide", () => {
  test("loads the task and the solution of the current slide into the app, and the next ones after Next", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const { lesson, students } = await createPresentLesson(request, apiURL, 2);
    const app = await routeShowApp(page);
    const present = await openPresent(
      page,
      baseURL!,
      lesson,
      students.map((student) => student.id),
    );
    await app.waitForRequests("loadSubmission", 1);
    const task = await taskText(request, apiURL, lesson.taskIds[0]);

    expect(app.requests("loadSubmission")).toHaveLength(1);
    expect(app.requests("loadSubmission")[0].task).toBe(task);
    expect(app.requests("loadSubmission")[0].submission).toBe(students[0].text);
    await present.next.click();
    await app.waitForRequests("loadSubmission", 2);

    expect(app.requests("loadSubmission")[1].task).toBe(task);
    expect(app.requests("loadSubmission")[1].submission).toBe(students[1].text);
    expect(app.served.every((url) => url.includes("/scratch/show"))).toBe(true);
  });

  test("keeps the carousel usable when the file of a solution cannot be downloaded", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const { lesson, students } = await createPresentLesson(request, apiURL, 3);
    const app = await routeShowApp(page);
    const refused = await answerWith(
      page,
      "GET",
      downloadPath(lesson, students[1].hash),
      jsonAnswer(500),
    );
    const present = await openPresent(
      page,
      baseURL!,
      lesson,
      students.map((student) => student.id),
    );
    await app.waitForRequests("loadSubmission", 1);
    await expect(page.locator("iframe")).toHaveCount(1);

    await present.next.click();

    await present.expectCurrent(`2.${students[1].nickname}`);
    await expect(page.getByText(loadErrorText)).toBeVisible();
    await expect(page.locator("iframe")).toHaveCount(0);
    expect(refused.seen()).toBeGreaterThanOrEqual(1);
    expect(app.requests("loadSubmission")).toHaveLength(1);

    await present.next.click();

    await present.expectCurrent(`3.${students[2].nickname}`);
    await expect(page.getByText(loadErrorText)).toHaveCount(0);
    await expect(page.locator("iframe")).toHaveCount(1);
    await app.waitForRequests("loadSubmission", 2);
    expect(app.requests("loadSubmission")[1].submission).toContain(
      nameInText(students[2].text),
    );
  });

  test("opens the solution of the current slide in the full screen dialog", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const { lesson, students } = await createPresentLesson(request, apiURL, 2);
    const app = await routeShowApp(page);
    const present = await openPresent(
      page,
      baseURL!,
      lesson,
      students.map((student) => student.id),
    );
    await app.waitForRequests("loadSubmission", 1);
    await present.next.click();
    await present.expectCurrent(`2.${students[1].nickname}`);
    await app.waitForRequests("loadSubmission", 2);

    await expandButton(page).click();

    await expect(modal(page).dialog).toBeVisible();
    await expect(modal(page).frame).toHaveCount(1);
    await waitForLoads(app, 1, 1);
    expect(app.requests("loadSubmission", 1)[0].submission).toContain(
      nameInText(students[1].text),
    );
    expect(app.requests("loadSubmission", 1)[0].submission).not.toContain(
      nameInText(students[0].text),
    );
  });
});

test.describe("/class/{id}/session/{id}/task/{id}/showcase/present: leaving and arriving", () => {
  test("presents the solutions of the showcase list in the order of the list, and leads back to it", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const lesson = await createShowcaseLesson(request, apiURL);
    const students = await prepareStudents(request, apiURL, lesson, 3, 2);
    await routeShowApp(page);
    const showcase = await openShowcase(page, baseURL!, lesson);
    await expect(showcase.rows).toHaveCount(2);
    const listed = await showcase.ids();
    const names = listed.map((id) => {
      const student = students.find((candidate) => candidate.id === id)!;

      return nicknameFor(student.studentId);
    });

    await showcase.openShowcaseButton.click();

    await page.waitForURL(`**${presentBase(lesson)}?selected=*`);
    const selected = new URL(page.url()).searchParams.get("selected");
    expect(JSON.parse(selected!)).toEqual(listed);
    const present = await PresentPageModel.create(page);
    await expect.poll(() => present.slideTexts()).toEqual(numbered(names));
    await expect(present.heading).toBeVisible();

    await present.back.click();

    await page.waitForURL(`**${presentBase(lesson).replace("/present", "")}`);
    await expect(showcase.openShowcaseButton).toBeVisible();
  });

  test("takes the browser one step back from a presentation opened as the first page", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const { lesson, students } = await createPresentLesson(request, apiURL, 1);
    await routeShowApp(page);
    const present = await openPresent(page, baseURL!, lesson, [students[0].id]);
    await present.expectCurrent(`1.${students[0].nickname}`);

    await present.back.click();

    await expect(page).toHaveURL("about:blank");
  });
});
