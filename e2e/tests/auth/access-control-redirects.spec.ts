import { expect, test } from "../../helpers";
import {
  closeStudents,
  getLesson,
  joinAsStudent,
  paths,
} from "../task/solve-submit-helpers";
import { expectKnownDefect } from "../task/task-form-fields-helpers";
import {
  adminHomeHeading,
  authenticationKey,
  expectLoginRedirect,
  heading,
  loginFor,
  pageHeadings,
  seedAdminOnce,
  storedValue,
  userMenu,
  watchNavigations,
} from "./access-control-helpers";
import { seedOnce } from "./auth-state-helpers";

test.describe("a visitor who is signed out", () => {
  test("is sent from a page of teachers to the login page, with the page as the address to come back to, and never sees the page", async ({
    page,
    baseURL,
  }) => {
    await page.goto(`${baseURL}/class`);

    await expectLoginRedirect(page, baseURL!, "/class");
    await expect(heading(page, pageHeadings["/class"])).toHaveCount(0);
  });

  test("is sent from the home page to the login page", async ({
    page,
    baseURL,
  }) => {
    await page.goto(`${baseURL}/`);

    await expectLoginRedirect(page, baseURL!, "/");
    await expect(adminHomeHeading(page)).toHaveCount(0);
  });

  test("is sent from a page of admins to the login page, not to the home page", async ({
    page,
    baseURL,
  }) => {
    await page.goto(`${baseURL}/user`);

    await expectLoginRedirect(page, baseURL!, "/user");
    await expect(heading(page, pageHeadings["/user"])).toHaveCount(0);
  });

  test("is sent from the page of a student to the login page", async ({
    page,
    baseURL,
  }) => {
    const route = "/class/1/session/1/task/1/solve";

    await page.goto(`${baseURL}${route}`);

    await expectLoginRedirect(page, baseURL!, route);
  });

  test("is sent to the login page with the whole address of the page to come back to, query included (known defect)", async ({
    page,
    baseURL,
  }) => {
    const route = "/class/1/session/2/task/3/detail?a=1&b=2";

    await page.goto(`${baseURL}${route}`);

    await page.waitForURL((url) => url.pathname === "/login");
    // what the barrier built: the address as it is, not encoded
    expect(page.url()).toBe(`${baseURL}/login?redirectUri=${route}`);
    const url = new URL(page.url());
    // control: the part up to the first "&" is the address the login page reads
    expect(url.searchParams.get("redirectUri")).toContain(
      "/class/1/session/2/task/3/detail",
    );
    await expectKnownDefect(
      Promise.resolve().then(() => {
        expect(url.searchParams.get("redirectUri")).toBe(route);
      }),
    );
  });

  test("can open the pages of everybody and is not sent to the login page", async ({
    page,
    baseURL,
  }) => {
    for (const [route, text] of [
      ["/impressum", /Legal Notice|Impressum|Imprint/i],
      ["/login", /Welcome to ClassMosaic!/],
    ] as const) {
      await page.goto(`${baseURL}${route}`);

      await expect(page.getByText(text).first()).toBeVisible();
      expect(new URL(page.url()).pathname).toBe(route);
    }
  });

  test("can open the join page of a lesson, which is not redirected", async ({
    page,
    baseURL,
  }) => {
    const navigations = watchNavigations(page);

    await page.goto(`${baseURL}/class/1/session/1/join`);

    await expect(page.locator("#__next")).not.toBeEmpty();
    expect(navigations.urls().every((url) => !url.includes("/login"))).toBe(
      true,
    );
    expect(new URL(page.url()).pathname).toBe("/class/1/session/1/join");
  });

  test("gets the answer of the server for an unknown address, with the status 404, and is not sent to the login page", async ({
    page,
    baseURL,
  }) => {
    const response = await page.goto(`${baseURL}/no-such-page`);

    // the server of the e2e stack answers before the app: the page is its text
    expect(response!.status()).toBe(404);
    await expect(page.getByText("Cannot GET /no-such-page")).toBeVisible();
    expect(new URL(page.url()).pathname).toBe("/no-such-page");
  });
});

test.describe("the pages the server sends", () => {
  test("hold nothing of a page of teachers, and the whole page for everybody", async ({
    request,
    baseURL,
  }) => {
    const home = await (await request.get(`${baseURL}/`)).text();
    const classes = await (await request.get(`${baseURL}/class`)).text();
    const login = await (await request.get(`${baseURL}/login`)).text();
    const imprint = await (await request.get(`${baseURL}/impressum`)).text();

    expect(home).not.toContain("Admin Dashboard");
    expect(home).not.toContain("Teacher Dashboard");
    expect(classes).not.toContain("Class Manager");
    expect(login).toContain("Welcome to ClassMosaic!");
    expect(imprint).toContain("<h");
    expect(imprint.length).toBeGreaterThan(home.length);
  });
});

