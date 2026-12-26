import { Locator } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { test } from "../../helpers";
import {
  breadcrumb,
  ClassDetailPageModel,
  chooseFrench,
  closeStudents,
  createStoredClass,
  deleteStoredClass,
  emptyText,
  expect,
  fakeStudent,
  genericLoadText,
  getLesson,
  joinAsStudent,
  makeGate,
  newClass,
  rows,
  spinner,
  studentList,
  stubStudents,
  tab,
  uniqueName,
  watchConsole,
  nameOf,
  pushRoute,
  expectNotShown,
} from "./class-students-helpers";

const escape = (text: string): string =>
  text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const heading = (page: Parameters<typeof tab>[0], name: string): Locator =>
  page
    .getByRole("paragraph")
    .filter({ hasText: new RegExp(`^${escape(name)}$`) });

test.describe("/class/{id}/students: the page around the list", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });
  test.afterEach(async () => {
    await closeStudents();
  });

  test("shows the class name as heading and in the title of the browser tab", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const name = uniqueName();
    const classId = await createStoredClass(request, apiURL, name);

    await page.goto(`${baseURL}/class/${classId}/students`);

    await expect(heading(page, name)).toHaveCount(1);
    await expect(page).toHaveTitle(
      new RegExp(`^\\S+ - ${escape(name)} - Students$`),
    );
  });

  test("shows the page in French: the column Nom, the empty text and the title", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const name = uniqueName();
    const classId = await createStoredClass(request, apiURL, name);
    const students = await stubStudents(page, classId, [fakeStudent()]);
    await page.goto(`${baseURL}/class/${classId}/students`);
    await expect(page.getByRole("columnheader")).toHaveText(["Name"]);

    await chooseFrench(page);

    await expect(page.getByRole("columnheader")).toHaveText(["Nom"]);
    await expect(page).toHaveTitle(
      new RegExp(`^\\S+ - ${escape(name)} - Élèves$`),
    );

    students.students = [];
    await page.reload();
    await expect(page.getByTestId("empty-state-content")).toHaveText(
      "Il n'y a pas encore d'élèves.",
    );
  });

  test("shows a spinner, no list and a title with an empty name while the class is loading (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const name = uniqueName();
    const classId = await createStoredClass(request, apiURL, name);
    const { gate, open } = makeGate();
    await stubStudents(page, classId, [], gate);

    await page.goto(`${baseURL}/class/${classId}/students`);

    await expect(spinner(page)).toBeVisible();
    await expect(studentList(page)).toHaveCount(0);
    await expect(page.getByTestId("empty-state-content")).toHaveCount(0);
    await expect.poll(() => page.title()).toMatch(/^\S+ - - Students$/);

    open();

    await expect(heading(page, name)).toHaveCount(1);
    await expect(spinner(page)).toHaveCount(0);
    await expect(page).toHaveTitle(
      new RegExp(`^\\S+ - ${escape(name)} - Students$`),
    );
  });

  for (const status of [500, 403]) {
    test(`shows the general error, no list and no heading when the class is refused with ${status}`, async ({
      page,
      baseURL,
      request,
      apiURL,
    }) => {
      const name = uniqueName();
      const classId = await createStoredClass(request, apiURL, name);
      const answer = await stubStudents(page, classId, []);
      answer.status = status;

      await page.goto(`${baseURL}/class/${classId}/students`);

      await expect(page.getByText(genericLoadText).first()).toBeVisible();
      await expect(studentList(page)).toHaveCount(0);
      await expect(heading(page, name)).toHaveCount(0);
      await expect(spinner(page)).toHaveCount(0);
    });
  }

  test("shows the general error for a class which does not exist", async ({
    page,
    baseURL,
  }) => {
    await page.goto(`${baseURL}/class/99999999/students`);

    await expect(page.getByText(genericLoadText).first()).toBeVisible();
    await expect(studentList(page)).toHaveCount(0);
  });

  test("shows the general error for a class which was deleted", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const classId = await newClass(request, apiURL);
    await deleteStoredClass(request, apiURL, classId);

    await page.goto(`${baseURL}/class/${classId}/students`);

    await expect(page.getByText(genericLoadText).first()).toBeVisible();
    await expect(studentList(page)).toHaveCount(0);
  });

  test("keeps the spinner and asks the server for nothing when the class id is not a number (known quirk?)", async ({
    page,
    baseURL,
  }) => {
    const asked: string[] = [];
    page.on("request", (request) => {
      const { pathname } = new URL(request.url());
      if (pathname.startsWith("/api/v0/classes")) {
        asked.push(pathname);
      }
    });
    const watched = watchConsole(page);

    await page.goto(`${baseURL}/class`);
    await expect(page.getByTestId("class-list")).toBeVisible();
    asked.length = 0;

    await pushRoute(page, "/class/abc/students");

    await expect(page).toHaveURL(`${baseURL}/class/abc/students`);
    await expect(spinner(page)).toBeVisible();
    await page.waitForLoadState("networkidle");
    await expect(spinner(page)).toBeVisible();
    await expectNotShown(page.getByText(genericLoadText));
    await expect(studentList(page)).toHaveCount(0);
    expect(asked).toEqual([]);
    expect(watched.lines.filter((line) => line.type === "error")).toEqual([]);
  });

  test("shows the breadcrumb Home, Classes and the class name, which leads to the details", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const name = uniqueName();
    const classId = await createStoredClass(request, apiURL, name);

    await page.goto(`${baseURL}/class/${classId}/students`);

    const crumbs = breadcrumb(page);
    await expect(crumbs.getByRole("link", { name })).toHaveAttribute(
      "href",
      `/class/${classId}/detail`,
    );
    await expect(crumbs).toContainText("Home");
    await expect(crumbs).toContainText("Classes");
    await expect(crumbs).toContainText(name);
  });

  test("marks Students as the active tab and leads to the details and the lessons", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const classId = await newClass(request, apiURL);
    await page.goto(`${baseURL}/class/${classId}/students`);
    await expect(tab(page, "Students")).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(page.getByTestId("class-details-tab")).toHaveAttribute(
      "aria-selected",
      "false",
    );

    await page.getByTestId("class-details-tab").click();
    await page.waitForURL(`${baseURL}/class/${classId}/detail`);
    await page.goBack();
    await expect(studentList(page)).toBeVisible();
    await page.getByTestId("class-sessions-tab").click();

    await page.waitForURL(`${baseURL}/class/${classId}/session`);
  });

  test("deletes this class from the actions menu and returns to the class list", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const name = uniqueName();
    const classId = await createStoredClass(request, apiURL, name);
    await page.goto(`${baseURL}/class/${classId}/students`);
    const detail = await ClassDetailPageModel.create(page, classId);

    await detail.deleteAndConfirm(classId);

    await page.waitForURL(`${baseURL}/class`);
    await expect(page.getByTestId(`class-${classId}-name`)).toHaveCount(0);
  });

  test("does not list the anonymous students who joined a lesson of the class (known quirk?)", async ({
    page,
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    await joinAsStudent(browser, lesson, { waitForApp: false });

    await page.goto(`${baseURL}/class/${lesson.classId}/students`);

    await expect(page.getByTestId("empty-state-content")).toHaveText(emptyText);
    await expect(rows(page)).toHaveCount(0);
    await expect(nameOf(page, 1)).toHaveCount(0);
  });
});
