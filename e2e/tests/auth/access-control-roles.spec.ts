import { expect, test } from "../../helpers";
import {
  closeStudents,
  getLesson,
  joinAsStudent,
  paths,
} from "../task/solve-submit-helpers";
import {
  adminHomeHeading,
  authenticationKey,
  expectLoginRedirect,
  heading,
  pageHeadings,
  seedAdminOnce,
  seedTeacherOnce,
  storedValue,
  teacherHomeHeading,
  userMenu,
  watchNavigations,
} from "./access-control-helpers";
import { changeStoredState, storedAdminState } from "./auth-state-helpers";

test.describe("a teacher", () => {
  test.beforeEach(async ({ context }) => {
    await seedTeacherOnce(context);
  });

  test("can open the pages teachers use and is not sent away", async ({
    page,
    baseURL,
  }) => {
    for (const route of ["/class", "/task"] as const) {
      await page.goto(`${baseURL}${route}`);

      await expect(heading(page, pageHeadings[route])).toBeVisible();
      await expect(userMenu(page)).toBeVisible();
      expect(new URL(page.url()).pathname).toBe(route);
    }
  });

  for (const route of ["/user", "/user/create", "/user/1/detail"]) {
    test(`is sent from ${route} to the home page, not to the login page`, async ({
      page,
      baseURL,
    }) => {
      await page.goto(`${baseURL}${route}`);

      await page.waitForURL(`${baseURL}/`);
      await expect(teacherHomeHeading(page)).toBeVisible();
      await expect(page.getByTestId("signin-button")).toHaveCount(0);
      await expect(heading(page, pageHeadings["/user"])).toHaveCount(0);
    });
  }

  test("is sent home with the history entry replaced, and stays signed in", async ({
    page,
    baseURL,
  }) => {
    await page.goto(`${baseURL}/`);
    await expect(teacherHomeHeading(page)).toBeVisible();
    const navigations = watchNavigations(page);

    await page.goto(`${baseURL}/user`);
    await page.waitForURL(`${baseURL}/`);
    await expect(teacherHomeHeading(page)).toBeVisible();
    expect(navigations.urls()).toEqual([`${baseURL}/user`, `${baseURL}/`]);
    await page.goBack();

    // the entry of /user was replaced: back is the home page of before
    await expect(teacherHomeHeading(page)).toBeVisible();
    expect(new URL(page.url()).pathname).toBe("/");
    expect(await storedValue(page, authenticationKey)).toMatchObject({
      role: "TEACHER",
      authenticationToken: expect.any(String),
    });
  });
});

test.describe("an admin", () => {
  test.beforeEach(async ({ context }) => {
    await seedAdminOnce(context);
  });

  test("can open the page of a student", async ({
    browser,
    page,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);

    await page.goto(`${baseURL}${paths(lesson).solve}`);

    await expect(page.locator("iframe")).toHaveCount(1);
    expect(new URL(page.url()).pathname).toBe(paths(lesson).solve);
  });

  test("on a page of admins is sent home when another tab changes the role to teacher, without a reload", async ({
    context,
    page,
    baseURL,
  }) => {
    await page.goto(`${baseURL}/user`);
    await expect(heading(page, pageHeadings["/user"])).toBeVisible();
    const second = await context.newPage();
    await second.goto(`${baseURL}/impressum`);

    await changeStoredState(second, { role: "TEACHER" });

    await page.waitForURL(`${baseURL}/`);
    await expect(teacherHomeHeading(page)).toBeVisible();
    await expect(adminHomeHeading(page)).toHaveCount(0);
  });
});

test.describe("a user on a page of teachers", () => {
  test.afterEach(async () => {
    await closeStudents();
  });

  test("is sent to the login page when another tab stores the sign-in of a student, without a reload", async ({
    browser,
    context,
    page,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const student = await joinAsStudent(browser, lesson, { stub: true });
    const studentState = await student.evaluate(
      (key) => window.localStorage.getItem(key)!,
      authenticationKey,
    );
    await context.addInitScript(
      ({ key, value }) => {
        if (
          window.location.hostname === "localhost" &&
          !window.sessionStorage.getItem("seededAdmin")
        ) {
          window.sessionStorage.setItem("seededAdmin", "yes");
          window.localStorage.setItem(key, value);
        }
      },
      { key: authenticationKey, value: storedAdminState() },
    );
    await page.goto(`${baseURL}/class`);
    await expect(heading(page, pageHeadings["/class"])).toBeVisible();
    const second = await context.newPage();
    await second.goto(`${baseURL}/impressum`);

    await second.evaluate(
      ({ key, value }) => window.localStorage.setItem(key, value),
      { key: authenticationKey, value: studentState },
    );

    await expectLoginRedirect(page, baseURL!, "/class");
  });
});
