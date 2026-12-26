import { useAdminUser } from "../../authentication-helpers";
import { test } from "../../helpers";
import {
  emptyText,
  expect,
  fakeStudent,
  insertStudent,
  nameCells,
  nameOf,
  newClass,
  openDatabase,
  pagerButton,
  rows,
  studentList,
  stubStudents,
  type ListedStudent,
} from "./class-students-helpers";

// The nickname of a student is fixed by the id, so the ids below give these names.
const nickname: Record<number, string> = {
  5: "amphibian-81",
  17: "barracuda-50",
  30: "bovid-15",
  7001: "frog-61",
  7002: "galliform-62",
  7003: "gayal-63",
  7004: "gazelle-64",
  7005: "gecko-65",
  7006: "gerbil-66",
  7007: "giraffe-67",
  7008: "goldfish-68",
  7009: "goose-70",
  7010: "gopher-95",
  7011: "grasshopper-96",
};

const stubbed = (...ids: number[]): ListedStudent[] =>
  ids.map((id) => fakeStudent(null, undefined, id));

test.describe("/class/{id}/students: the list of the students", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("shows the empty state, no table and no pagination for a class without students", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const classId = await newClass(request, apiURL);

    await page.goto(`${baseURL}/class/${classId}/students`);

    await expect(page.getByTestId("empty-state-content")).toHaveText(emptyText);
    await expect(page.getByRole("table")).toHaveCount(0);
    await expect(pagerButton(page, "Next")).toHaveCount(0);
  });

  test("shows one row for each student of the class, named by the id of the student", async ({
    page,
    baseURL,
    request,
    apiURL,
    workerConfig,
  }) => {
    const classId = await newClass(request, apiURL);
    const db = await openDatabase(workerConfig);
    try {
      for (const studentId of [7001, 7002, 7003]) {
        await insertStudent(db, classId, { studentId });
      }
    } finally {
      await db.end();
    }

    await page.goto(`${baseURL}/class/${classId}/students`);

    await expect(rows(page)).toHaveCount(3);
    for (const id of [7001, 7002, 7003]) {
      await expect(nameOf(page, id)).toHaveText(nickname[id]);
    }
    await expect(page.getByTestId("empty-state-content")).toHaveCount(0);
  });

  test("shows a table with the one column Name", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const classId = await newClass(request, apiURL);
    await stubStudents(page, classId, stubbed(7001));

    await page.goto(`${baseURL}/class/${classId}/students`);

    await expect(page.getByRole("columnheader")).toHaveText(["Name"]);
    await expect(rows(page)).toHaveCount(1);
    await expect(page.getByRole("cell")).toHaveCount(1);
  });

  test("shows ten students on one page, without a pagination bar", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const classId = await newClass(request, apiURL);
    const ids = [7001, 7002, 7003, 7004, 7005, 7006, 7007, 7008, 7009, 7010];
    await stubStudents(page, classId, stubbed(...ids));

    await page.goto(`${baseURL}/class/${classId}/students`);

    await expect(rows(page)).toHaveCount(10);
    await expect(pagerButton(page, "Next")).toHaveCount(0);
    await expect(pagerButton(page, "Previous")).toHaveCount(0);
  });

  test("shows ten students and a pagination bar for eleven, the eleventh on the next page", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const classId = await newClass(request, apiURL);
    const ids = [
      7001, 7002, 7003, 7004, 7005, 7006, 7007, 7008, 7009, 7010, 7011,
    ];
    await stubStudents(page, classId, stubbed(...ids));

    await page.goto(`${baseURL}/class/${classId}/students`);

    await expect(rows(page)).toHaveCount(10);
    await expect(nameOf(page, 7010)).toHaveText(nickname[7010]);
    await expect(nameCells(page)).toHaveCount(20);
    await expect(pagerButton(page, "Next")).toBeEnabled();
    await expect(pagerButton(page, "Previous")).toBeDisabled();

    await pagerButton(page, "Next").click();

    await expect(rows(page)).toHaveCount(1);
    await expect(nameOf(page, 7011)).toHaveText(nickname[7011]);
    await expect(pagerButton(page, "Next")).toBeDisabled();
    await expect(pagerButton(page, "Previous")).toBeEnabled();

    await pagerButton(page, "Previous").click();

    await expect(rows(page)).toHaveCount(10);
    await expect(nameOf(page, 7001)).toHaveText(nickname[7001]);
  });

  test("keeps the order in which the server sends the students", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const classId = await newClass(request, apiURL);
    await stubStudents(page, classId, stubbed(30, 5, 17));

    await page.goto(`${baseURL}/class/${classId}/students`);

    await expect(rows(page)).toHaveText([
      new RegExp(`^${nickname[30]}\\s*$`),
      new RegExp(`^${nickname[5]}\\s*$`),
      new RegExp(`^${nickname[17]}\\s*$`),
    ]);
  });

  test("does not sort when the Name header is clicked and shows no sort icon (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const classId = await newClass(request, apiURL);
    await stubStudents(page, classId, stubbed(30, 5, 17));
    await page.goto(`${baseURL}/class/${classId}/students`);
    const header = page.getByRole("columnheader", { name: "Name" });
    await expect(rows(page)).toHaveCount(3);

    await header.click();
    await header.click();

    await expect(rows(page)).toHaveText([
      new RegExp(`^${nickname[30]}\\s*$`),
      new RegExp(`^${nickname[5]}\\s*$`),
      new RegExp(`^${nickname[17]}\\s*$`),
    ]);
    await expect(header.locator("svg")).toHaveCount(0);
    await expect(header).not.toHaveAttribute("aria-sort", /./);
  });

  test("gives the paragraph and the span inside it the same test id of the name (known quirk?)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const classId = await newClass(request, apiURL);
    await stubStudents(page, classId, stubbed(7001));

    await page.goto(`${baseURL}/class/${classId}/students`);

    const both = page.getByTestId("student-7001-name");
    await expect(both).toHaveCount(2);
    await expect(both.nth(0)).toHaveJSProperty("tagName", "P");
    await expect(both.nth(1)).toHaveJSProperty("tagName", "SPAN");
    await expect(both.nth(0).locator("span")).toHaveCount(1);
  });

  test("does not list a student who was removed", async ({
    page,
    baseURL,
    request,
    apiURL,
    workerConfig,
  }) => {
    const classId = await newClass(request, apiURL);
    const db = await openDatabase(workerConfig);
    try {
      await insertStudent(db, classId, { studentId: 7004 });
      await insertStudent(db, classId, {
        studentId: 7005,
        deletedAt: new Date(),
      });
    } finally {
      await db.end();
    }

    await page.goto(`${baseURL}/class/${classId}/students`);

    await expect(rows(page)).toHaveCount(1);
    await expect(nameOf(page, 7004)).toHaveText(nickname[7004]);
    await expect(page.getByTestId("student-7005-name")).toHaveCount(0);
  });

  test("does not list a student of another class", async ({
    page,
    baseURL,
    request,
    apiURL,
    workerConfig,
  }) => {
    const mine = await newClass(request, apiURL);
    const other = await newClass(request, apiURL);
    const db = await openDatabase(workerConfig);
    try {
      await insertStudent(db, other, { studentId: 7006 });
    } finally {
      await db.end();
    }

    await page.goto(`${baseURL}/class/${mine}/students`);

    await expect(page.getByTestId("empty-state-content")).toHaveText(emptyText);
    await expect(studentList(page).getByRole("row")).toHaveCount(0);

    await page.goto(`${baseURL}/class/${other}/students`);

    await expect(rows(page)).toHaveCount(1);
    await expect(nameOf(page, 7006)).toHaveText(nickname[7006]);
  });
});
