import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { adminUser } from "../../setup/seeding/user";
import { createStoredClass } from "../classes/class-update-helpers";
import { uniqueName } from "../classes/class-update-helpers";
import {
  crumbLines,
  holdAnswer,
  makeWorld,
  expectKnownDefect,
  readCrumbs,
  tabList,
  trail,
  waitForCrumbs,
  World,
} from "./navigation-bars-helpers";

const home = "Home -> /";

let world: World;

test.describe("the breadcrumb trail", () => {
  test.beforeEach(async ({ context, request, apiURL, workerConfig }) => {
    await useAdminUser(context);
    world = await makeWorld(request, apiURL, workerConfig);
  });

  const classCrumbs = (): string[] => [
    home,
    "Classes -> /class",
    `${world.className} -> /class/${world.classId}/detail`,
  ];
  const lessonCrumbs = (): string[] => [
    ...classCrumbs(),
    `Lessons -> /class/${world.classId}/session`,
    `${world.lessonTitle} -> ${world.lessonPath}/progress`,
  ];

  for (const [path, section, target] of [
    ["/class", "Classes", "/class"],
    ["/task", "Tasks", "/task"],
    ["/user", "Users", "/user"],
    ["/class/create", "Classes", "/class"],
    ["/task/create", "Tasks", "/task"],
    ["/user/create", "Users", "/user"],
  ]) {
    test(`shows Home and ${section}, and no tab bar, on ${path}`, async ({
      page,
      baseURL,
    }) => {
      await page.goto(`${baseURL}${path}`);

      await waitForCrumbs(page, section);
      expect(await crumbLines(page)).toEqual([home, `${section} -> ${target}`]);
      await expect(tabList(page)).toHaveCount(0);
    });
  }

  for (const part of ["detail", "session", "students"]) {
    test(`shows Home, Classes and the name of the class, linked to its details, on the ${part} page of the class`, async ({
      page,
      baseURL,
    }) => {
      await page.goto(`${baseURL}/class/${world.classId}/${part}`);

      await waitForCrumbs(page, world.className);
      expect(await crumbLines(page)).toEqual(classCrumbs());
    });
  }

  for (const part of ["detail", "task", "progress"]) {
    test(`adds Lessons and the title of the lesson, linked to its progress, on the ${part} page of a lesson`, async ({
      page,
      baseURL,
    }) => {
      await page.goto(`${baseURL}${world.lessonPath}/${part}`);

      await waitForCrumbs(page, world.lessonTitle);
      expect(await crumbLines(page)).toEqual(lessonCrumbs());
    });
  }

  for (const part of [
    "detail",
    "reference-solutions",
    "student",
    "analysis",
    "dissimilar-solutions",
    "dissimilar-pairs",
    "showcase",
  ]) {
    test(`adds Tasks, and no crumb for the task itself, on the ${part} page of a task in a lesson`, async ({
      page,
      baseURL,
    }) => {
      await page.goto(
        `${baseURL}${world.lessonPath}/task/${world.taskId}/${part}`,
      );

      await waitForCrumbs(page, "Tasks");
      expect(await crumbLines(page)).toEqual([
        ...lessonCrumbs(),
        `Tasks -> ${world.lessonPath}/task`,
      ]);
    });
  }

  test("shows the same crumbs on the page of one student of the task", async ({
    page,
    baseURL,
  }) => {
    await page.goto(
      `${baseURL}${world.lessonPath}/task/${world.taskId}/student/${world.studentId}`,
    );

    await waitForCrumbs(page, "Tasks");
    expect(await crumbLines(page)).toEqual([
      ...lessonCrumbs(),
      `Tasks -> ${world.lessonPath}/task`,
    ]);
  });

  for (const part of ["detail", "view", "reference-solutions"]) {
    test(`shows Home, Tasks and the title of the task, linked to its details, on the ${part} page of a task`, async ({
      page,
      baseURL,
    }) => {
      await page.goto(`${baseURL}/task/${world.taskId}/${part}`);

      await waitForCrumbs(page, world.taskTitle);
      expect(await crumbLines(page)).toEqual([
        home,
        "Tasks -> /task",
        `${world.taskTitle} -> /task/${world.taskId}/detail`,
      ]);
    });
  }

  test("shows Home and Users on the page of a user, which does not name the user (known quirk?)", async ({
    page,
    baseURL,
  }) => {
    await page.goto(`${baseURL}/user/${adminUser.id}/detail`);

    await waitForCrumbs(page, "Users");
    await expect(tabList(page)).toHaveCount(1);
    expect(await crumbLines(page)).toEqual([home, "Users -> /user"]);
    await expect(trail(page)).not.toContainText(adminUser.name);
  });

  test("leads to the class list from the Classes crumb of a lesson, and to the dashboard from Home", async ({
    page,
    baseURL,
  }) => {
    await page.goto(`${baseURL}${world.lessonPath}/detail`);
    await waitForCrumbs(page, world.lessonTitle);

    await trail(page)
      .getByRole("link", { name: "Classes", exact: true })
      .click();

    await page.waitForURL(`${baseURL}/class`);
    await trail(page).getByRole("link", { name: "Home", exact: true }).click();
    await page.waitForURL(`${baseURL}/`);
    await expect(page).toHaveTitle("ClassMosaic - Admin Dashboard");
  });

  test("leads to the details of the class from the crumb of the class, and to the lesson list from Lessons", async ({
    page,
    baseURL,
  }) => {
    await page.goto(`${baseURL}${world.lessonPath}/detail`);
    await waitForCrumbs(page, world.lessonTitle);

    await trail(page)
      .getByRole("link", { name: "Lessons", exact: true })
      .click();

    await page.waitForURL(`${baseURL}/class/${world.classId}/session`);
    await trail(page)
      .getByRole("link", { name: world.className, exact: true })
      .click();
    await page.waitForURL(`${baseURL}/class/${world.classId}/detail`);
  });

  test("leads to the details of the task from the crumb of the task", async ({
    page,
    baseURL,
  }) => {
    await page.goto(`${baseURL}/task/${world.taskId}/view`);
    await waitForCrumbs(page, world.taskTitle);

    await trail(page)
      .getByRole("link", { name: world.taskTitle, exact: true })
      .click();

    await page.waitForURL(`${baseURL}/task/${world.taskId}/detail`);
  });

  test("shows the Home crumb as a link named Home with an icon, and the other crumbs as links too", async ({
    page,
    baseURL,
  }) => {
    await page.goto(`${baseURL}/task`);
    await waitForCrumbs(page, "Tasks");

    const homeLink = trail(page).getByRole("link", {
      name: "Home",
      exact: true,
    });
    await expect(homeLink).toHaveAttribute("href", "/");
    await expect(homeLink.locator("svg")).toHaveCount(1);
    for (const crumb of await readCrumbs(page)) {
      expect(crumb.kind, crumb.text).toBe("link");
    }
  });

  test("shows the name of a class as plain text when it holds markup", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const name = `<b>x</b> & "q" ${uniqueName()}`;
    const classId = await createStoredClass(request, apiURL, name);

    await page.goto(`${baseURL}/class/${classId}/detail`);

    await waitForCrumbs(page, name);
    await expect(trail(page).locator("b")).toHaveCount(0);
    expect(await crumbLines(page)).toEqual([
      home,
      "Classes -> /class",
      `${name} -> /class/${classId}/detail`,
    ]);
  });

  test("shows the whole trail of a lesson after the class has arrived, with no link to a class that is not known", async ({
    page,
    baseURL,
  }) => {
    const held = await holdAnswer(
      page,
      "GET",
      `/api/v0/classes/${world.classId}`,
    );
    await page.goto(`${baseURL}${world.lessonPath}/progress`);
    await expect.poll(() => held.seen()).toBeGreaterThan(0);

    held.release();

    await waitForCrumbs(page, world.className);
    expect(await crumbLines(page)).toEqual(lessonCrumbs());
    await expect(page.locator("a[href*=undefined]")).toHaveCount(0);
  });

  test("links the crumb of a lesson to the class of the lesson while the class is still loading", async ({
    page,
    baseURL,
  }) => {
    const held = await holdAnswer(
      page,
      "GET",
      `/api/v0/classes/${world.classId}`,
    );

    await page.goto(`${baseURL}${world.lessonPath}/progress`);

    await expect.poll(() => held.seen()).toBeGreaterThan(0);
    // control: the trail is there with Home, Classes and the lesson
    await waitForCrumbs(page, world.lessonTitle);
    expect(await crumbLines(page)).toEqual([
      home,
      "Classes -> /class",
      expect.stringContaining(world.lessonTitle),
    ]);
    // known defect: the target is built from the class which has not arrived,
    // and reads /class/undefined/session/{id}/progress
    await expectKnownDefect(
      expect(page.locator("a[href*=undefined]")).toHaveCount(0, {
        timeout: 2000,
      }),
    );
    held.release();
  });
});
