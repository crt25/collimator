import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { adminHeaders } from "../task/solve-submit-helpers";
import { SessionFormFieldsPageModel } from "./session-form-fields-page-model";
import {
  apiPath,
  copyLesson,
  copySuccessText,
  countRequests,
  createStoredClass,
  createStoredLesson,
  createStoredTasks,
  isCopyRequest,
  openList,
  readLesson,
  readLessons,
  unique,
} from "./copy-lesson-helpers";

test.describe("/class/{id}/session copy dialog: copying", () => {
  let targetId: number;
  let sourceId: number;
  let title: string;
  let lessonId: number;

  test.beforeEach(async ({ context, request, apiURL }) => {
    await useAdminUser(context);
    targetId = await createStoredClass(request, apiURL, unique("copy target"));
    sourceId = await createStoredClass(request, apiURL, unique("copy source"));
    title = unique("copy lesson");
    lessonId = (
      await createStoredLesson(request, apiURL, {
        classId: sourceId,
        title,
        description: "The lesson to copy.",
      })
    ).sessionId;
  });

  test("sends one request to the target class with the chosen lesson", async ({
    page,
    baseURL,
  }) => {
    const requests = countRequests(page, isCopyRequest);
    const urls: string[] = [];
    page.on("request", (request) => {
      if (isCopyRequest(request)) {
        urls.push(request.url());
      }
    });
    const copy = await openList(page, baseURL!, targetId);

    const { response } = await copyLesson(page, copy, sourceId, lessonId);

    expect(requests.count()).toBe(1);
    expect(requests.bodies()).toEqual([{ sourceSessionId: lessonId }]);
    const url = new URL(urls[0]);
    expect(url.pathname).toBe(apiPath.copy(targetId));
    expect(url.searchParams.get("includeSoftDelete")).toBe("false");
    expect(response.status()).toBe(201);
  });

  test("closes the dialog and shows the success toast with the action", async ({
    page,
    baseURL,
  }) => {
    const copy = await openList(page, baseURL!, targetId);

    const { id } = await copyLesson(page, copy, sourceId, lessonId);

    await expect(copy.modal).toBeHidden();
    await expect(copy.successToast(id)).toContainText(copySuccessText);
    await expect(copy.goToLesson(id)).toBeVisible();
  });

  test("adds the new lesson to the list of the target class without a reload and leaves the source class alone", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const copy = await openList(page, baseURL!, targetId);
    await expect(
      page.locator('[data-testid^="session-"][data-testid$="-title"]'),
    ).toHaveCount(0);

    const { id } = await copyLesson(page, copy, sourceId, lessonId);

    await expect(page.getByTestId(`session-${id}-title`)).toHaveText(title);
    await expect(
      page.locator('[data-testid^="session-"][data-testid$="-title"]'),
    ).toHaveCount(1);
    expect(
      (await readLessons(request, apiURL, targetId)).map((l) => l.id),
    ).toEqual([id]);
    expect(
      (await readLessons(request, apiURL, sourceId)).map((l) => l.id),
    ).toEqual([lessonId]);
    await page.goto(`${baseURL}/class/${sourceId}/session`);
    await expect(page.getByTestId(`session-${lessonId}-title`)).toHaveText(
      title,
    );
    await expect(
      page.locator('[data-testid^="session-"][data-testid$="-title"]'),
    ).toHaveCount(1);
  });

  test("keeps the title, the description and the sharing type of a private and of an anonymous lesson", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const privateLesson = await createStoredLesson(request, apiURL, {
      classId: sourceId,
      title: unique("copy private"),
      description: "A private description.",
      isAnonymous: false,
    });
    const copy = await openList(page, baseURL!, targetId);

    const first = await copyLesson(
      page,
      copy,
      sourceId,
      privateLesson.sessionId,
    );
    const second = await copyLesson(page, copy, sourceId, lessonId);

    const privateRow = page.getByRole("row").filter({
      has: page.getByTestId(`session-${first.id}-title`),
    });
    const anonymousRow = page.getByRole("row").filter({
      has: page.getByTestId(`session-${second.id}-title`),
    });
    await expect(privateRow).toContainText(privateLesson.title);
    await expect(privateRow).toContainText("Private");
    await expect(anonymousRow).toContainText(title);
    await expect(anonymousRow).toContainText("Anonymous");
    const copied = await readLesson(request, apiURL, targetId, first.id);
    expect(copied.description).toBe("A private description.");
    expect(copied.isAnonymous).toBe(false);
    const copiedAnonymous = await readLesson(
      request,
      apiURL,
      targetId,
      second.id,
    );
    expect(copiedAnonymous.description).toBe("The lesson to copy.");
    expect(copiedAnonymous.isAnonymous).toBe(true);
  });

  test("keeps the tasks of the lesson in their order and leaves the source unchanged", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const [a, b] = await createStoredTasks(request, apiURL, [
      unique("copy task a"),
      unique("copy task b"),
    ]);
    const source = await createStoredLesson(request, apiURL, {
      classId: sourceId,
      title: unique("copy with tasks"),
      taskIds: [b, a],
    });
    const copy = await openList(page, baseURL!, targetId);

    const { id } = await copyLesson(page, copy, sourceId, source.sessionId);
    await copy.goToLesson(id).click();

    await expect(page).toHaveURL(
      new RegExp(`/class/${targetId}/session/${id}/detail$`),
    );
    const form = await SessionFormFieldsPageModel.create(page);
    await expect(form.selectedItems).toHaveCount(2);
    await expect.poll(() => form.getSelectedTaskIds()).toEqual([b, a]);
    const stored = await readLesson(
      request,
      apiURL,
      sourceId,
      source.sessionId,
    );
    expect(stored.tasks?.map((task) => task.id)).toEqual([b, a]);
  });

  test("does not copy a task which was taken out of the lesson after it was created", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const [a, b] = await createStoredTasks(request, apiURL, [
      unique("copy kept task"),
      unique("copy removed task"),
    ]);
    const source = await createStoredLesson(request, apiURL, {
      classId: sourceId,
      title: unique("copy trimmed"),
      taskIds: [a, b],
    });
    const patched = await request.patch(
      `${apiURL}${apiPath.lessons(sourceId)}/${source.sessionId}`,
      {
        headers: adminHeaders(),
        data: {
          title: source.title,
          description: source.description,
          isAnonymous: true,
          taskIds: [a],
        },
      },
    );
    expect(patched.status()).toBe(200);
    const copy = await openList(page, baseURL!, targetId);

    const { id } = await copyLesson(page, copy, sourceId, source.sessionId);

    const copied = await readLesson(request, apiURL, targetId, id);
    expect(
      copied.tasks?.filter((task) => !task.deletedAt).map((task) => task.id),
    ).toEqual([a]);
    await copy.goToLesson(id).click();
    const form = await SessionFormFieldsPageModel.create(page);
    await expect.poll(() => form.getSelectedTaskIds()).toEqual([a]);
  });

  test("copies a lesson which was started as a new lesson that is not started", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const started = await request.post(
      `${apiURL}${apiPath.lessons(sourceId)}/${lessonId}/start`,
      { headers: adminHeaders() },
    );
    expect(started.status()).toBe(201);
    expect((await readLesson(request, apiURL, sourceId, lessonId)).status).toBe(
      "ONGOING",
    );
    const copy = await openList(page, baseURL!, targetId);

    const { id } = await copyLesson(page, copy, sourceId, lessonId);

    const copied = await readLesson(request, apiURL, targetId, id);
    expect(copied.status).toBe("CREATED");
    const source = await readLesson(request, apiURL, sourceId, lessonId);
    expect(source.status).toBe("ONGOING");
    expect(new Date(copied.createdAt).getTime()).toBeGreaterThan(
      new Date(source.createdAt).getTime(),
    );
  });

  test("copies a lesson into its own class", async ({ page, baseURL }) => {
    const copy = await openList(page, baseURL!, sourceId);

    const { id } = await copyLesson(page, copy, sourceId, lessonId);

    await expect(page.getByTestId(`session-${id}-title`)).toHaveText(title);
    await expect(page.getByTestId(`session-${lessonId}-title`)).toHaveText(
      title,
    );
    await expect(
      page.locator('[data-testid^="session-"][data-testid$="-title"]'),
    ).toHaveCount(2);
    await copy.open();
    await copy.classSelect.choose(sourceId);
    await expect
      .poll(async () => (await copy.lessonSelect.ids()).sort())
      .toEqual([lessonId, id].map(String).sort());
    await copy.lessonSelect.trigger.click();
    await expect(copy.lessonSelect.option(id)).toHaveText(title);
    await expect(copy.lessonSelect.option(lessonId)).toHaveText(title);
  });

  test("opens the detail of the new lesson in the target class from the toast action", async ({
    page,
    baseURL,
  }) => {
    const copy = await openList(page, baseURL!, targetId);
    const { id } = await copyLesson(page, copy, sourceId, lessonId);

    await copy.goToLesson(id).click();

    await expect(page).toHaveURL(
      `${baseURL}/class/${targetId}/session/${id}/detail`,
    );
    const form = await SessionFormFieldsPageModel.create(page);
    await expect(form.inputs.title).toHaveValue(title);
    await expect(form.inputs.description).toHaveValue("The lesson to copy.");
  });

  test("opens empty after a copy and offers the new lesson in the class it was copied into", async ({
    page,
    baseURL,
  }) => {
    const copy = await openList(page, baseURL!, targetId);
    const { id } = await copyLesson(page, copy, sourceId, lessonId);
    await expect(copy.modal).toBeHidden();

    await copy.open();

    await expect(copy.classSelect.text).toHaveText("Select a class");
    await expect(copy.lessonSelect.text).toHaveText("Select a lesson");
    await expect(copy.lessonSelect.trigger).toBeDisabled();
    await expect(copy.confirmButton).toBeDisabled();
    await copy.classSelect.choose(targetId);
    await expect.poll(() => copy.lessonSelect.ids()).toEqual([id.toString()]);
  });

  test("gives two lessons and two toasts when the same lesson is copied twice", async ({
    page,
    baseURL,
  }) => {
    const copy = await openList(page, baseURL!, targetId);

    const first = await copyLesson(page, copy, sourceId, lessonId);
    await expect(copy.successToast(first.id)).toBeVisible();
    const second = await copyLesson(page, copy, sourceId, lessonId);

    expect(second.id).not.toBe(first.id);
    await expect(copy.successToast(second.id)).toContainText(copySuccessText);
    await expect(page.getByTestId(`session-${first.id}-title`)).toHaveText(
      title,
    );
    await expect(page.getByTestId(`session-${second.id}-title`)).toHaveText(
      title,
    );
    await expect(
      page.locator('[data-testid^="session-"][data-testid$="-title"]'),
    ).toHaveCount(2);
  });
});
