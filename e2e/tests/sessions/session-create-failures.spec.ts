import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { createError, expectKnownDefect } from "./session-form-fields-helpers";
import { SessionFormFieldsPageModel } from "./session-form-fields-page-model";
import {
  Answer,
  answerWith,
  countRequests,
  createCreateSetup,
  CreateSetup,
  createdText,
  errorToast,
  expectNotShown,
  fillUnique,
  holdAnswer,
  jsonAnswer,
  leaveQuestion,
  lessonsPath,
  openCreateForm,
  readLessons,
  returnText,
  submitAndRead,
  successToast,
  tab,
  toasts,
  unique,
} from "./session-create-helpers";

test.describe("/class/{id}/session/create failures", () => {
  let setup: CreateSetup;
  let form: SessionFormFieldsPageModel;

  test.beforeEach(async ({ context, page, baseURL, request, apiURL }) => {
    await useAdminUser(context);
    setup = await createCreateSetup(request, apiURL);
    form = await openCreateForm(page, baseURL!, setup.classId);
  });

  test("shows the error, stays on the form with what was typed and stores nothing when the server fails", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await answerWith(page, "POST", lessonsPath(setup.classId), jsonAnswer(500));
    const values = await fillUnique(form, {
      anonymous: true,
      taskIds: [setup.taskIds[1], setup.taskIds[0]],
    });

    await form.submitButton.click();

    await expect(errorToast(page)).toBeVisible();
    await expect(page).toHaveURL(
      `${baseURL}/class/${setup.classId}/session/create`,
    );
    await expect(form.inputs.title).toHaveValue(values.title);
    await expect(form.inputs.description).toHaveValue(values.description);
    await expect(form.sharingTypeText).toHaveText("Anonymous");
    await expect
      .poll(() => form.getSelectedTaskIds())
      .toEqual([setup.taskIds[1], setup.taskIds[0]]);
    await expectNotShown(successToast(page));
    await expectNotShown(page.getByText(returnText));
    expect(await readLessons(request, apiURL, setup.classId)).toEqual([]);
  });

  const refusals: [string, Answer][] = [
    ["the connection drops", "abort"],
    ["the server refuses with 403", jsonAnswer(403)],
    ["the server reports a conflict", jsonAnswer(409)],
  ];

  for (const [reason, answer] of refusals) {
    test(`shows the same error and stores nothing when ${reason}`, async ({
      page,
      request,
      apiURL,
    }) => {
      await answerWith(page, "POST", lessonsPath(setup.classId), answer);
      await fillUnique(form);

      await form.submitButton.click();

      await expect(errorToast(page)).toBeVisible();
      await expect(page.getByText(createError)).toHaveCount(1);
      await expectNotShown(successToast(page));
      await expect(page).toHaveURL(/\/session\/create$/);
      expect(await readLessons(request, apiURL, setup.classId)).toEqual([]);
    });
  }

  // B11: the form is reset after the failed create, so it reads clean and
  // Submit is disabled until a field is edited, although the error text says
  // to try to save again.
  test("keeps submit enabled after a failed create so that the next submit retries (B11)", async ({
    page,
  }) => {
    await answerWith(
      page,
      "POST",
      lessonsPath(setup.classId),
      jsonAnswer(500),
      1,
    );
    await fillUnique(form);
    await form.submitButton.click();
    await expect(errorToast(page)).toBeVisible();
    await expect(form.inputs.title).not.toHaveValue("");

    await expectKnownDefect(
      expect(form.submitButton).toBeEnabled({ timeout: 1000 }),
    );
  });

  // B11 again: the form reads clean, so the typed work is not protected.
  test("asks before leaving after a failed create, as the typed work was not saved (B11)", async ({
    page,
    baseURL,
  }) => {
    await answerWith(
      page,
      "POST",
      lessonsPath(setup.classId),
      jsonAnswer(500),
      1,
    );
    await fillUnique(form);
    await form.submitButton.click();
    await expect(errorToast(page)).toBeVisible();

    await tab(page, "Lessons").click();

    await expectKnownDefect(
      expect(form.confirmationModal).toBeVisible({ timeout: 1000 }),
    );
    await expect(page).toHaveURL(`${baseURL}/class/${setup.classId}/session`);
  });

  test("creates the lesson with the next submit after a field was edited following a failed create", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const refusal = await answerWith(
      page,
      "POST",
      lessonsPath(setup.classId),
      jsonAnswer(500),
      1,
    );
    await fillUnique(form);
    await form.submitButton.click();
    await expect(errorToast(page)).toBeVisible();
    const title = unique("retried lesson");
    await form.inputs.title.fill(title);
    await expect(form.submitButton).toBeEnabled();

    const sent = await submitAndRead(page, form, setup.classId);

    expect(refusal.seen()).toBe(2);
    expect(sent.body.title).toBe(title);
    await expect(page).toHaveURL(
      `${baseURL}/class/${setup.classId}/session/${sent.id}/detail`,
    );
    await expect(toasts(page, createdText)).toHaveCount(1);
    expect(
      (await readLessons(request, apiURL, setup.classId)).map(
        (lesson) => lesson.title,
      ),
    ).toEqual([title]);
  });

  test("shows one error message when two creates in a row fail", async ({
    page,
  }) => {
    await answerWith(page, "POST", lessonsPath(setup.classId), jsonAnswer(500));
    await fillUnique(form);
    await form.submitButton.click();
    await expect(toasts(page, createError)).toHaveCount(1);
    const first = Date.now();
    await form.inputs.title.fill(unique("second try"));
    await expect(form.submitButton).toBeEnabled();
    const second = page.waitForResponse(
      (response) =>
        response.request().method() === "POST" &&
        new URL(response.url()).pathname === lessonsPath(setup.classId),
    );

    await form.submitButton.click();
    await second;

    await expect(errorToast(page).first()).toBeVisible();
    // the second answer came while the first message was still on show
    expect(Date.now() - first).toBeLessThan(2400);
    await expect(toasts(page, createError)).toHaveCount(1);
  });

  test("disables submit while the lesson is being created and sends it once", async ({
    page,
    baseURL,
  }) => {
    const held = await holdAnswer(page, "POST", lessonsPath(setup.classId));
    const posts = countRequests(page, "POST", lessonsPath(setup.classId));
    await fillUnique(form);

    await form.submitButton.click();

    await expect(form.submitButton).toBeDisabled();
    await expect.poll(() => held.seen()).toBe(1);
    // a second send by the keyboard while the first one is still running
    await form.inputs.title.press("Enter");
    held.release();
    await expect(page).toHaveURL(/\/session\/\d+\/detail$/);
    await expect(successToast(page)).toBeVisible();
    expect(posts.count()).toBe(1);
    expect(held.seen()).toBe(1);
    expect(page.url().startsWith(`${baseURL}/class/${setup.classId}/`)).toBe(
      true,
    );
  });

  test("asks before leaving a filled form, keeps it when cancelled and leaves when confirmed", async ({
    page,
    baseURL,
  }) => {
    const values = await fillUnique(form);

    await tab(page, "Lessons").click();

    await expect(form.confirmationModal).toBeVisible();
    await expect(form.confirmationModal).toContainText(leaveQuestion);
    await form.cancel();
    await expect(page).toHaveURL(
      `${baseURL}/class/${setup.classId}/session/create`,
    );
    await expect(form.inputs.title).toHaveValue(values.title);

    await tab(page, "Lessons").click();
    await expect(form.confirmationModal).toBeVisible();
    await form.confirm();

    await expect(page).toHaveURL(`${baseURL}/class/${setup.classId}/session`);
  });
});
