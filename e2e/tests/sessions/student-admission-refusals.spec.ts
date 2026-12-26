import { Page } from "@playwright/test";
import { expect, test } from "../../helpers";
import { createUser } from "../classes/class-create-helpers";
import { createStoredClass as createClassOf } from "../classes/class-update-helpers";
import {
  Admitted,
  admitAs,
  classStudents,
  closeStudents,
  closeTeachers,
  foreignKey,
  mintIdToken,
  newPair,
  refuse,
  send,
  waitUntilOnline,
  RequestOptions,
  Student,
  startLesson,
  Teacher,
  validContent,
} from "./student-admission-helpers";

const loginPath = "/api/v0/authentication/login/student";

type Lesson = { classId: number; teacher: Teacher; student: Student };

/** The refusal of one request, and what the class holds after the next one. */
const expectRefused = async (
  request: Parameters<typeof classStudents>[0],
  apiURL: string,
  lesson: Lesson,
  refused: { content: Record<string, unknown>; options?: RequestOptions },
  pattern: RegExp,
): Promise<Admitted> => {
  const accepted = await refuse(
    lesson.teacher,
    lesson.student,
    refused,
    pattern,
    lesson,
  );

  expect(
    (await classStudents(request, apiURL, lesson.classId)).map(
      (s) => s.studentId,
    ),
    "only the student of the valid request is stored",
  ).toEqual([accepted.answer.studentId]);

  return accepted;
};

const logins = (teacher: Teacher): number =>
  teacher.requests.filter((r) => r === `POST ${loginPath}`).length;

/** Answers the first `count` requests to a path with a status, then lets them pass. */
const failFirst = async (
  page: Page,
  method: string,
  path: string,
  status: number,
  count = 1,
): Promise<void> => {
  let left = count;
  await page.route(
    (url) => url.pathname === path,
    (route): Promise<void> => {
      if (route.request().method() !== method || left === 0) {
        return route.fallback();
      }
      left--;

      return route.fulfill({
        status,
        contentType: "application/json",
        headers: { "Access-Control-Allow-Origin": "*" },
        body: JSON.stringify({ message: "refused by the test" }),
      });
    },
  );
};

