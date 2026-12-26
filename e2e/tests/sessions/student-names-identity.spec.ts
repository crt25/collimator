import { Page } from "@playwright/test";
import { test } from "../../helpers";
import { useAdminUser } from "../../authentication-helpers";
import {
  analysisWithTree,
  anonymizeSwitch,
  bodyRows,
  cannotDecryptText,
  chooseFrench,
  decryptingText,
  expect,
  fakeStudent,
  freshId,
  infoIcon,
  lessonPath,
  lessonWithStudent,
  makeLesson,
  mockWork,
  nameOf,
  namesOnPage,
  nicknameFor,
  openProgress,
  realName,
  referenceWithTree,
  showNames,
  startWithChoice,
  stubStudents,
  tree,
  watchConsole,
} from "./student-names-helpers";

const failedDecryption = "Student identity decryption failed";

test.describe("the names which cannot be decrypted, and the ones which can", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("shows the nickname and an info icon for an identity which the key of the teacher cannot decrypt, and logs it", async ({
    page,
    baseURL,
    request,
    apiURL,
    workerConfig,
  }) => {
    const { lesson, studentId } = await lessonWithStudent(
      request,
      apiURL,
      workerConfig,
      { pseudonym: "garbage" },
    );
    await startWithChoice(page, showNames);
    const watched = watchConsole(page);

    await openProgress(page, baseURL!, lesson);

    await expect(namesOnPage(page)).toHaveText(
      `${nicknameFor(studentId)} ${cannotDecryptText}`,
    );
    await expect(infoIcon(namesOnPage(page))).toHaveCount(1);
    await expect(infoIcon(namesOnPage(page)).locator("title")).toHaveText(
      cannotDecryptText,
    );
    await expect
      .poll(() =>
        watched.lines.some(
          (line) =>
            line.type === "error" && line.text.includes(failedDecryption),
        ),
      )
      .toBe(true);
  });

  test("shows the nickname and an info icon, without trying to decrypt, for a student of another key pair", async ({
    page,
    baseURL,
    request,
    apiURL,
    workerConfig,
  }) => {
    const { lesson, keyPairId } = await lessonWithStudent(
      request,
      apiURL,
      workerConfig,
    );
    const otherId = freshId();
    await stubStudents(page, lesson.classId, [
      fakeStudent(keyPairId + 1_000_000, undefined, otherId),
    ]);
    await startWithChoice(page, showNames);
    const watched = watchConsole(page);

    await openProgress(page, baseURL!, lesson);

    await expect(namesOnPage(page)).toHaveText(
      `${nicknameFor(otherId)} ${cannotDecryptText}`,
    );
    await expect(infoIcon(namesOnPage(page))).toHaveCount(1);
    expect(
      watched.lines.filter((line) => line.text.includes(failedDecryption)),
    ).toHaveLength(0);
  });

  test("shows the nickname and an info icon, without trying to decrypt, for a student with no key pair", async ({
    page,
    baseURL,
    request,
    apiURL,
    workerConfig,
  }) => {
    const { lesson, studentId } = await lessonWithStudent(
      request,
      apiURL,
      workerConfig,
      { pseudonym: "none" },
    );
    await startWithChoice(page, showNames);
    const watched = watchConsole(page);

    await openProgress(page, baseURL!, lesson);

    await expect(namesOnPage(page)).toHaveText(
      `${nicknameFor(studentId)} ${cannotDecryptText}`,
    );
    await expect(infoIcon(namesOnPage(page))).toHaveCount(1);
    expect(
      watched.lines.filter((line) => line.text.includes(failedDecryption)),
    ).toHaveLength(0);
  });

  test("shows the real name without an icon on the page of the students of a class, when the names are shown", async ({
    page,
    baseURL,
    request,
    apiURL,
    workerConfig,
  }) => {
    const { lesson, studentId } = await lessonWithStudent(
      request,
      apiURL,
      workerConfig,
    );
    await startWithChoice(page, showNames);

    await page.goto(`${baseURL}/class/${lesson.classId}/students`);

    await expect(nameOf(page, studentId)).toHaveText(realName);
    await expect(infoIcon(nameOf(page, studentId))).toHaveCount(0);
    await expect(anonymizeSwitch(page)).not.toBeChecked();
  });

  test("shows a student of the class as the nickname in the progress list and in the list of a task", async ({
    page,
    baseURL,
    request,
    apiURL,
    workerConfig,
  }) => {
    const { lesson, studentId } = await lessonWithStudent(
      request,
      apiURL,
      workerConfig,
    );

    await openProgress(page, baseURL!, lesson);

    await expect(namesOnPage(page)).toHaveText(nicknameFor(studentId));
    await expect(page.getByText(realName)).toHaveCount(0);

    await page.goto(`${baseURL}${lessonPath(lesson)}/student`);

    const rows = page
      .getByTestId("task-instance-progress-list")
      .locator("tbody td:first-child");
    await expect(rows).toHaveText(nicknameFor(studentId));
    await expect(page.getByText(realName)).toHaveCount(0);
  });

  test("shows the real name in the list of a task once the names are shown", async ({
    page,
    baseURL,
    request,
    apiURL,
    workerConfig,
  }) => {
    const { lesson } = await lessonWithStudent(request, apiURL, workerConfig);
    await startWithChoice(page, showNames);

    await page.goto(`${baseURL}${lessonPath(lesson)}/student`);

    await expect(
      page
        .getByTestId("task-instance-progress-list")
        .locator("tbody td:first-child"),
    ).toHaveText(realName);
  });

  test("shows an anonymous participant as the nickname with the info icon when the names are shown, and offers no switch to change it (known quirk)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await makeLesson(request, apiURL, { isAnonymous: true });
    const studentId = freshId();
    await mockWork(page, lesson, {
      analyses: [
        analysisWithTree({
          lesson,
          studentId,
          tree: tree("break", 3),
          solutionId: 1,
        }),
      ],
      references: [referenceWithTree(lesson)],
    });
    await startWithChoice(page, showNames);

    await page.goto(`${baseURL}${lessonPath(lesson)}/analysis`);

    const name = page.getByText(nicknameFor(studentId));
    await expect(name).toHaveText(
      `${nicknameFor(studentId)} ${cannotDecryptText}`,
    );
    await expect(infoIcon(name)).toHaveCount(1);
    await expect(anonymizeSwitch(page)).toHaveCount(0);
  });

  test("shows Decrypting... in the cell of a student before the real name", async ({
    page,
    baseURL,
    request,
    apiURL,
    workerConfig,
  }) => {
    const { lesson } = await lessonWithStudent(request, apiURL, workerConfig);
    await startWithChoice(page, showNames);
    await recordFirstCell(page);

    await openProgress(page, baseURL!, lesson);

    await expect(namesOnPage(page)).toHaveText(realName);
    expect(await seenTexts(page)).toEqual([decryptingText, realName]);
  });

  test("shows Decrypting... before the nickname too, although nothing has to be decrypted (known quirk)", async ({
    page,
    baseURL,
    request,
    apiURL,
    workerConfig,
  }) => {
    const { lesson, studentId } = await lessonWithStudent(
      request,
      apiURL,
      workerConfig,
    );
    await recordFirstCell(page);

    await openProgress(page, baseURL!, lesson);

    await expect(namesOnPage(page)).toHaveText(nicknameFor(studentId));
    expect(await seenTexts(page)).toEqual([
      decryptingText,
      nicknameFor(studentId),
    ]);
  });

  test("shows the mark and the placeholder in French", async ({
    page,
    baseURL,
    request,
    apiURL,
    workerConfig,
  }) => {
    const { lesson, studentId } = await lessonWithStudent(
      request,
      apiURL,
      workerConfig,
      { pseudonym: "garbage" },
    );
    await startWithChoice(page, showNames);
    await openProgress(page, baseURL!, lesson);
    await expect(infoIcon(namesOnPage(page)).locator("title")).toHaveText(
      cannotDecryptText,
    );

    await chooseFrench(page);

    await expect(infoIcon(namesOnPage(page)).locator("title")).toHaveText(
      "Impossible de d\u00e9chiffrer l'identit\u00e9",
    );
    await expect(bodyRows(page)).toHaveCount(1);
    await expect(namesOnPage(page)).toContainText(nicknameFor(studentId, "fr"));
  });

  test("shows the placeholder in French while the name is decrypted", async ({
    page,
    baseURL,
    request,
    apiURL,
    workerConfig,
  }) => {
    const { lesson } = await lessonWithStudent(request, apiURL, workerConfig);
    await page.addInitScript(() => {
      localStorage.setItem(
        "localizationState",
        JSON.stringify({ locale: "fr" }),
      );
    });
    await startWithChoice(page, showNames);
    await recordFirstCell(page);

    await openProgress(page, baseURL!, lesson);

    await expect(namesOnPage(page)).toHaveText(realName);
    expect(await seenTexts(page)).toEqual(["D\u00e9chiffrement...", realName]);
  });
});

/** Records every text the first cell of the progress list takes. */
const recordFirstCell = (page: Page): Promise<unknown> =>
  page.addInitScript(() => {
    const target = window as unknown as { seen: string[] };
    target.seen = [];
    new MutationObserver(() => {
      const text = document
        .querySelector('[data-testid="progress-list"] tbody td')
        ?.textContent?.trim();
      if (text !== undefined && text !== target.seen.at(-1)) {
        target.seen.push(text);
      }
    }).observe(document, {
      subtree: true,
      childList: true,
      characterData: true,
    });
  });

const seenTexts = (page: Page): Promise<string[]> =>
  page.evaluate(() => (window as unknown as { seen: string[] }).seen);
