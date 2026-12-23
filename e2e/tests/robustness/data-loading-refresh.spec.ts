/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { ClassDetailPageModel } from "../classes/class-detail-page-model";
import { ClassFormPageModel } from "../classes/class-form-page-model";
import {
  createStoredClass,
  createStoredLesson,
} from "../sessions/session-form-fields-helpers";
import { adminHeaders } from "../task/solve-submit-helpers";
import { createStoredTask, unique } from "../task/task-list-helpers";
import { progressList } from "../../selectors";
import {
  classesPath,
  classPath,
  countRequests,
  createClassFromList,
  freezeClock,
  passInSteps,
  passSeconds,
  routeRealClasses,
  tick,
} from "./data-loading-helpers";

const solutionsPath = (classId: number, sessionId: number, taskId: number) =>
  `/api/v0/classes/${classId}/sessions/${sessionId}/task/${taskId}/solutions/student`;

test.describe("a list which is shown while others change the data", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  /** The list of the classes, shown with the classes the test asks for. */
  const openList = async (
    page: Parameters<typeof freezeClock>[0],
    baseURL: string,
    ids: number[],
  ) => {
    await page.clock.install();
    await routeRealClasses(page, (item) => ids.includes(item.id));
    const lists = countRequests(page, "GET", classesPath);
    await page.goto(`${baseURL}/class`);
    await expect(page.getByTestId(`class-${ids[0]}-name`)).toBeVisible();
    await freezeClock(page);
    // the page ignores a focus in the first seconds and a second request within
    // two: let that time pass
    await passSeconds(page, 6);

    return lists;
  };

  test("shows a class which was created elsewhere when the window gets the focus", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const first = await createStoredClass(request, apiURL, unique("first"));
    const second = await createStoredClass(request, apiURL, unique("second"));
    const ids = [first];
    await openList(page, baseURL!, ids);
    ids.push(second);
    await expect(page.getByTestId(`class-${second}-name`)).toHaveCount(0);

    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await tick(page);

    await expect(page.getByTestId(`class-${second}-name`)).toBeVisible();
    await expect(page.getByTestId(`class-${first}-name`)).toBeVisible();
  });

  test("sends one request when the window gets the focus twice in a row", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const classId = await createStoredClass(request, apiURL, unique("focus"));
    const lists = await openList(page, baseURL!, [classId]);
    const before = lists.count();

    await page.evaluate(() => {
      window.dispatchEvent(new Event("focus"));
      window.dispatchEvent(new Event("focus"));
    });
    await tick(page);
    await page.waitForResponse(
      (response) => new URL(response.url()).pathname === classesPath,
    );

    expect(lists.count()).toBe(before + 1);
  });

  test("sends one request when the window gets the focus and the connection comes back in a row", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const classId = await createStoredClass(request, apiURL, unique("both"));
    const lists = await openList(page, baseURL!, [classId]);
    const before = lists.count();

    await page.evaluate(() => {
      window.dispatchEvent(new Event("focus"));
      window.dispatchEvent(new Event("online"));
    });
    await tick(page);
    await page.waitForResponse(
      (response) => new URL(response.url()).pathname === classesPath,
    );

    expect(lists.count()).toBe(before + 1);
  });

  test("does not ask for the list again on its own", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const classId = await createStoredClass(request, apiURL, unique("quiet"));
    const lists = await openList(page, baseURL!, [classId]);
    const before = lists.count();

    await passSeconds(page, 60);
    await tick(page);

    // the page is still alive: it answers
    await expect(page.getByTestId(`class-${classId}-name`)).toBeVisible();
    expect(lists.count()).toBe(before);
  });
});

test.describe("the progress of a lesson", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  const storedLesson = async (
    request: Parameters<typeof createStoredClass>[0],
    apiURL: string,
  ) => {
    const classId = await createStoredClass(
      request,
      apiURL,
      unique("polled class"),
    );
    const taskId = await createStoredTask(request, apiURL, {
      title: unique("polled task"),
      description: "A stored description.",
    });
    const lesson = await createStoredLesson(request, apiURL, {
      classId,
      title: unique("polled lesson"),
      taskIds: [taskId],
    });

    return { classId, sessionId: lesson.sessionId, taskId };
  };

  test("is asked for again every 30 seconds", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { classId, sessionId, taskId } = await storedLesson(request, apiURL);
    const path = solutionsPath(classId, sessionId, taskId);
    await page.clock.install();
    const solutions = countRequests(page, "GET", path);

    const answered = page.waitForResponse(
      (response) => new URL(response.url()).pathname === path,
    );

    await page.goto(
      `${baseURL}/class/${classId}/session/${sessionId}/progress`,
    );
    await answered;
    await expect(page.locator(progressList)).toBeVisible();
    expect(solutions.count()).toBe(1);
    await freezeClock(page);

    // the answer came a moment ago: after 25 seconds the page has not asked yet
    await passInSteps(page, 25);
    await expect(page.locator(progressList)).toBeVisible();
    expect(solutions.count()).toBe(1);

    await passInSteps(page, 15);

    await expect.poll(() => solutions.count()).toBe(2);
    await expect(page.locator(progressList)).toBeVisible();
  });

  test("is asked for again after the next 30 seconds as well", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { classId, sessionId, taskId } = await storedLesson(request, apiURL);
    const path = solutionsPath(classId, sessionId, taskId);
    await page.clock.install();
    const solutions = countRequests(page, "GET", path);

    const answered = page.waitForResponse(
      (response) => new URL(response.url()).pathname === path,
    );

    await page.goto(
      `${baseURL}/class/${classId}/session/${sessionId}/progress`,
    );
    await answered;
    await expect(page.locator(progressList)).toBeVisible();
    expect(solutions.count()).toBe(1);
    await freezeClock(page);

    const second = page.waitForResponse(
      (response) => new URL(response.url()).pathname === path,
    );
    await passInSteps(page, 40);
    await second;
    expect(solutions.count()).toBe(2);
    const third = page.waitForResponse(
      (response) => new URL(response.url()).pathname === path,
    );
    await passInSteps(page, 40);
    await third;

    await expect.poll(() => solutions.count()).toBe(3);
  });
});

