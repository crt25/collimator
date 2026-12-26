import { BrowserContext, Page } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { test } from "../../helpers";
import {
  adminKey,
  anonymizeSwitch,
  asPseudonym,
  cannotDecryptText,
  chooseFrench,
  expect,
  fakeStudent,
  infoIcon,
  type ListedStudent,
  insertStudent,
  nameOf,
  newClass,
  openDatabase,
  stubStudents,
  toggleAnonymization,
  watchConsole,
} from "./class-students-helpers";

const real = "Ada Lovelace";

/** A class with one student whose name the admin can decrypt, in real rows. */
const classWithKnownStudent = async (
  request: Parameters<typeof newClass>[0],
  apiURL: string,
  workerConfig: Parameters<typeof openDatabase>[0],
  studentId: number,
): Promise<number> => {
  const classId = await newClass(request, apiURL);
  const db = await openDatabase(workerConfig);
  try {
    const key = await adminKey(db);
    await insertStudent(db, classId, {
      studentId,
      keyPairId: key.id,
      pseudonym: await key.encrypt(real),
    });
  } finally {
    await db.end();
  }

  return classId;
};

const keyPairIdOfAdmin = async (
  workerConfig: Parameters<typeof openDatabase>[0],
): Promise<number> => {
  const db = await openDatabase(workerConfig);
  try {
    return (await adminKey(db)).id;
  } finally {
    await db.end();
  }
};

