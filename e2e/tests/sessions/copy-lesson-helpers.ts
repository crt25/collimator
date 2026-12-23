import {
  APIRequestContext,
  Page,
  Request,
  Response,
  Route,
} from "@playwright/test";
import { expect } from "../../helpers";
import { adminHeaders } from "../task/solve-submit-helpers";
import {
  createStoredClass,
  createStoredLesson,
  createStoredTasks,
  expectKnownDefect,
  StoredLesson,
  unique,
} from "./session-form-fields-helpers";
import { CopyLessonModalPageModel } from "./copy-lesson-page-model";

export {
  createStoredClass,
  createStoredLesson,
  createStoredTasks,
  expectKnownDefect,
  unique,
};
export type { StoredLesson };

export const copySuccessText = "Lesson copied successfully";
export const copyErrorText = "Failed to copy lesson. Please try again.";

/** The pieces of the lesson read through the API. */
export type LessonRecord = {
  id: number;
  title: string;
  description: string;
  isAnonymous: boolean;
  status: string;
  createdAt: string;
};

export const apiPath = {
  classes: "/api/v0/classes",
  lessons: (classId: number): string => `/api/v0/classes/${classId}/sessions`,
  copy: (classId: number): string => `/api/v0/classes/${classId}/sessions/copy`,
};

/** Opens the lesson list of a class and returns the model of its dialog. */
export const openList = async (
  page: Page,
  baseURL: string,
  classId: number,
): Promise<CopyLessonModalPageModel> => {
  await page.goto(`${baseURL}/class/${classId}/session`);

  return CopyLessonModalPageModel.onList(page);
};

/** Reads the lessons of a class through the API. */
export const readLessons = async (
  request: APIRequestContext,
  apiURL: string,
  classId: number,
): Promise<LessonRecord[]> => {
  const response = await request.get(`${apiURL}${apiPath.lessons(classId)}`, {
    headers: adminHeaders(),
  });
  expect(response.status()).toBe(200);

  return response.json();
};

/** Reads one lesson (with its tasks in order) through the API. */
export const readLesson = async (
  request: APIRequestContext,
  apiURL: string,
  classId: number,
  sessionId: number,
): Promise<
  LessonRecord & { tasks?: { id: number; deletedAt?: string | null }[] }
> => {
  const response = await request.get(
    `${apiURL}${apiPath.lessons(classId)}/${sessionId}`,
    { headers: adminHeaders() },
  );
  expect(response.status()).toBe(200);

  return response.json();
};

/** Deletes a lesson through the API. */
export const deleteLesson = async (
  request: APIRequestContext,
  apiURL: string,
  classId: number,
  sessionId: number,
): Promise<void> => {
  const response = await request.delete(
    `${apiURL}${apiPath.lessons(classId)}/${sessionId}`,
    { headers: adminHeaders() },
  );
  expect(response.status()).toBe(200);
};

/** Deletes a class through the API. */
export const deleteClass = async (
  request: APIRequestContext,
  apiURL: string,
  classId: number,
): Promise<void> => {
  const response = await request.delete(
    `${apiURL}${apiPath.classes}/${classId}`,
    { headers: adminHeaders() },
  );
  expect(response.status()).toBe(200);
};

export const isCopyRequest = (request: Request): boolean =>
  request.method() === "POST" &&
  new URL(request.url()).pathname.endsWith("/sessions/copy");

/** Counts the requests of the page which match, from now on. */
export const countRequests = (
  page: Page,
  matches: (request: Request) => boolean,
): { count: () => number; bodies: () => unknown[] } => {
  const seen: Request[] = [];
  page.on("request", (request) => {
    if (matches(request)) {
      seen.push(request);
    }
  });

  return {
    count: () => seen.length,
    bodies: () => seen.map((request) => request.postDataJSON()),
  };
};

/**
 * Holds the requests of a method to a path until the test lets them go on.
 * `release` sends the waiting ones on to the server (and later ones pass).
 */
export const holdRequests = async (
  page: Page,
  path: string,
  method: string,
): Promise<{ release: () => void; held: () => number }> => {
  const waiting: Route[] = [];
  let open = false;
  await page.route(
    (url) => url.pathname === path,
    async (route) => {
      if (route.request().method() !== method || open) {
        return route.fallback();
      }
      waiting.push(route);
    },
  );

  return {
    held: () => waiting.length,
    release: (): void => {
      open = true;
      for (const route of waiting.splice(0)) {
        void route.fallback();
      }
    },
  };
};

/** Answers the first request of a method to a path with an error, the rest pass. */
export const failOnce = async (
  page: Page,
  path: string,
  method: string,
  status = 500,
): Promise<void> => {
  let failed = false;
  await page.route(
    (url) => url.pathname === path,
    async (route) => {
      if (route.request().method() !== method || failed) {
        return route.fallback();
      }
      failed = true;

      return route.fulfill({
        status,
        contentType: "application/json",
        body: JSON.stringify({ statusCode: status, message: "forced" }),
      });
    },
  );
};

/** Answers every request of a method to a path with the given status. */
export const failAlways = async (
  page: Page,
  path: string,
  method: string,
  status: number | "abort" = 500,
): Promise<void> => {
  await page.route(
    (url) => url.pathname === path,
    async (route) => {
      if (route.request().method() !== method) {
        return route.fallback();
      }
      if (status === "abort") {
        return route.abort("failed");
      }

      return route.fulfill({
        status,
        contentType: "application/json",
        body: JSON.stringify({ statusCode: status, message: "forced" }),
      });
    },
  );
};

/** The new lesson of the copy which the page is sending. */
export const waitForCopyResponse = (page: Page): Promise<Response> =>
  page.waitForResponse(
    (response) =>
      isCopyRequest(response.request()) &&
      response.request().method() === "POST",
  );

/** Opens the dialog, chooses the lesson, copies it and returns the new lesson. */
export const copyLesson = async (
  page: Page,
  copy: CopyLessonModalPageModel,
  sourceClassId: number,
  sourceLessonId: number,
): Promise<{ id: number; response: Response }> => {
  await copy.open();
  await copy.choose(sourceClassId, sourceLessonId);
  const responded = waitForCopyResponse(page);
  await copy.confirmButton.click();
  const response = await responded;
  expect(response.status()).toBe(201);

  return { id: (await response.json()).id, response };
};