test.describe("a teacher's browser refuses a request it cannot trust", () => {
  test.afterEach(async () => {
    closeStudents();
    await closeTeachers();
  });

  test("refuses an id token signed with another key and answers the next request", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await startLesson(browser, baseURL!, request, apiURL);
    const idToken = await mintIdToken(lesson.teacher.provider, {
      signWith: await foreignKey(),
    });

    await expectRefused(
      request,
      apiURL,
      lesson,
      { content: { classId: lesson.classId, idToken } },
      /signature verification failed/,
    );
  });

  test("raises an unhandled error in the page for a refusal and sends the student no message (known quirk)", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const { teacher, student, classId } = await startLesson(
      browser,
      baseURL!,
      request,
      apiURL,
    );
    await waitUntilOnline(teacher, student);
    const exceptions = student.exceptions.length;

    await send(student, { classId, idToken: "abc" });

    await expect
      .poll(() => teacher.errors, { message: "the page raises the error" })
      .toEqual(["Invalid Compact JWS"]);
    expect(student.answers).toEqual([]);
    expect(student.exceptions).toHaveLength(exceptions);
  });

  test("refuses an id token for another audience", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await startLesson(browser, baseURL!, request, apiURL);
    const idToken = await mintIdToken(lesson.teacher.provider, {
      claims: { aud: "another-client" },
    });

    await expectRefused(
      request,
      apiURL,
      lesson,
      { content: { classId: lesson.classId, idToken } },
      /unexpected "aud" claim value/,
    );
  });

  test("refuses an id token which expired an hour ago", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await startLesson(browser, baseURL!, request, apiURL);
    const idToken = await mintIdToken(lesson.teacher.provider, {
      claims: { exp: Math.floor(Date.now() / 1000) - 3600 },
    });

    await expectRefused(
      request,
      apiURL,
      lesson,
      { content: { classId: lesson.classId, idToken } },
      /"exp" claim timestamp check failed/,
    );
  });

  test("refuses an id token with a key id the provider does not publish", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await startLesson(browser, baseURL!, request, apiURL);
    const idToken = await mintIdToken(lesson.teacher.provider, {
      header: { kid: "unknown-key" },
    });

    await expectRefused(
      request,
      apiURL,
      lesson,
      { content: { classId: lesson.classId, idToken } },
      /no applicable key found in the JSON Web Key Set/,
    );
  });

  test("refuses an id token which is no token", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await startLesson(browser, baseURL!, request, apiURL);

    await expectRefused(
      request,
      apiURL,
      lesson,
      { content: { classId: lesson.classId, idToken: "abc" } },
      /Invalid Compact JWS/,
    );
  });

  test("refuses an id token without the sub claim", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await startLesson(browser, baseURL!, request, apiURL);
    const idToken = await mintIdToken(lesson.teacher.provider, {
      claims: { sub: undefined },
    });

    await expectRefused(
      request,
      apiURL,
      lesson,
      { content: { classId: lesson.classId, idToken } },
      /does not contain a 'sub' claim/,
    );
  });

  for (const [label, name] of [
    ["without the name claim", undefined],
    ["with an empty name", ""],
    ["with a name which is a number", 17],
  ] as const) {
    test(`refuses an id token ${label}`, async ({
      browser,
      baseURL,
      request,
      apiURL,
    }) => {
      const lesson = await startLesson(browser, baseURL!, request, apiURL);
      const idToken = await mintIdToken(lesson.teacher.provider, {
        claims: { name },
      });

      await expectRefused(
        request,
        apiURL,
        lesson,
        { content: { classId: lesson.classId, idToken } },
        /does not contain a 'name' claim/,
      );
    });
  }

  test("refuses a request which the teacher's key cannot decrypt", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await startLesson(browser, baseURL!, request, apiURL);
    const content = await validContent(lesson.teacher, lesson.classId);
    const stranger = await newPair(lesson.student);

    await expectRefused(
      request,
      apiURL,
      lesson,
      { content, options: { key: stranger.key } },
      /OperationError/,
    );
  });

  test("refuses a request whose encrypted text was changed", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await startLesson(browser, baseURL!, request, apiURL);
    const content = await validContent(lesson.teacher, lesson.classId);

    await expectRefused(
      request,
      apiURL,
      lesson,
      {
        content,
        options: {
          spoil: (text) =>
            `${text.slice(0, 20)}${text[20] === "A" ? "B" : "A"}${text.slice(21)}`,
        },
      },
      /OperationError/,
    );
  });

  test("refuses a student public key which is not valid JSON", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await startLesson(browser, baseURL!, request, apiURL);
    const content = await validContent(lesson.teacher, lesson.classId);

    await expectRefused(
      request,
      apiURL,
      lesson,
      { content, options: { studentPublicKey: "not json" } },
      /not valid JSON/,
    );
  });

  test("refuses a student public key which is no key", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await startLesson(browser, baseURL!, request, apiURL);
    const content = await validContent(lesson.teacher, lesson.classId);

    await expectRefused(
      request,
      apiURL,
      lesson,
      { content, options: { studentPublicKey: "{}" } },
      /"kty" was missing/,
    );
  });

  test("refuses a class of another teacher and stores nothing in it", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await startLesson(browser, baseURL!, request, apiURL);
    const other = await createUser(request, apiURL, {
      name: `Other Teacher ${Date.now()}`,
    });
    const otherClassId = await createClassOf(
      request,
      apiURL,
      `admission other class ${Date.now()}`,
      other.id,
    );
    const idToken = await mintIdToken(lesson.teacher.provider);

    await expectRefused(
      request,
      apiURL,
      lesson,
      { content: { classId: otherClassId, idToken } },
      /We can only authenticate students in classes that we are the teacher of/,
    );

    expect(lesson.teacher.requests).toContain(
      `GET /api/v0/classes/${otherClassId}`,
    );
    // the sign-in call is made for the valid request only
    expect(logins(lesson.teacher)).toBe(1);
    expect(await classStudents(request, apiURL, otherClassId)).toEqual([]);
  });

  test("refuses a class which does not exist", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await startLesson(browser, baseURL!, request, apiURL);
    const idToken = await mintIdToken(lesson.teacher.provider);

    await expectRefused(
      request,
      apiURL,
      lesson,
      { content: { classId: 999999999, idToken } },
      /Not Found/,
    );

    expect(lesson.teacher.requests).toContain("GET /api/v0/classes/999999999");
    expect(logins(lesson.teacher)).toBe(1);
  });

  test("refuses a request without a class id", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await startLesson(browser, baseURL!, request, apiURL);
    const idToken = await mintIdToken(lesson.teacher.provider);

    await expectRefused(
      request,
      apiURL,
      lesson,
      { content: { idToken } },
      /numeric string is expected/,
    );

    expect(lesson.teacher.requests).toContain("GET /api/v0/classes/undefined");
    expect(logins(lesson.teacher)).toBe(1);
  });

  for (const status of [500, 403]) {
    test(`refuses a request when the backend answers the sign-in with ${status}`, async ({
      browser,
      baseURL,
      request,
      apiURL,
    }) => {
      const lesson = await startLesson(browser, baseURL!, request, apiURL);
      await failFirst(lesson.teacher.page, "POST", loginPath, status);

      await expectRefused(
        request,
        apiURL,
        lesson,
        { content: await validContent(lesson.teacher, lesson.classId) },
        /refused by the test/,
      );

      // the refused request reached the backend and the valid one followed
      expect(logins(lesson.teacher)).toBe(2);
    });
  }

  test("refuses a request when the class cannot be read and answers the next one", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await startLesson(browser, baseURL!, request, apiURL);
    await failFirst(
      lesson.teacher.page,
      "GET",
      `/api/v0/classes/${lesson.classId}`,
      500,
    );

    await expectRefused(
      request,
      apiURL,
      lesson,
      { content: await validContent(lesson.teacher, lesson.classId) },
      /refused by the test/,
    );

    // no sign-in was tried for the refused request
    expect(logins(lesson.teacher)).toBe(1);
  });

  test("refuses a request when the provider's metadata cannot be fetched and answers once it can", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await startLesson(browser, baseURL!, request, apiURL);
    lesson.teacher.provider.failDiscovery = 1;

    await expectRefused(
      request,
      apiURL,
      lesson,
      { content: await validContent(lesson.teacher, lesson.classId) },
      /unexpected HTTP response status code/,
    );

    expect(lesson.teacher.provider.hits.discovery).toBe(2);
  });

  test("fetches the provider's metadata and keys once for two admissions", async ({
    browser,
    baseURL,
    request,
    apiURL,
  }) => {
    const { classId, teacher, student } = await startLesson(
      browser,
      baseURL!,
      request,
      apiURL,
    );

    await admitAs(teacher, student, classId);
    await admitAs(teacher, student, classId);

    expect(student.answers).toHaveLength(2);
    expect(teacher.provider.hits).toEqual({ discovery: 1, keys: 1 });
  });
});
