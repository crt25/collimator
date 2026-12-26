import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { adminUser } from "../../setup/seeding/user";
import { closeStudents } from "../task/solve-submit-helpers";
import {
  createActionsSetup,
  lessonPages,
  openLessonPage,
  openShare,
  linkInput,
  trigger,
} from "../sessions/session-actions-helpers";
import { SessionListPageModel } from "../sessions/session-list-page-model";
import { fingerprintOfPoint } from "./teacher-key-crypto-helpers";

const keyOf = (link: string): string | null =>
  new URL(link).searchParams.get("key");

test.describe("the fingerprint in the share link of a lesson", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test.afterEach(async () => {
    await closeStudents();
  });

  test("is the SHA-512 over x@y of the public key of the teacher", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createActionsSetup(request, apiURL);
    await page.goto(`${baseURL}/class/${setup.classId}/session`);
    const list = await SessionListPageModel.create(page);

    const link = await list.getSessionLink(setup.lessons[0].sessionId);

    expect(keyOf(link)).toBe(await fingerprintOfPoint(adminUser.publicKey));
  });

  test("is the same in the list, on every page of the lesson and after a reload", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createActionsSetup(request, apiURL);
    const lesson = setup.lessons[0];
    const expected = await fingerprintOfPoint(adminUser.publicKey);
    await page.goto(`${baseURL}/class/${setup.classId}/session`);
    const list = await SessionListPageModel.create(page);
    const found = [keyOf(await list.getSessionLink(lesson.sessionId))];

    for (const which of lessonPages) {
      await openLessonPage(page, baseURL!, lesson, which);
      await openShare(page, lesson.sessionId);
      found.push(keyOf(await linkInput(page).inputValue()));
    }
    await page.reload();
    await expect(trigger(page, lesson.sessionId)).toBeVisible({
      timeout: 20_000,
    });
    await openShare(page, lesson.sessionId);
    found.push(keyOf(await linkInput(page).inputValue()));

    expect(found).toEqual(found.map(() => expected));
  });

  test("has 86 base64url characters, without padding", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const setup = await createActionsSetup(request, apiURL);
    await page.goto(`${baseURL}/class/${setup.classId}/session`);
    const list = await SessionListPageModel.create(page);

    const link = await list.getSessionLink(setup.lessons[0].sessionId);

    expect(keyOf(link)).toMatch(/^[A-Za-z0-9_-]{86}$/);
  });
});
