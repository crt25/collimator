import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  createStoredClass,
  createStoredLesson,
  deleteClass,
  deleteLesson,
  openList,
  unique,
} from "./copy-lesson-helpers";

test.describe("/class/{id}/session copy dialog: the form", () => {
  let targetId: number;
  let sourceId: number;
  let otherId: number;
  let names: { target: string; source: string; other: string };

  test.beforeEach(async ({ context, request, apiURL }) => {
    await useAdminUser(context);
    names = {
      target: unique("copy target"),
      source: unique("copy source"),
      other: unique("copy other"),
    };
    targetId = await createStoredClass(request, apiURL, names.target);
    sourceId = await createStoredClass(request, apiURL, names.source);
    otherId = await createStoredClass(request, apiURL, names.other);
  });

  test("opens with an empty form: class select ready, lesson select disabled, Copy disabled", async ({
    page,
    baseURL,
  }) => {
    const copy = await openList(page, baseURL!, targetId);
    await expect(copy.modal).toBeHidden();

    await copy.open();

    await expect(copy.title).toBeVisible();
    await expect(copy.description).toBeVisible();
    await expect(copy.modal.getByText("Class", { exact: true })).toBeVisible();
    await expect(copy.modal.getByText("Lesson", { exact: true })).toBeVisible();
    await expect(copy.classSelect.text).toHaveText("Select a class");
    await expect(copy.classSelect.trigger).toBeEnabled();
    await expect(copy.lessonSelect.text).toHaveText("Select a lesson");
    await expect(copy.lessonSelect.trigger).toBeDisabled();
    await expect(copy.confirmButton).toBeDisabled();
    await expect(copy.cancelButton).toBeEnabled();
  });

  test("offers the button and opens the dialog also for a class without lessons", async ({
    page,
    baseURL,
  }) => {
    const copy = await openList(page, baseURL!, targetId);
    await expect(page.getByTestId("empty-state-content")).toBeVisible();
    await expect(copy.openButton).toBeVisible();
    await expect(copy.openButton).toHaveText("Copy Existing Lesson");

    await copy.open();

    await expect(copy.classSelect.trigger).toBeEnabled();
  });

  test("lists every class by name, the class of the list included", async ({
    page,
    baseURL,
  }) => {
    const copy = await openList(page, baseURL!, targetId);
    await copy.open();

    await expect
      .poll(() => copy.classSelect.ids())
      .toEqual(
        expect.arrayContaining([
          targetId.toString(),
          sourceId.toString(),
          otherId.toString(),
        ]),
      );
    await copy.classSelect.trigger.click();
    for (const [id, name] of [
      [targetId, names.target],
      [sourceId, names.source],
      [otherId, names.other],
    ] as const) {
      await expect(copy.classSelect.option(id)).toHaveText(name);
    }
  });

  test("does not offer a class which was deleted", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await deleteClass(request, apiURL, otherId);

    const copy = await openList(page, baseURL!, targetId);
    await copy.open();

    await expect
      .poll(() => copy.classSelect.ids())
      .toEqual(expect.arrayContaining([targetId.toString()]));
    expect(await copy.classSelect.ids()).not.toContain(otherId.toString());
    await expect(copy.classSelect.option(otherId)).toHaveCount(0);
    await expect(copy.classSelect.option(sourceId)).toHaveCount(1);
  });

  test("lists the lessons of the chosen class by title and enables the lesson select", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const first = await createStoredLesson(request, apiURL, {
      classId: sourceId,
      title: unique("copy first lesson"),
    });
    const second = await createStoredLesson(request, apiURL, {
      classId: sourceId,
      title: unique("copy second lesson"),
    });
    const foreign = await createStoredLesson(request, apiURL, {
      classId: otherId,
      title: unique("copy foreign lesson"),
    });

    const copy = await openList(page, baseURL!, targetId);
    await copy.open();
    await copy.classSelect.choose(sourceId);

    await expect(copy.classSelect.text).toHaveText(names.source);
    await expect(copy.lessonSelect.trigger).toBeEnabled();
    await expect(copy.lessonSelect.text).toHaveText("Select a lesson");
    await expect
      .poll(async () => (await copy.lessonSelect.ids()).sort())
      .toEqual([first.sessionId, second.sessionId].map(String).sort());
    await copy.lessonSelect.trigger.click();
    await expect(copy.lessonSelect.option(first.sessionId)).toHaveText(
      first.title,
    );
    await expect(copy.lessonSelect.option(second.sessionId)).toHaveText(
      second.title,
    );
    await expect(copy.modal.getByText(foreign.title)).toHaveCount(0);
  });

  test("says that a class has no lessons instead of offering a lesson select", async ({
    page,
    baseURL,
  }) => {
    const copy = await openList(page, baseURL!, targetId);
    await copy.open();

    await copy.classSelect.choose(sourceId);

    await expect(copy.noLessons).toBeVisible();
    await expect(copy.lessonSelect.root).toHaveCount(0);
    await expect(copy.confirmButton).toBeDisabled();
  });

  test("does not offer a lesson which was deleted", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const kept = await createStoredLesson(request, apiURL, {
      classId: sourceId,
      title: unique("copy kept lesson"),
    });
    const removed = await createStoredLesson(request, apiURL, {
      classId: sourceId,
      title: unique("copy removed lesson"),
    });
    await deleteLesson(request, apiURL, sourceId, removed.sessionId);

    const copy = await openList(page, baseURL!, targetId);
    await copy.open();
    await copy.classSelect.choose(sourceId);

    await expect
      .poll(() => copy.lessonSelect.ids())
      .toEqual([kept.sessionId.toString()]);
    await expect(copy.modal.getByText(removed.title)).toHaveCount(0);
  });
});
