import { test } from "../../helpers";
import { useAdminUser } from "../../authentication-helpers";
import {
  anonymizeSwitch,
  toggleAnonymization,
  expect,
  infoIcon,
  lessonWithStudent,
  nameOf,
  namesOnPage,
  nicknameFor,
  openProgress,
  realName,
  showNames,
  startWithChoice,
  stored,
} from "./student-names-helpers";

test.describe("the switch of the names", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("starts with the nicknames and the switch on, and stores nothing", async ({
    page,
    baseURL,
    request,
    apiURL,
    workerConfig,
  }) => {
    const { lesson, studentId } = await lessonWithStudent(
      request,
      apiURL,
      workerConfig,
    );

    await openProgress(page, baseURL!, lesson);

    await expect(namesOnPage(page)).toHaveText(nicknameFor(studentId));
    await expect(anonymizeSwitch(page)).toBeChecked();
    expect(await stored(page)).toBeNull();
  });

  test("shows the real name at once when the switch is turned off, without a reload", async ({
    page,
    baseURL,
    request,
    apiURL,
    workerConfig,
  }) => {
    const { lesson, studentId } = await lessonWithStudent(
      request,
      apiURL,
      workerConfig,
    );
    await openProgress(page, baseURL!, lesson);
    await expect(namesOnPage(page)).toHaveText(nicknameFor(studentId));
    let loads = 0;
    page.on("load", () => loads++);

    await toggleAnonymization(page);

    await expect(anonymizeSwitch(page)).not.toBeChecked();
    await expect(namesOnPage(page)).toHaveText(realName);
    await expect(infoIcon(namesOnPage(page))).toHaveCount(0);
    expect(loads).toBe(0);
  });

  test("shows the nicknames again when the switch is turned on again", async ({
    page,
    baseURL,
    request,
    apiURL,
    workerConfig,
  }) => {
    const { lesson, studentId } = await lessonWithStudent(
      request,
      apiURL,
      workerConfig,
    );
    await openProgress(page, baseURL!, lesson);
    await toggleAnonymization(page);
    await expect(namesOnPage(page)).toHaveText(realName);

    await toggleAnonymization(page);

    await expect(anonymizeSwitch(page)).toBeChecked();
    await expect(namesOnPage(page)).toHaveText(nicknameFor(studentId));
    await expect(page.getByText(realName)).toHaveCount(0);
  });

  test("stores the choice in the browser and keeps it over a reload", async ({
    page,
    baseURL,
    request,
    apiURL,
    workerConfig,
  }) => {
    const { lesson } = await lessonWithStudent(request, apiURL, workerConfig);
    await openProgress(page, baseURL!, lesson);

    await toggleAnonymization(page);

    await expect(namesOnPage(page)).toHaveText(realName);
    expect(await stored(page)).toBe(showNames);

    await page.reload();

    await expect(anonymizeSwitch(page)).not.toBeChecked();
    await expect(namesOnPage(page)).toHaveText(realName);

    await toggleAnonymization(page);

    await expect(anonymizeSwitch(page)).toBeChecked();
    expect(await stored(page)).toBe(JSON.stringify({ showActualName: false }));
  });

  test("carries the choice to another page of the teacher", async ({
    page,
    baseURL,
    request,
    apiURL,
    workerConfig,
  }) => {
    const { lesson, studentId } = await lessonWithStudent(
      request,
      apiURL,
      workerConfig,
    );
    await openProgress(page, baseURL!, lesson);
    await expect(namesOnPage(page)).toHaveText(nicknameFor(studentId));
    await toggleAnonymization(page);
    await expect(namesOnPage(page)).toHaveText(realName);

    await page.goto(`${baseURL}/class/${lesson.classId}/students`);

    await expect(nameOf(page, studentId)).toHaveText(realName);
    await expect(anonymizeSwitch(page)).not.toBeChecked();
  });

  test("changes the names of a second tab of the same browser without a reload", async ({
    context,
    page,
    baseURL,
    request,
    apiURL,
    workerConfig,
  }) => {
    const { lesson, studentId } = await lessonWithStudent(
      request,
      apiURL,
      workerConfig,
    );
    await openProgress(page, baseURL!, lesson);
    const second = await context.newPage();
    await openProgress(second, baseURL!, lesson);
    await expect(namesOnPage(second)).toHaveText(nicknameFor(studentId));

    await toggleAnonymization(page);

    await expect(namesOnPage(page)).toHaveText(realName);
    await expect(namesOnPage(second)).toHaveText(realName);
    await expect(anonymizeSwitch(second)).not.toBeChecked();

    await toggleAnonymization(second);

    await expect(namesOnPage(page)).toHaveText(nicknameFor(studentId));
    await expect(anonymizeSwitch(page)).toBeChecked();
  });

  test("starts from a stored choice to show the names", async ({
    page,
    baseURL,
    request,
    apiURL,
    workerConfig,
  }) => {
    const { lesson } = await lessonWithStudent(request, apiURL, workerConfig);
    await startWithChoice(page, showNames);

    await openProgress(page, baseURL!, lesson);

    await expect(namesOnPage(page)).toHaveText(realName);
    await expect(anonymizeSwitch(page)).not.toBeChecked();
  });

  test("counts a stored choice without the field as nicknames, with the switch on", async ({
    page,
    baseURL,
    request,
    apiURL,
    workerConfig,
  }) => {
    const { lesson, studentId } = await lessonWithStudent(
      request,
      apiURL,
      workerConfig,
    );
    await startWithChoice(page, "{}");

    await openProgress(page, baseURL!, lesson);

    await expect(namesOnPage(page)).toHaveText(nicknameFor(studentId));
    await expect(anonymizeSwitch(page)).toBeChecked();
  });
});
