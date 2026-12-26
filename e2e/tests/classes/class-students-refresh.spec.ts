import { useAdminUser } from "../../authentication-helpers";
import { test } from "../../helpers";
import {
  classPath,
  countRequests,
  emptyText,
  expect,
  fakeStudent,
  focusUntil,
  freezeClock,
  insertStudent,
  nameOf,
  newClass,
  openDatabase,
  passInSteps,
  passSeconds,
  rows,
  stubStudents,
} from "./class-students-helpers";

test.describe("/class/{id}/students: the list follows the server", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("shows a student who joined after the page loaded, within the polling interval, without a reload", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const classId = await newClass(request, apiURL);
    await page.clock.install();
    const answer = await stubStudents(page, classId, []);
    await page.goto(`${baseURL}/class/${classId}/students`);
    await expect(page.getByTestId("empty-state-content")).toHaveText(emptyText);
    await freezeClock(page);
    const before = answer.requests();
    answer.students = [fakeStudent(null, undefined, 7001)];

    await passInSteps(page, 35);

    await expect(nameOf(page, 7001)).toHaveText("frog-61");
    await expect(page.getByTestId("empty-state-content")).toHaveCount(0);
    expect(answer.requests()).toBeGreaterThan(before);
  });

  test("shows a student who joined elsewhere when the window gets the focus again", async ({
    page,
    baseURL,
    request,
    apiURL,
    workerConfig,
  }) => {
    const classId = await newClass(request, apiURL);
    await page.goto(`${baseURL}/class/${classId}/students`);
    await expect(page.getByTestId("empty-state-content")).toHaveText(emptyText);
    const requests = countRequests(page, "GET", classPath(classId));
    const before = requests.count();
    const db = await openDatabase(workerConfig);
    try {
      await insertStudent(db, classId, { studentId: 7002 });
    } finally {
      await db.end();
    }

    await focusUntil(page, () => requests.count() > before);

    await expect(rows(page)).toHaveCount(1);
    await expect(nameOf(page, 7002)).toHaveText("galliform-62");
    await expect(page.getByTestId("empty-state-content")).toHaveCount(0);
  });

  test("shows nothing of a student before the poll, as the clock stands still", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const classId = await newClass(request, apiURL);
    await page.clock.install();
    const answer = await stubStudents(page, classId, []);
    await page.goto(`${baseURL}/class/${classId}/students`);
    await expect(page.getByTestId("empty-state-content")).toHaveText(emptyText);
    await freezeClock(page);
    answer.students = [fakeStudent(null, undefined, 7003)];

    await passSeconds(page, 5);

    await expect(page.getByTestId("empty-state-content")).toHaveText(emptyText);
    await expect(nameOf(page, 7003)).toHaveCount(0);
  });
});
