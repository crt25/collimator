import { Locator } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { SessionFormFieldsPageModel } from "../sessions/session-form-fields-page-model";
import {
  allBadges,
  chooseFrench,
  createLessonClass,
  createStoredLesson,
  createStoredTasks,
  joinLessonAsStudent,
  openLessonCreate,
  openLessonDetail,
  openOptionIds,
  openOptions,
  openList,
  showOnlyTasks,
  unique,
  valueText,
} from "./form-selects-and-inputs-helpers";

const addTaskLabel = (form: SessionFormFieldsPageModel): Locator =>
  form.inputs.addTaskSelect.locator('[data-part="label"]');

const sharingBadge = (form: SessionFormFieldsPageModel): Locator =>
  form.badge("sharingType");

test.describe("selects of the lesson form", () => {
  let classId: number;
  let taskIds: number[];
  let titles: string[];

  test.beforeEach(async ({ context, request, apiURL }) => {
    await useAdminUser(context);
    classId = await createLessonClass(request, apiURL, unique("fsi class"));
    titles = [unique("fsi task a"), unique("fsi task b")];
    taskIds = await createStoredTasks(request, apiURL, titles);
  });

  test("offers the empty option first, then the tasks by title", async ({
    page,
    baseURL,
  }) => {
    await showOnlyTasks(page, taskIds);
    const form = await openLessonCreate(page, baseURL!, classId);

    await expect(addTaskLabel(form)).toHaveText("Add Task");
    await expect(form.addTaskText).toHaveText("Select a task to add");

    await form.inputs.addTaskSelect.locator('[data-part="trigger"]').click();

    await expect(openOptions(page)).toHaveCount(3);
    expect(await openOptionIds(page)).toEqual(["-1", ...taskIds.map(String)]);
    await expect(openOptions(page)).toHaveText([
      "Select a task to add",
      titles[0],
      titles[1],
    ]);
  });

  test("removes a chosen task from the options and goes back to the empty option", async ({
    page,
    baseURL,
  }) => {
    await showOnlyTasks(page, taskIds);
    const form = await openLessonCreate(page, baseURL!, classId);

    await form.setTask(String(taskIds[0]));

    await expect(form.selectedItem(taskIds[0])).toBeVisible();
    await expect(form.addTaskText).toHaveText("Select a task to add");
    await form.inputs.addTaskSelect.locator('[data-part="trigger"]').click();
    await expect(openOptions(page)).toHaveCount(2);
    expect(await openOptionIds(page)).toEqual(["-1", String(taskIds[1])]);
  });

  test("hides the select when every task is chosen", async ({
    page,
    baseURL,
  }) => {
    await showOnlyTasks(page, taskIds);
    const form = await openLessonCreate(page, baseURL!, classId);
    await expect(form.inputs.addTaskSelect).toBeVisible();

    await form.setTask(String(taskIds[0]));
    await expect(form.inputs.addTaskSelect).toBeVisible();
    await form.setTask(String(taskIds[1]));

    await expect(form.selectedItems).toHaveCount(2);
    await expect(form.inputs.addTaskSelect).toBeHidden();
  });

  test("shows the select again when a chosen task is removed", async ({
    page,
    baseURL,
  }) => {
    await showOnlyTasks(page, taskIds);
    const form = await openLessonCreate(page, baseURL!, classId);
    await form.setTask(String(taskIds[0]));
    await form.setTask(String(taskIds[1]));
    await expect(form.inputs.addTaskSelect).toBeHidden();

    await form.removeTask(taskIds[0]);

    await expect(form.selectedItems).toHaveCount(1);
    await expect(form.inputs.addTaskSelect).toBeVisible();
    await form.inputs.addTaskSelect.locator('[data-part="trigger"]').click();
    await expect(openOptions(page)).toHaveCount(2);
    expect(await openOptionIds(page)).toEqual(["-1", String(taskIds[0])]);
  });

  test("hides the select from the start when the library has no task", async ({
    page,
    baseURL,
  }) => {
    await showOnlyTasks(page, []);
    const form = await openLessonCreate(page, baseURL!, classId);

    await expect(form.inputs.sharingType).toBeVisible();
    await expect(form.inputs.addTaskSelect).toBeHidden();
    await expect(addTaskLabel(form)).toBeHidden();
  });

  test("starts the sharing type empty and offers Anonymous and Private", async ({
    page,
    baseURL,
  }) => {
    const form = await openLessonCreate(page, baseURL!, classId);

    await expect(form.sharingTypeText).toHaveText("");

    await form.sharingTypeTrigger.click();

    await expect(openOptions(page)).toHaveCount(2);
    expect(await openOptionIds(page)).toEqual(["anonymous", "private"]);
    await expect(openOptions(page)).toHaveText(["Anonymous", "Private"]);
  });

  test("shows the stored sharing type and marks the label while it differs", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await createStoredLesson(request, apiURL, {
      classId,
      title: unique("fsi lesson"),
      isAnonymous: true,
    });
    const form = await openLessonDetail(page, baseURL!, lesson);

    await expect(form.sharingTypeText).toHaveText("Anonymous");
    await expect(sharingBadge(form)).toHaveCount(0);

    await form.setSessionSharingType(false);

    await expect(form.sharingTypeText).toHaveText("Private");
    await expect(sharingBadge(form)).toHaveCount(1);
    await expect(form.badge("title")).toHaveCount(0);

    await form.setSessionSharingType(true);

    await expect(form.sharingTypeText).toHaveText("Anonymous");
    await expect(sharingBadge(form)).toHaveCount(0);
  });

  test("cannot be opened while the lesson has a student", async ({
    page,
    baseURL,
    request,
    apiURL,
    browser,
  }) => {
    const lesson = await createStoredLesson(request, apiURL, {
      classId,
      title: unique("fsi locked"),
      taskIds: [taskIds[0]],
      isAnonymous: true,
    });
    await joinLessonAsStudent(browser, page, baseURL!, lesson);
    const form = await openLessonDetail(page, baseURL!, lesson);

    await expect(form.sharingTypeTrigger).toBeDisabled();
    await expect(form.sharingTypeText).toHaveText("Anonymous");

    // a disabled trigger takes no click: press the place where it is
    const box = (await form.sharingTypeTrigger.boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);

    await expect(openList(page)).toHaveCount(0);
    await expect(form.sharingTypeText).toHaveText("Anonymous");
  });

  test("shows the labels, the options and the mark in the language of the header", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await createStoredLesson(request, apiURL, {
      classId,
      title: unique("fsi french"),
      isAnonymous: true,
    });
    await showOnlyTasks(page, taskIds);
    const form = await openLessonDetail(page, baseURL!, lesson);
    await chooseFrench(page);

    await expect(addTaskLabel(form)).toHaveText("Ajouter une activité");
    await expect(form.addTaskText).toHaveText(
      "Sélectionner une activité à ajouter",
    );
    await expect(form.sharingTypeText).toHaveText("Anonyme");

    await form.sharingTypeTrigger.click();
    await expect(openOptions(page)).toHaveText(["Anonyme", "Privé"]);
    await page.getByTestId("select-option-private").click();

    await expect(form.sharingTypeText).toHaveText("Privé");
    await expect(
      form.inputs.sharingType
        .locator('[data-part="label"]')
        .getByText("Modifié", { exact: true }),
    ).toHaveCount(1);
    await expect(allBadges(form.form)).toHaveCount(0);
  });

  test("has a hidden select with the name of the field for the sharing type and none with a name for the task select", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await createStoredLesson(request, apiURL, {
      classId,
      title: unique("fsi hidden"),
      isAnonymous: false,
    });
    const form = await openLessonDetail(page, baseURL!, lesson);
    const sharing = form.inputs.sharingType.locator("select");
    const addTask = form.inputs.addTaskSelect.locator("select");

    await expect(sharing).toHaveCount(1);
    await expect(sharing).toHaveAttribute("name", "sharingType");
    await expect(sharing).toHaveValue("private");
    await expect(valueText(form.inputs.sharingType)).toHaveText("Private");
    await expect(addTask).toHaveCount(1);
    await expect(addTask).not.toHaveAttribute("name", /.*/);
  });
});
