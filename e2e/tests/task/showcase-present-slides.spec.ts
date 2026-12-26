import { expect, test } from "../../helpers";
import { countGets } from "./task-view-helpers";
import {
  analyseReferences,
  createPresentLesson,
  createShowcaseLesson,
  downloadPath,
  openPresent,
  PresentPageModel,
  referenceIds,
  routeShowApp,
  showRealNames,
  star,
  uniqueProject,
} from "./showcase-present-helpers";
import { nameInText } from "./showcase-selection-helpers";

const numbered = PresentPageModel.numbered;

test.describe("/class/{id}/session/{id}/task/{id}/showcase/present: the slides", () => {
  test("shows the first of the selected solutions with its code, the heading and the buttons", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const { lesson, students } = await createPresentLesson(request, apiURL, 3);
    const app = await routeShowApp(page);

    const present = await openPresent(
      page,
      baseURL!,
      lesson,
      students.map((student) => student.id),
    );

    await expect(page).toHaveTitle(
      `ClassMosaic - Showcase - ${lesson.taskTitles[0]}`,
    );
    await expect(present.heading).toBeVisible();
    await expect(present.previous).toBeVisible();
    await expect(present.next).toBeVisible();
    await expect(present.back).toBeVisible();
    await expect(present.noSelection).toHaveCount(0);
    await expect(present.slides).toHaveCount(3);
    await present.expectCurrent(`1.${students[0].nickname}`);
    await expect(page.locator("iframe")).toHaveCount(1);
    await app.waitForRequests("loadSubmission", 1);
    expect(app.served.at(-1)).toContain("/scratch/show");
    expect(app.requests("loadSubmission")[0].submission).toContain(
      nameInText(students[0].text),
    );
  });

  test("numbers the slides in the order of the selection and not in the order of the list", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const { lesson, students } = await createPresentLesson(request, apiURL, 3);
    const [first, second, third] = students;
    const app = await routeShowApp(page);

    const present = await openPresent(page, baseURL!, lesson, [
      third.id,
      first.id,
      second.id,
    ]);

    await expect
      .poll(() => present.slideTexts())
      .toEqual(numbered([third.nickname, first.nickname, second.nickname]));
    await present.expectCurrent(`1.${third.nickname}`);
    await app.waitForRequests("loadSubmission", 1);
    expect(app.requests("loadSubmission")[0].submission).toContain(
      nameInText(third.text),
    );
  });

  test("moves to the second slide with Next and loads its solution", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const { lesson, students } = await createPresentLesson(request, apiURL, 3);
    const [first, second] = students;
    const app = await routeShowApp(page);
    const downloads = countGets(page, downloadPath(lesson, second.hash));
    const present = await openPresent(
      page,
      baseURL!,
      lesson,
      students.map((student) => student.id),
    );
    await app.waitForRequests("loadSubmission", 1);
    expect(downloads.count).toBe(0);

    await present.next.click();

    await present.expectCurrent(`2.${second.nickname}`);
    await app.waitForRequests("loadSubmission", 2);
    expect(app.requests("loadSubmission")[1].submission).toContain(
      nameInText(second.text),
    );
    expect(app.requests("loadSubmission")[1].submission).not.toContain(
      nameInText(first.text),
    );
    expect(downloads.count).toBe(1);
  });

  test("goes back to the first slide when Next is pressed on the last one", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const { lesson, students } = await createPresentLesson(request, apiURL, 3);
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
    await present.next.click();
    await present.expectCurrent(`3.${students[2].nickname}`);
    await app.waitForRequests("loadSubmission", 3);

    await present.next.click();

    await present.expectCurrent(`1.${students[0].nickname}`);
    await app.waitForRequests("loadSubmission", 4);
    expect(app.requests("loadSubmission")[3].submission).toContain(
      nameInText(students[0].text),
    );
  });

  test("goes to the last slide when Previous is pressed on the first one", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const { lesson, students } = await createPresentLesson(request, apiURL, 3);
    const app = await routeShowApp(page);
    const present = await openPresent(
      page,
      baseURL!,
      lesson,
      students.map((student) => student.id),
    );
    await app.waitForRequests("loadSubmission", 1);

    await present.previous.click();

    await present.expectCurrent(`3.${students[2].nickname}`);
    await app.waitForRequests("loadSubmission", 2);
    expect(app.requests("loadSubmission")[1].submission).toContain(
      nameInText(students[2].text),
    );
  });

  test("returns to the first slide with Previous after Next", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const { lesson, students } = await createPresentLesson(request, apiURL, 3);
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

    await present.previous.click();

    await present.expectCurrent(`1.${students[0].nickname}`);
    await app.waitForRequests("loadSubmission", 3);
    expect(app.requests("loadSubmission")[2].submission).toContain(
      nameInText(students[0].text),
    );
  });

  test("keeps the only slide of a single selected solution when Previous and Next are pressed", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const { lesson, students } = await createPresentLesson(request, apiURL, 2);
    const [only] = students;
    const app = await routeShowApp(page);
    const downloads = countGets(page, downloadPath(lesson, only.hash));
    const present = await openPresent(page, baseURL!, lesson, [only.id]);
    await app.waitForRequests("loadSubmission", 1);
    await expect(present.slides).toHaveCount(1);

    await present.next.click();
    await present.previous.click();
    await present.next.click();

    await present.expectCurrent(`1.${only.nickname}`);
    await expect(present.slides).toHaveCount(1);
    expect(app.requests("loadSubmission")).toHaveLength(1);
    expect(downloads.count).toBe(1);
  });

  test("moves to the next slide when the slide is dragged to the left with the mouse", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const { lesson, students } = await createPresentLesson(request, apiURL, 3);
    const app = await routeShowApp(page);
    const present = await openPresent(
      page,
      baseURL!,
      lesson,
      students.map((student) => student.id),
    );
    await app.waitForRequests("loadSubmission", 1);
    const box = await page
      .locator('[data-scope="carousel"][data-part="item-group"]')
      .boundingBox();
    expect(box, "the slides of the carousel").not.toBeNull();
    const y = box!.y + box!.height / 2;

    await page.mouse.move(box!.x + box!.width * 0.8, y);
    await page.mouse.down();
    for (let step = 1; step <= 10; step++) {
      await page.mouse.move(box!.x + box!.width * (0.8 - 0.06 * step), y);
    }
    await page.mouse.up();

    await present.expectCurrent(`2.${students[1].nickname}`);
    await app.waitForRequests("loadSubmission", 2);
    expect(app.requests("loadSubmission")[1].submission).toContain(
      nameInText(students[1].text),
    );
  });

  test("shows the nickname of an anonymous student, with no icon while the names are anonymized", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const { lesson, students } = await createPresentLesson(request, apiURL, 2);
    await routeShowApp(page);

    const present = await openPresent(
      page,
      baseURL!,
      lesson,
      students.map((student) => student.id),
    );

    await present.expectCurrent(`1.${students[0].nickname}`);
    await expect(present.slides.locator("svg")).toHaveCount(0);
  });

  test("shows the nickname with an icon saying the identity cannot be decrypted when the real names are asked for", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const { lesson, students } = await createPresentLesson(request, apiURL, 2);
    await routeShowApp(page);
    await showRealNames(page);

    const present = await openPresent(
      page,
      baseURL!,
      lesson,
      students.map((student) => student.id),
    );

    await expect(present.slides).toHaveCount(2);
    await expect(present.slides.nth(0)).toContainText(students[0].nickname);
    await expect(present.slides.nth(1)).toContainText(students[1].nickname);
    for (const slide of await present.slides.all()) {
      await expect(slide.locator("svg title")).toHaveText(
        "Unable to decrypt identity",
      );
    }
  });

  test("skips selected ids which match no solution and keeps the numbering dense", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const { lesson, students } = await createPresentLesson(request, apiURL, 2);
    const [first, second] = students;
    await routeShowApp(page);

    const present = await openPresent(page, baseURL!, lesson, [
      "STUDENT:999999",
      first.id,
      "STUDENT:999998",
      second.id,
    ]);

    await expect
      .poll(() => present.slideTexts())
      .toEqual(numbered([first.nickname, second.nickname]));
    await present.expectCurrent(`1.${first.nickname}`);
  });

  test("shows a solution once when its id is selected twice", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const { lesson, students } = await createPresentLesson(request, apiURL, 2);
    const [first] = students;
    await routeShowApp(page);

    const present = await openPresent(page, baseURL!, lesson, [
      first.id,
      first.id,
    ]);

    await expect
      .poll(() => present.slideTexts())
      .toEqual(numbered([first.nickname]));
  });

  test("names a reference solution by its title and the initial solution of the task by its label", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const lesson = await createShowcaseLesson(request, apiURL, {
      references: [[{ title: "Reference A", file: await uniqueProject() }], []],
    });
    await analyseReferences(request, apiURL, lesson, 0, { initial: true });
    const ids = await referenceIds(request, apiURL, lesson);
    const app = await routeShowApp(page);

    const present = await openPresent(page, baseURL!, lesson, [
      ids["Reference A"],
      ids.initial,
    ]);

    await expect
      .poll(() => present.slideTexts())
      .toEqual(["1.Reference A", "2.Initial task solution"]);
    await app.waitForRequests("loadSubmission", 1);
    expect(app.requests("loadSubmission")[0].submission).toContain(
      nameInText(lesson.files[0].references[0].toString("utf-8")),
    );
    await present.next.click();
    await app.waitForRequests("loadSubmission", 2);
    expect(app.requests("loadSubmission")[1].submission).toContain(
      nameInText(lesson.files[0].initial.toString("utf-8")),
    );
  });

  test("shows a starred student solution like any other, with no star", async ({
    baseURL,
    apiURL,
    request,
    page,
  }) => {
    const { lesson, students } = await createPresentLesson(request, apiURL, 2);
    await star(request, apiURL, lesson, students[0]);
    await routeShowApp(page);

    const present = await openPresent(
      page,
      baseURL!,
      lesson,
      students.map((student) => student.id),
    );

    await expect
      .poll(() => present.slideTexts())
      .toEqual(numbered(students.map((student) => student.nickname)));
    await expect(present.slides.locator("svg")).toHaveCount(0);
  });
});
