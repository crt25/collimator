import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { adminUser } from "../../setup/seeding/user";
import { makeWorld, tabLines, tabList, World } from "./navigation-bars-helpers";

/** The lines of a tab bar when the tab with this position (from zero) is selected. */
const lines = (names: string[], hrefs: string[], selected: number): string[] =>
  names.map(
    (name, index) =>
      `${name}${index === selected ? "*" : ""} -> ${hrefs[index]}`,
  );

const classNames = ["Class Details", "Lessons", "Students"];
const lessonNames = ["Lesson Details", "Tasks", "Progress"];
const instanceNames = [
  "Task Details",
  "Reference Solutions",
  "Students' Results",
  "Analysis",
  "Dissimilar Solutions",
  "Dissimilar Pairs",
  "Showcase",
];
const instanceParts = [
  "detail",
  "reference-solutions",
  "student",
  "analysis",
  "dissimilar-solutions",
  "dissimilar-pairs",
  "showcase",
];
const taskNames = ["Task Details", "Reference Solutions", "View Task"];
const taskParts = ["detail", "reference-solutions", "view"];

let world: World;

test.describe("the tab bars", () => {
  test.beforeEach(async ({ context, request, apiURL, workerConfig }) => {
    await useAdminUser(context);
    world = await makeWorld(request, apiURL, workerConfig);
  });

  const classHrefs = (): string[] =>
    ["detail", "session", "students"].map(
      (part) => `/class/${world.classId}/${part}`,
    );
  const lessonHrefs = (): string[] =>
    ["detail", "task", "progress"].map((part) => `${world.lessonPath}/${part}`);
  const instanceHrefs = (): string[] =>
    instanceParts.map(
      (part) => `${world.lessonPath}/task/${world.taskId}/${part}`,
    );
  const taskHrefs = (): string[] =>
    taskParts.map((part) => `/task/${world.taskId}/${part}`);

  const expectBar = async (
    page: import("@playwright/test").Page,
    names: string[],
    hrefs: string[],
    selected: number,
  ): Promise<void> => {
    await expect(tabList(page)).toHaveCount(names.length, { timeout: 20_000 });
    await expect
      .poll(() => tabLines(page))
      .toEqual(lines(names, hrefs, selected));
  };

  ["detail", "session", "students"].forEach((part, index) => {
    test(`marks the tab of the ${part} page of a class, and no other, with the prefix of the class in each target`, async ({
      page,
      baseURL,
    }) => {
      await page.goto(`${baseURL}/class/${world.classId}/${part}`);

      await expectBar(page, classNames, classHrefs(), index);
    });
  });

  test("keeps the Lessons tab selected when the address carries a query and a hash", async ({
    page,
    baseURL,
  }) => {
    await page.goto(`${baseURL}/class/${world.classId}/session?x=1#top`);

    await expectBar(page, classNames, classHrefs(), 1);
  });

  ["detail", "task", "progress"].forEach((part, index) => {
    test(`marks the tab of the ${part} page of a lesson, and no other, with the class and the lesson in each target`, async ({
      page,
      baseURL,
    }) => {
      await page.goto(`${baseURL}${world.lessonPath}/${part}`);

      await expectBar(page, lessonNames, lessonHrefs(), index);
    });
  });

  instanceParts.forEach((part, index) => {
    test(`marks the tab of the ${part} page of a task in a lesson, and no other`, async ({
      page,
      baseURL,
    }) => {
      await page.goto(
        `${baseURL}${world.lessonPath}/task/${world.taskId}/${part}`,
      );

      await expectBar(page, instanceNames, instanceHrefs(), index);
    });
  });

  test("keeps the Students' Results tab selected on the page of one student", async ({
    page,
    baseURL,
  }) => {
    await page.goto(
      `${baseURL}${world.lessonPath}/task/${world.taskId}/student/${world.studentId}`,
    );

    await expectBar(page, instanceNames, instanceHrefs(), 2);
  });

  taskParts.forEach((part, index) => {
    test(`marks the tab of the ${part} page of a task, and no other`, async ({
      page,
      baseURL,
    }) => {
      await page.goto(`${baseURL}/task/${world.taskId}/${part}`);

      await expectBar(page, taskNames, taskHrefs(), index);
    });
  });

  test("shows the one tab of the page of a user, selected", async ({
    page,
    baseURL,
  }) => {
    await page.goto(`${baseURL}/user/${adminUser.id}/detail`);

    await expectBar(
      page,
      ["User Details"],
      [`/user/${adminUser.id}/detail`],
      0,
    );
  });

  test("leads to the page of the Students tab and selects it when it is clicked", async ({
    page,
    baseURL,
  }) => {
    await page.goto(`${baseURL}/class/${world.classId}/detail`);
    await expect(tabList(page)).toHaveCount(3);

    await page.getByTestId("class-students-tab").click();

    await page.waitForURL(`${baseURL}/class/${world.classId}/students`);
    await expectBar(page, classNames, classHrefs(), 2);
  });

  test("leads to the Progress page and selects its tab when it is clicked", async ({
    page,
    baseURL,
  }) => {
    await page.goto(`${baseURL}${world.lessonPath}/detail`);
    await expect(tabList(page)).toHaveCount(3);

    await page.getByTestId("session-progress-tab").click();

    await page.waitForURL(`${baseURL}${world.lessonPath}/progress`);
    await expectBar(page, lessonNames, lessonHrefs(), 2);
  });

  test("leads to the View Task page and selects its tab when it is clicked", async ({
    page,
    baseURL,
  }) => {
    await page.goto(`${baseURL}/task/${world.taskId}/detail`);
    await expect(tabList(page)).toHaveCount(3);

    await page.getByTestId("task-instance-view-task-tab").click();

    await page.waitForURL(`${baseURL}/task/${world.taskId}/view`);
    await expectBar(page, taskNames, taskHrefs(), 2);
  });

  test("adds one history entry for one click on a tab", async ({
    page,
    baseURL,
  }) => {
    await page.goto(`${baseURL}/class/${world.classId}/detail`);
    await expect(tabList(page)).toHaveCount(3);
    await page.getByTestId("class-sessions-tab").click();
    await page.waitForURL(`${baseURL}/class/${world.classId}/session`);

    await page.goBack();

    await page.waitForURL(`${baseURL}/class/${world.classId}/detail`);
    await expectBar(page, classNames, classHrefs(), 0);
  });

  test("moves the focus to the next tab with the arrow key and leaves the page and the selected tab where they are (known quirk?)", async ({
    page,
    baseURL,
  }) => {
    await page.goto(`${baseURL}/class/${world.classId}/detail`);
    await expectBar(page, classNames, classHrefs(), 0);
    await page.getByTestId("class-details-tab").focus();

    await page.keyboard.press("ArrowRight");

    await expect(page.getByTestId("class-sessions-tab")).toBeFocused();
    await expect(page).toHaveURL(`${baseURL}/class/${world.classId}/detail`);
    await expectBar(page, classNames, classHrefs(), 0);
  });
});
