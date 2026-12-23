import { APIRequestContext, Browser, Page } from "@playwright/test";
import { expect } from "../../helpers";
import { adminUser } from "../../setup/seeding/user";
import { adminHeaders, joinAsStudent } from "../task/solve-submit-helpers";
import { createStoredTask } from "../task/task-form-fields-helpers";
import { SessionListPageModel } from "./session-list-page-model";
import { SessionFormFieldsPageModel } from "./session-form-fields-page-model";

export {
  countRequests,
  expectKnownDefect,
  unique,
} from "../task/task-form-fields-helpers";

export const titleRequired = "Title is a required field";
export const descriptionRequired = "Description is a required field";
export const sharingTypeRequired = "Sharing Type is a required field";
export const titleTooLong = "Title must be at most 60 characters";
export const descriptionTooLong = "Description must be at most 2000 characters";
export const saveSuccess = "Successfully saved changes";
export const saveError =
  "There was an error saving the changes. Please try to save again!";
export const createError =
  "There was an error creating the new Lesson. Please try to save again!";

export type StoredLesson = {
  classId: number;
  sessionId: number;
  title: string;
  description: string;
  taskIds: number[];
};

/** Creates a class of the admin through the API. */
export const createStoredClass = async (
  request: APIRequestContext,
  apiURL: string,
  name: string,
): Promise<number> => {
  const response = await request.post(`${apiURL}/api/v0/classes`, {
    headers: adminHeaders(),
    data: { name, teacherId: adminUser.id },
  });
  expect(response.status()).toBe(201);

  return (await response.json()).id;
};

/** Creates tasks with titles through the API and returns their ids in order. */
export const createStoredTasks = async (
  request: APIRequestContext,
  apiURL: string,
  titles: string[],
): Promise<number[]> => {
  const ids: number[] = [];
  for (const title of titles) {
    ids.push(
      await createStoredTask(request, apiURL, {
        title,
        description: "A stored description.",
      }),
    );
  }

  return ids;
};

/** Creates a lesson through the API. */
export const createStoredLesson = async (
  request: APIRequestContext,
  apiURL: string,
  lesson: {
    classId: number;
    title: string;
    description?: string;
    taskIds?: number[];
    isAnonymous?: boolean;
  },
): Promise<StoredLesson> => {
  const description = lesson.description ?? "A stored lesson description.";
  const taskIds = lesson.taskIds ?? [];
  const response = await request.post(
    `${apiURL}/api/v0/classes/${lesson.classId}/sessions`,
    {
      headers: adminHeaders(),
      data: {
        title: lesson.title,
        description,
        taskIds,
        isAnonymous: lesson.isAnonymous ?? true,
      },
    },
  );
  expect(response.status()).toBe(201);

  return {
    classId: lesson.classId,
    sessionId: (await response.json()).id,
    title: lesson.title,
    description,
    taskIds,
  };
};

export const openCreateForm = async (
  page: Page,
  baseURL: string,
  classId: number,
): Promise<SessionFormFieldsPageModel> => {
  // the address of the form only works as a target of the list: opened
  // directly it leads back to the list
  await page.goto(`${baseURL}/class/${classId}/session`);
  const list = await SessionListPageModel.create(page);
  await list.createItem();

  return SessionFormFieldsPageModel.create(page);
};

export const openDetailForm = async (
  page: Page,
  baseURL: string,
  lesson: { classId: number; sessionId: number },
): Promise<SessionFormFieldsPageModel> => {
  // like the create form, the detail address only works as a target of the
  // list: opened directly it leads back to the list
  await page.goto(`${baseURL}/class/${lesson.classId}/session`);
  const list = await SessionListPageModel.create(page);
  await list.editItem(lesson.sessionId);
  await page.getByTestId("session-lesson-details-tab").click();
  const form = await SessionFormFieldsPageModel.create(page);
  // the values arrive with the stored lesson
  await expect(form.inputs.title).not.toHaveValue("");

  return form;
};

/** Lets an anonymous student join the lesson, so that it has students. */
export const joinLessonAsStudent = async (
  browser: Browser,
  page: Page,
  baseURL: string,
  lesson: StoredLesson,
): Promise<void> => {
  await page.goto(`${baseURL}/class/${lesson.classId}/session`);
  const list = await SessionListPageModel.create(page);
  const link = await list.getSessionLink(lesson.sessionId);

  await joinAsStudent(
    browser,
    {
      classId: lesson.classId,
      sessionId: lesson.sessionId,
      taskIds: lesson.taskIds,
      link,
    },
    { waitForApp: false },
  );
};
