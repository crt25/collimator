/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { Page } from "@playwright/test";
import { expect } from "../../helpers";
import { adminUser } from "../../setup/seeding/user";
import { ClassFormPageModel } from "../classes/class-form-page-model";
import { ClassListPageModel } from "../classes/class-list-page-model";
import { createSession } from "../sessions/session-management";
import { SessionListPageModel } from "../sessions/session-list-page-model";
import { TaskFormFieldsPageModel } from "./task-form-fields-page-model";
import {
  createStoredTask,
  isResponse,
  routeEditor,
  saveFromEditor,
  tasksPath,
  unique,
} from "./task-form-submit-helpers";

export const loadFailedText =
  "An error occurred while loading this content. Please try again later.";

/** Holds the GET requests to the paths matching the pattern until `release`. */
export const holdMatching = async (
  page: Page,
  pattern: RegExp,
): Promise<{ release: () => void }> => {
  let release = (): void => {};
  const held = new Promise<void>((resolve) => (release = resolve));

  await page.route(
    (url) => pattern.test(url.pathname),
    async (route) => {
      if (route.request().method() !== "GET") {
        return route.fallback();
      }
      await held;
      await route.fallback();
    },
  );

  return { release };
};

/**
 * Opens the create page with the query, fills in a unique title, makes the
 * file with the editor stand-in and returns the form.
 */
export const openCreateWithQuery = async (
  page: Page,
  baseURL: string,
  query: string,
  prefix = "returning task",
) => {
  const title = unique(prefix);
  await routeEditor(page);
  await page.goto(`${baseURL}/task/create${query}`);
  const form = await TaskFormFieldsPageModel.create(page);
  await form.inputs.title.fill(title);
  await form.inputs.description.fill(`${title} description`);
  await saveFromEditor(form);

  return { form, title };
};

/** Submits the form and returns the id of the created task. */
export const submitAndGetId = async (
  page: Page,
  form: TaskFormFieldsPageModel,
): Promise<number> => {
  const created = page.waitForResponse(isResponse("POST", tasksPath));
  await form.submitButton.click();
  const response = await created;
  expect(response.status()).toBe(201);

  return (await response.json()).id;
};

/**
 * Creates a class like createClass of the class tests, but reloads the list
 * when the class list still shows a result from before the create (the list
 * reads are shared for 2 s), instead of failing in the setup.
 */
const createClassWithFreshList = async (
  page: Page,
  baseURL: string,
  name: string,
): Promise<number> => {
  await page.goto(`${baseURL}/class`);
  const list = await ClassListPageModel.create(page);
  await list.createItem();
  const form = await ClassFormPageModel.create(page);
  await form.inputs.className.fill(name);
  await form.getTeacherOptions();
  await form.inputs.teacherId.click();
  await page.locator(`[data-value="${adminUser.id}"]`).click();
  await form.submitButton.click();

  const toastButton = page.getByTestId("go-back-to-class-list");
  await toastButton.waitFor({ state: "visible" });
  await toastButton.click();
  await page.waitForURL(`${baseURL}/class`);

  await expect(async () => {
    if ((await list.getNameElementByName(name).count()) === 0) {
      await page.reload();
    }
    await expect(list.getNameElementByName(name)).toHaveCount(1, {
      timeout: 2000,
    });
  }).toPass({ timeout: 30000 });

  return list.getIdByName(name);
};

/** A class with a lesson (and one stored task in it), built through the UI. */
export const makeLesson = async (
  page: Page,
  baseURL: string,
  request: Parameters<typeof createStoredTask>[0],
  apiURL: string,
) => {
  const storedTitle = unique("lesson task");
  const storedId = await createStoredTask(request, apiURL, {
    title: storedTitle,
    description: "A description.",
  });
  const suffix = Date.now();
  const classId = await createClassWithFreshList(
    page,
    baseURL,
    `submit class ${suffix}`,
  );
  const { id: sessionId } = await createSession(baseURL, page, {
    classId,
    name: `submit session ${suffix}`,
    description: "A description.",
    taskIds: [storedId],
    isAnonymous: true,
  });
  await page.goto(`${baseURL}/class/${classId}/session`);
  const sessionList = await SessionListPageModel.create(page);
  const link = await sessionList.getSessionLink(sessionId);
  const lesson = { classId, sessionId, taskIds: [storedId], link };

  return {
    ...lesson,
    storedTitle,
    storedId,
    path: `/class/${lesson.classId}/session/${lesson.sessionId}/task/create`,
  };
};