test.describe("a user who is signed in", () => {
  test.beforeEach(async ({ context }) => {
    await seedAdminOnce(context);
  });

  test("opening a deep link stays on it: the page waits for the stored state and never goes to the login page", async ({
    page,
    baseURL,
  }) => {
    const navigations = watchNavigations(page);

    await page.goto(`${baseURL}/task`);

    await expect(heading(page, pageHeadings["/task"])).toBeVisible();
    await expect(userMenu(page)).toBeVisible();
    expect(navigations.urls()).toEqual([`${baseURL}/task`]);
  });

  test("an admin can open every kind of page", async ({ page, baseURL }) => {
    for (const route of ["/class", "/task", "/user"] as const) {
      await page.goto(`${baseURL}${route}`);

      await expect(heading(page, pageHeadings[route])).toBeVisible();
      expect(new URL(page.url()).pathname).toBe(route);
    }
    await page.goto(`${baseURL}/user/create`);
    await expect(page.getByTestId("user-form")).toBeVisible();
    expect(new URL(page.url()).pathname).toBe("/user/create");
    await page.goto(`${baseURL}/`);
    await expect(adminHomeHeading(page)).toBeVisible();
  });

  test("gets the answer of the server for an unknown address, without a redirect", async ({
    page,
    baseURL,
  }) => {
    const response = await page.goto(`${baseURL}/no-such-page`);

    // the server of the e2e stack answers before the app: the page is its text
    expect(response!.status()).toBe(404);
    await expect(page.getByText("Cannot GET /no-such-page")).toBeVisible();
    expect(new URL(page.url()).pathname).toBe("/no-such-page");
  });
});

test.describe("a student with a login which has no token of the session", () => {
  test("counts as signed out: both a page of teachers and the page of a student lead to the login page", async ({
    page,
    baseURL,
  }) => {
    const stored = {
      version: "2",
      isAnonymous: false,
      idToken: "an id token",
      role: "STUDENT",
      name: "A Student",
    };
    await seedOnce(page, { [authenticationKey]: JSON.stringify(stored) });

    await page.goto(`${baseURL}/class`);
    await expectLoginRedirect(page, baseURL!, "/class");

    const solve = "/class/1/session/1/task/1/solve";
    await page.goto(`${baseURL}${solve}`);
    await page.waitForURL(loginFor(baseURL!, solve));
    expect(await storedValue(page, authenticationKey)).toEqual(stored);
  });
});

test.describe("a student who has joined a lesson", () => {
  test.afterEach(async () => {
    await closeStudents();
  });

  test("can open the page of the student and the pages of everybody", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinAsStudent(browser, lesson, { stub: true });
    expect(new URL(page.url()).pathname).toBe(paths(lesson).solve);

    await page.goto(`${baseURL}/impressum`);
    await expect(
      page.getByText(/Impressum|Legal Notice|Imprint/i).first(),
    ).toBeVisible();
    expect(new URL(page.url()).pathname).toBe("/impressum");
    await page.goto(`${baseURL}/login`);
    await expect(page.getByTestId("signin-button")).toBeVisible();
    expect(new URL(page.url()).pathname).toBe("/login");
  });

  test("is sent from every other protected page to the login page and stays signed in", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinAsStudent(browser, lesson, { stub: true });
    const before = (await storedValue(page, authenticationKey)) as Record<
      string,
      unknown
    >;

    for (const route of ["/", "/class", "/task"]) {
      await page.goto(`${baseURL}${route}`);

      await expectLoginRedirect(page, baseURL!, route);
      const stored = (await storedValue(page, authenticationKey)) as Record<
        string,
        unknown
      >;
      expect(stored.role).toBe("STUDENT");
      expect(stored.authenticationToken).toBe(before.authenticationToken);
    }
  });

  test("is sent from a page of admins first home and then to the login page, which does not name the page (known quirk?)", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinAsStudent(browser, lesson, { stub: true });
    const navigations = watchNavigations(page);

    await page.goto(`${baseURL}/user`);

    // a signed-in user on an admin page is sent home, where a student is not
    // allowed either: the address to come back to is "/", not "/user"
    await expectLoginRedirect(page, baseURL!, "/");
    expect(navigations.urls()).toEqual([
      `${baseURL}/user`,
      `${baseURL}/`,
      `${baseURL}/login?redirectUri=/`,
    ]);
  });
});