test.describe("/class/{id}/students: the names of the students", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("shows the nickname of the student id, without an icon, and has the switch on by default", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const classId = await newClass(request, apiURL);
    await stubStudents(page, classId, [fakeStudent(null, undefined, 7007)]);

    await page.goto(`${baseURL}/class/${classId}/students`);

    await expect(nameOf(page, 7007)).toHaveText("giraffe-67");
    await expect(infoIcon(nameOf(page, 7007))).toHaveCount(0);
    await expect(anonymizeSwitch(page)).toBeChecked();
    expect(
      await page.evaluate(() => localStorage.getItem("anonymization")),
    ).toBeNull();
  });

  test("shows the nickname and an info icon when the names are shown but the key pair of the student is gone", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const classId = await newClass(request, apiURL);
    await stubStudents(page, classId, [fakeStudent(null, undefined, 7008)]);
    await page.goto(`${baseURL}/class/${classId}/students`);
    await expect(nameOf(page, 7008)).toHaveText("goldfish-68");

    await toggleAnonymization(page);

    await expect(anonymizeSwitch(page)).not.toBeChecked();
    await expect(nameOf(page, 7008)).toHaveText(
      `goldfish-68 ${cannotDecryptText}`,
    );
    await expect(infoIcon(nameOf(page, 7008))).toHaveCount(1);
    await expect(nameOf(page, 7008).locator("svg title")).toHaveText(
      cannotDecryptText,
    );
  });

  test("shows the nickname and an info icon when the student was encrypted with the key pair of another teacher", async ({
    page,
    baseURL,
    request,
    apiURL,
    workerConfig,
  }) => {
    const classId = await newClass(request, apiURL);
    const adminKeyId = await keyPairIdOfAdmin(workerConfig);
    await stubStudents(page, classId, [
      fakeStudent(adminKeyId + 1000, undefined, 7009),
    ]);
    await page.goto(`${baseURL}/class/${classId}/students`);
    await expect(nameOf(page, 7009)).toHaveText("goose-70");

    await toggleAnonymization(page);

    await expect(nameOf(page, 7009)).toHaveText(
      `goose-70 ${cannotDecryptText}`,
    );
    await expect(infoIcon(nameOf(page, 7009))).toHaveCount(1);
  });

  test("shows the nickname and an info icon for an empty pseudonym, without a console error", async ({
    page,
    baseURL,
    request,
    apiURL,
    workerConfig,
  }) => {
    const classId = await newClass(request, apiURL);
    const adminKeyId = await keyPairIdOfAdmin(workerConfig);
    await stubStudents(page, classId, [fakeStudent(adminKeyId, "", 7010)]);
    const watched = watchConsole(page);
    await page.goto(`${baseURL}/class/${classId}/students`);
    await expect(nameOf(page, 7010)).toHaveText("gopher-95");

    await toggleAnonymization(page);

    await expect(nameOf(page, 7010)).toHaveText(
      `gopher-95 ${cannotDecryptText}`,
    );
    await expect(infoIcon(nameOf(page, 7010))).toHaveCount(1);
    expect(
      watched.lines.filter((line) => /decryption failed/.test(line.text)),
    ).toEqual([]);
  });

  test("shows the real name, without an icon, when the names are shown and the admin can decrypt it", async ({
    page,
    baseURL,
    request,
    apiURL,
    workerConfig,
  }) => {
    const classId = await classWithKnownStudent(
      request,
      apiURL,
      workerConfig,
      7011,
    );
    await page.goto(`${baseURL}/class/${classId}/students`);
    await expect(nameOf(page, 7011)).toHaveText("grasshopper-96");

    await toggleAnonymization(page);

    await expect(nameOf(page, 7011)).toHaveText(real);
    await expect(infoIcon(nameOf(page, 7011))).toHaveCount(0);

    await toggleAnonymization(page);

    await expect(nameOf(page, 7011)).toHaveText("grasshopper-96");
  });

  test("shows only the nickname while the names are anonymized, although the admin can decrypt them", async ({
    page,
    baseURL,
    request,
    apiURL,
    workerConfig,
  }) => {
    const classId = await classWithKnownStudent(
      request,
      apiURL,
      workerConfig,
      7012,
    );

    await page.goto(`${baseURL}/class/${classId}/students`);

    await expect(nameOf(page, 7012)).toHaveText("grouse-97");
    await expect(page.getByText(real)).toHaveCount(0);
    await expect(page.locator("body")).not.toContainText("Lovelace");
    await expect(infoIcon(nameOf(page, 7012))).toHaveCount(0);
  });

  test("falls back to the nickname and an info icon, and logs it, for a pseudonym the key cannot decrypt", async ({
    page,
    baseURL,
    request,
    apiURL,
    workerConfig,
  }) => {
    const classId = await newClass(request, apiURL);
    const adminKeyId = await keyPairIdOfAdmin(workerConfig);
    await stubStudents(page, classId, [
      fakeStudent(adminKeyId, undefined, 7013),
    ]);
    const watched = watchConsole(page);
    await page.goto(`${baseURL}/class/${classId}/students`);
    await expect(nameOf(page, 7013)).toHaveText("guan-98");

    await toggleAnonymization(page);

    await expect(nameOf(page, 7013)).toHaveText(`guan-98 ${cannotDecryptText}`);
    await expect(infoIcon(nameOf(page, 7013))).toHaveCount(1);
    await expect
      .poll(() =>
        watched.lines.some(
          (line) =>
            line.type === "error" &&
            line.text.includes("Student identity decryption failed"),
        ),
      )
      .toBe(true);
  });

  test("keeps the choice of the switch after a reload", async ({
    page,
    baseURL,
    request,
    apiURL,
    workerConfig,
  }) => {
    const classId = await classWithKnownStudent(
      request,
      apiURL,
      workerConfig,
      7014,
    );
    await page.goto(`${baseURL}/class/${classId}/students`);
    await expect(nameOf(page, 7014)).toHaveText("guanaco-99");
    await toggleAnonymization(page);
    await expect(nameOf(page, 7014)).toHaveText(real);

    await page.reload();

    await expect(anonymizeSwitch(page)).not.toBeChecked();
    await expect(nameOf(page, 7014)).toHaveText(real);
    expect(
      await page.evaluate(() => localStorage.getItem("anonymization")),
    ).toBe('{"showActualName":true}');
  });

  test("changes the names in a second tab of the browser without a reload", async ({
    page,
    context,
    baseURL,
    request,
    apiURL,
    workerConfig,
  }) => {
    const classId = await classWithKnownStudent(
      request,
      apiURL,
      workerConfig,
      7015,
    );
    const second = await openSecondTab(
      context,
      `${baseURL}/class/${classId}/students`,
    );
    await page.goto(`${baseURL}/class/${classId}/students`);
    await expect(nameOf(page, 7015)).toHaveText("guineafowl-0");
    await expect(nameOf(second, 7015)).toHaveText("guineafowl-0");

    await toggleAnonymization(page);

    await expect(nameOf(second, 7015)).toHaveText(real);
    await expect(anonymizeSwitch(second)).not.toBeChecked();
  });

  test("shows the name of a student in French, in the language chosen in the header", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const classId = await newClass(request, apiURL);
    await stubStudents(page, classId, [fakeStudent(null, undefined, 7008)]);
    await page.goto(`${baseURL}/class/${classId}/students`);
    await expect(nameOf(page, 7008)).toHaveText("goldfish-68");

    await chooseFrench(page);

    await expect(nameOf(page, 7008)).toHaveText("poisson rouge-68");
  });

  test("shows Decrypting... in the cell of a student before the name", async ({
    page,
    baseURL,
    request,
    apiURL,
    workerConfig,
  }) => {
    const classId = await classWithKnownStudent(
      request,
      apiURL,
      workerConfig,
      7016,
    );
    await page.addInitScript(() => {
      const target = window as unknown as { seen: string[] };
      target.seen = [];
      new MutationObserver(() => {
        const text = document.querySelector(
          '[data-testid="student-7016-name"]',
        )?.textContent;
        if (text !== undefined && text !== target.seen.at(-1)) {
          target.seen.push(text as string);
        }
      }).observe(document, {
        subtree: true,
        childList: true,
        characterData: true,
      });
    });

    await page.goto(`${baseURL}/class/${classId}/students`);

    await expect(nameOf(page, 7016)).toHaveText("gull-1");
    const seen = await page.evaluate(
      () => (window as unknown as { seen: string[] }).seen,
    );
    expect(seen.map((text) => text.trim())).toEqual([
      "Decrypting...",
      "gull-1",
    ]);
  });

  test("follows a name which changes in a later answer of the server", async ({
    page,
    baseURL,
    request,
    apiURL,
    workerConfig,
  }) => {
    const classId = await newClass(request, apiURL);
    const db = await openDatabase(workerConfig);
    let key;
    try {
      key = await adminKey(db);
    } finally {
      await db.end();
    }
    const student = (name: string): Promise<ListedStudent> =>
      key
        .encrypt(name)
        .then((bytes) => fakeStudent(key.id, asPseudonym(bytes), 7017));
    const answer = await stubStudents(page, classId, [await student("Ada")]);
    await page.goto(`${baseURL}/class/${classId}/students`);
    await toggleAnonymization(page);
    await expect(nameOf(page, 7017)).toHaveText("Ada");

    answer.students = [await student("Grace")];
    const before = answer.requests();
    await expect(async () => {
      await page.evaluate(() => window.dispatchEvent(new Event("focus")));
      expect(answer.requests()).toBeGreaterThan(before);
    }).toPass({ intervals: [500, 1000], timeout: 20_000 });

    await expect(nameOf(page, 7017)).toHaveText("Grace");
  });
});

const openSecondTab = async (
  context: BrowserContext,
  url: string,
): Promise<Page> => {
  const second = await context.newPage();
  await second.goto(url);

  return second;
};
