import { expect, test } from "../../helpers";
import { adminUser } from "../../setup/seeding/user";
import {
  answerWith,
  freezeClock,
  jsonAnswer,
  passSeconds,
  watchConsole,
} from "../robustness/data-loading-helpers";
import {
  closeStudents,
  getLesson,
  joinAsStudent,
  paths,
} from "../task/solve-submit-helpers";
import {
  adminHomeHeading,
  authenticationKey,
  heading,
  pageHeadings,
  seedAdminOnce,
  settle,
  signOutThroughMenu,
  storedValue,
  watchUserRequests,
} from "./access-control-helpers";

const ownUser = `/api/v0/users/${adminUser.id}`;
const failureText =
  "[useAuthExpirationCheck] Error while checking authentication expiration";

test.describe("the check whether the login of the admin is still accepted", () => {
  test.beforeEach(async ({ context }) => {
    await seedAdminOnce(context);
  });

  test("signs the user out at once when the server no longer accepts the login", async ({
    page,
    baseURL,
  }) => {
    await answerWith(page, "GET", ownUser, jsonAnswer(401));

    await page.goto(`${baseURL}/`);

    await page.waitForURL(
      (url) => url.pathname.replace(/\/$/, "") === "/login",
    );
    await expect(page.getByTestId("signin-button")).toBeVisible();
  });

  test("asks the server once when the page loads, for the user of the login and with its token", async ({
    page,
    baseURL,
  }) => {
    const asked = watchUserRequests(page);

    await page.goto(`${baseURL}/`);

    await expect(adminHomeHeading(page)).toBeVisible();
    await expect.poll(() => asked.all().length).toBe(1);
    const [request] = asked.all();
    const stored = (await storedValue(page, authenticationKey)) as {
      authenticationToken: string;
    };
    expect(new URL(request.url()).pathname).toBe(ownUser);
    expect(request.headers()["authorization"]).toBe(
      `Bearer ${stored.authenticationToken}`,
    );
  });

  test("asks again every five minutes, and not before", async ({
    page,
    baseURL,
  }) => {
    await page.clock.install();
    const asked = watchUserRequests(page);
    await page.goto(`${baseURL}/`);
    await expect(adminHomeHeading(page)).toBeVisible();
    await expect.poll(() => asked.all().length).toBe(1);
    await freezeClock(page);

    await passSeconds(page, 290);
    await settle(page);
    expect(asked.all().length).toBe(1);

    await passSeconds(page, 20);
    await expect.poll(() => asked.all().length).toBe(2);
  });

  test("signs the user out when the answer of a later check is 401", async ({
    page,
    baseURL,
  }) => {
    await page.clock.install();
    const asked = watchUserRequests(page);
    await page.goto(`${baseURL}/`);
    await expect(adminHomeHeading(page)).toBeVisible();
    await expect.poll(() => asked.all().length).toBe(1);
    await answerWith(page, "GET", ownUser, jsonAnswer(401));
    await freezeClock(page);

    await passSeconds(page, 305);
    // the sign-out loads new pages, which the frozen clock would hold
    await page.clock.resume();

    await page.waitForURL(
      (url) => url.pathname.replace(/\/$/, "") === "/login",
    );
  });

  for (const [name, answer] of [
    ["500", jsonAnswer(500)],
    ["a dropped connection", "abort"],
  ] as const) {
    test(`only reports it on the console when a later check fails with ${name}, and the page stays as it is`, async ({
      page,
      baseURL,
    }) => {
      await page.clock.install();
      const console = watchConsole(page);
      await page.goto(`${baseURL}/`);
      await expect(adminHomeHeading(page)).toBeVisible();
      await answerWith(page, "GET", ownUser, answer);
      await freezeClock(page);

      await passSeconds(page, 305);

      await expect
        .poll(
          () =>
            console.lines.filter(
              (line) =>
                line.type === "error" && line.text.includes(failureText),
            ).length,
        )
        .toBe(1);
      expect(new URL(page.url()).pathname).toBe("/");
      await expect(adminHomeHeading(page)).toBeVisible();
      await expect(page.getByTestId("user-menu")).toBeVisible();
    });
  }

  test("does not ask any more once the user has signed out", async ({
    page,
    baseURL,
  }) => {
    await page.clock.install();
    const asked = watchUserRequests(page);
    await page.goto(`${baseURL}/class`);
    await expect(heading(page, pageHeadings["/class"])).toBeVisible();
    await expect.poll(() => asked.all().length).toBe(1);

    await signOutThroughMenu(page);
    await page.waitForURL(`${baseURL}/login`);
    await freezeClock(page);
    const before = asked.all().length;
    await passSeconds(page, 305);
    await settle(page);
    await passSeconds(page, 305);
    await settle(page);

    expect(asked.all().length).toBe(before);
  });
});

test.describe("a visitor who is signed out", () => {
  test("is never checked, whatever the time", async ({ page, baseURL }) => {
    await page.clock.install();
    const asked = watchUserRequests(page);
    await page.goto(`${baseURL}/login`);
    await expect(page.getByTestId("signin-button")).toBeVisible();
    await freezeClock(page);

    await passSeconds(page, 305);
    await settle(page);
    await passSeconds(page, 305);
    await settle(page);

    expect(asked.all()).toEqual([]);
  });
});

test.describe("a student", () => {
  test.afterEach(async () => {
    await closeStudents();
  });

  test("is never checked, whatever the time", async ({
    browser,
    baseURL,
  }, testInfo) => {
    const lesson = await getLesson(browser, baseURL!, testInfo);
    const page = await joinAsStudent(browser, lesson, {
      stub: true,
      prepare: (prepared) => prepared.clock.install(),
    });
    const asked = watchUserRequests(page);
    expect(new URL(page.url()).pathname).toBe(paths(lesson).solve);
    await freezeClock(page);

    await passSeconds(page, 305);
    await settle(page);
    await passSeconds(page, 305);
    await settle(page);

    expect(asked.all()).toEqual([]);
  });
});
