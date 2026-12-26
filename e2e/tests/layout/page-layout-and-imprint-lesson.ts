import { APIRequestContext, Browser } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { SessionListPageModel } from "../sessions/session-list-page-model";
import { createStoredClass } from "../classes/class-update-helpers";
import { createStoredLesson } from "../sessions/session-form-fields-helpers";
import { createStoredTask, unique } from "../task/task-form-fields-helpers";
import { Lesson } from "../task/solve-submit-helpers";
import { wordsUpTo } from "./page-layout-and-imprint-helpers";

export type LongLesson = Lesson & { title: string; description: string };

/** A lesson with the longest title the form takes and a description of many lines. */
export const makeLongLesson = async (
  browser: Browser,
  baseURL: string,
  request: APIRequestContext,
  apiURL: string,
): Promise<LongLesson> => {
  const classId = await createStoredClass(
    request,
    apiURL,
    unique("layout class"),
  );
  const taskId = await createStoredTask(request, apiURL, {
    title: unique("layout task"),
    description: "A stored description.",
  });
  const title = "Lesson with a title which runs over more than a single line";
  const description = wordsUpTo(
    "A description which keeps going over several lines of the window",
    1500,
  );
  const lesson = await createStoredLesson(request, apiURL, {
    classId,
    title,
    description,
    taskIds: [taskId],
    isAnonymous: true,
  });

  const context = await browser.newContext();
  try {
    await useAdminUser(context);
    const page = await context.newPage();
    await page.goto(`${baseURL}/class/${classId}/session`);
    const list = await SessionListPageModel.create(page);
    const link = await list.getSessionLink(lesson.sessionId);

    return {
      classId,
      sessionId: lesson.sessionId,
      taskIds: [taskId],
      link,
      title,
      description,
    };
  } finally {
    await context.close();
  }
};
