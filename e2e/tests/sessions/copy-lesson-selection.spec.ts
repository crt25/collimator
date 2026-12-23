import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  countRequests,
  createStoredClass,
  createStoredLesson,
  expectKnownDefect,
  isCopyRequest,
  openList,
  unique,
} from "./copy-lesson-helpers";

test.describe("/class/{id}/session copy dialog: choosing", () => {
  let targetId: number;
  let firstId: number;
  let secondId: number;
  let firstName: string;
  let secondName: string;
  let firstLesson: number;
  let secondLesson: number;

  test.beforeEach(async ({ context, request, apiURL }) => {
    await useAdminUser(context);
    firstName = unique("choose first");
    secondName = unique("choose second");
    targetId = await createStoredClass(
      request,
      apiURL,
      unique("choose target"),
    );
    firstId = await createStoredClass(request, apiURL, firstName);
    secondId = await createStoredClass(request, apiURL, secondName);
    firstLesson = (
      await createStoredLesson(request, apiURL, {
        classId: firstId,
        title: unique("choose lesson of first"),
      })
    ).sessionId;
    secondLesson = (
      await createStoredLesson(request, apiURL, {
        classId: secondId,
        title: unique("choose lesson of second"),
      })
    ).sessionId;
  });

  test("clears the chosen lesson when another class is chosen", async ({
    page,
    baseURL,
  }) => {
    const copy = await openList(page, baseURL!, targetId);
    await copy.open();
    await copy.choose(firstId, firstLesson);
    await expect(copy.confirmButton).toBeEnabled();

    await copy.classSelect.choose(secondId);

    await expect(copy.classSelect.text).toHaveText(secondName);
    await expect(copy.lessonSelect.text).toHaveText("Select a lesson");
    await expect
      .poll(() => copy.lessonSelect.ids())
      .toEqual([secondLesson.toString()]);
    await copy.lessonSelect.choose(secondLesson);
    await expect(copy.lessonSelect.text).not.toHaveText("Select a lesson");
    await expect(copy.confirmButton).toBeEnabled();
  });

  test("disables Copy when another class is chosen and no lesson of it is chosen yet", async ({
    page,
    baseURL,
  }) => {
    const requests = countRequests(page, isCopyRequest);
    const copy = await openList(page, baseURL!, targetId);
    await copy.open();
    // control: with only a class chosen, Copy is disabled
    await copy.classSelect.choose(secondId);
    await expect(copy.confirmButton).toBeDisabled();
    await copy.choose(firstId, firstLesson);
    await expect(copy.confirmButton).toBeEnabled();

    await copy.classSelect.choose(secondId);
    await expect(copy.lessonSelect.text).toHaveText("Select a lesson");

    // known defect: the form still counts as valid after the lesson was
    // cleared, so Copy stays enabled with only a class chosen
    await expectKnownDefect(
      expect(copy.confirmButton).toBeDisabled({ timeout: 1500 }),
    );
    // a click on the enabled button sends nothing
    await copy.confirmButton.click();
    await expect(copy.modal).toBeVisible();
    expect(requests.count()).toBe(0);
  });

  test("returns to the disabled lesson select when the class is cleared", async ({
    page,
    baseURL,
  }) => {
    const copy = await openList(page, baseURL!, targetId);
    await copy.open();
    await copy.choose(firstId, firstLesson);
    await expect(copy.confirmButton).toBeEnabled();

    await copy.classSelect.root.hover();
    await copy.classSelect.clearTrigger.click();

    await expect(copy.classSelect.text).toHaveText("Select a class");
    await expect(copy.lessonSelect.text).toHaveText("Select a lesson");
    await expect(copy.lessonSelect.trigger).toBeDisabled();
    await expect(copy.confirmButton).toBeDisabled();
  });

  test("enables Copy only when a class and a lesson are chosen", async ({
    page,
    baseURL,
  }) => {
    const requests = countRequests(page, isCopyRequest);
    const copy = await openList(page, baseURL!, targetId);
    await copy.open();
    await expect(copy.confirmButton).toBeDisabled();

    await copy.classSelect.choose(firstId);
    await expect(copy.lessonSelect.trigger).toBeEnabled();
    await expect(copy.confirmButton).toBeDisabled();

    await copy.lessonSelect.choose(firstLesson);
    await expect(copy.confirmButton).toBeEnabled();
    expect(requests.count()).toBe(0);
  });
});