test.describe("the class list after a change made in the app", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("shows a class which was created in the app without loading the page again", async ({
    page,
    baseURL,
  }) => {
    const name = unique("created in the app");
    let loads = 0;
    page.on("load", () => loads++);
    await routeRealClasses(page, (item) => item.name === name);
    await page.goto(`${baseURL}/class`);
    await expect(page.getByTestId("class-list")).toBeVisible();

    await createClassFromList(page, name);

    await expect(
      page.locator("[data-testid^='class-'][data-testid$='-name']", {
        hasText: name,
      }),
    ).toHaveCount(1);
    expect(loads).toBe(1);
  });

  test("no longer shows a class which was deleted in the app", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const name = unique("deleted in the app");
    const classId = await createStoredClass(request, apiURL, name);
    let loads = 0;
    page.on("load", () => loads++);
    await routeRealClasses(page, (item) => item.id === classId);
    await page.goto(`${baseURL}/class`);
    await expect(page.getByTestId(`class-${classId}-name`)).toBeVisible();
    await page.getByTestId(`class-${classId}-details-button`).click();
    const detail = await ClassDetailPageModel.create(page, classId);

    await detail.deleteAndConfirm(classId);

    await page.waitForURL(
      (url) => url.pathname.replace(/\/$/, "") === "/class",
    );
    await expect(page.getByTestId("class-list")).toBeVisible();
    await expect(page.getByTestId(`class-${classId}-name`)).toHaveCount(0);
    expect(loads).toBe(1);
  });

  test("shows the new name of a class which was renamed in the app", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const classId = await createStoredClass(request, apiURL, unique("old"));
    const newName = unique("renamed");
    let loads = 0;
    page.on("load", () => loads++);
    await routeRealClasses(page, (item) => item.id === classId);
    await page.goto(`${baseURL}/class`);
    await expect(page.getByTestId(`class-${classId}-name`)).toBeVisible();
    await page.getByTestId(`class-${classId}-details-button`).click();
    const form = await ClassFormPageModel.create(page);
    await form.inputs.className.fill(newName);

    await form.submitButton.click();

    await expect(page.getByText("Successfully saved changes")).toBeVisible();
    await page.getByRole("link", { name: "Classes" }).click();
    await page.waitForURL(
      (url) => url.pathname.replace(/\/$/, "") === "/class",
    );
    await expect(page.getByTestId(`class-${classId}-name`)).toHaveText(newName);
    expect(loads).toBe(1);
  });

  test("does not ask for a class again when another class is created", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const classId = await createStoredClass(request, apiURL, unique("cached"));
    const otherName = unique("other");
    await routeRealClasses(
      page,
      (item) => item.id === classId || item.name === otherName,
    );
    await page.goto(`${baseURL}/class`);
    await expect(page.getByTestId(`class-${classId}-name`)).toBeVisible();
    await page.getByTestId(`class-${classId}-details-button`).click();
    await ClassFormPageModel.create(page);
    await page.getByRole("link", { name: "Classes" }).click();
    await page.waitForURL(
      (url) => url.pathname.replace(/\/$/, "") === "/class",
    );
    await expect(page.getByTestId(`class-${classId}-name`)).toBeVisible();
    const asked = countRequests(page, "GET", classPath(classId));

    await createClassFromList(page, otherName);
    await expect(
      page.locator("[data-testid^='class-'][data-testid$='-name']", {
        hasText: otherName,
      }),
    ).toHaveCount(1);

    // the detail of the first class is in the cache and is left as it is
    expect(asked.count()).toBe(0);
  });
});

test.describe("/user", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("pages through every user of the answer", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const real = await request.get(`${apiURL}/api/v0/users`, {
      headers: adminHeaders(),
    });
    const users: { id: number; name: string }[] = await real.json();
    const many = Array.from({ length: 12 }, (_, index) => ({
      ...users[0],
      id: 9000 + index,
      name: `paged user ${String(index).padStart(2, "0")}`,
      email: `paged.user.${index}@example.com`,
    }));
    await page.route(
      (url) => url.pathname === "/api/v0/users",
      (route) => {
        if (route.request().method() !== "GET") {
          return route.fallback();
        }

        return route.fulfill({ json: many });
      },
    );

    await page.goto(`${baseURL}/user`);

    const rows = page.locator("[data-testid=user-list] tbody tr");
    await expect(rows).toHaveCount(10);
    const next = page.getByRole("button", { name: "Next", exact: true });
    await expect(next).toBeEnabled();
    await next.click();
    await expect(rows).toHaveCount(2);
    await expect(next).toBeDisabled();
  });
});
