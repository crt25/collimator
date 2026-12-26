import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { call, flag, listener, actor, lit, seq } from "./code-distance-ast";
import {
  expectContents,
  family,
  labelsOf,
  nameOf,
  openGroups,
  switchOn,
  titleOf,
  type Member,
} from "./grouping-automatic-helpers";

const aa = (count: number): Member => ({ program: family("aa", count) });
const bb = (count: number): Member => ({ program: family("bb", count) });

/** A program of three calls of "aa" and one call of the function `last`. */
const withLast = (last: string): Member => ({
  program: [
    actor([
      listener(
        flag,
        seq(
          call("aa", lit("1")),
          call("aa", lit("1")),
          call("aa", lit("1")),
          call(last, lit("1")),
        ),
      ),
    ]),
  ],
});

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the automatic groups around the reference solutions", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("puts all students into one group A when there is no reference solution", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openGroups(page, baseURL!, request, apiURL, [aa(2), bb(5), aa(9)]);

    await switchOn(page);

    await expectContents(page, {
      A: { students: [nameOf(0), nameOf(1), nameOf(2)] },
    });
  });

  test("puts every student into the group of the only reference solution, however different the program is", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openGroups(page, baseURL!, request, apiURL, [aa(5), bb(5)], [aa(4)]);

    await switchOn(page);

    await expectContents(page, {
      A: { students: [nameOf(0), nameOf(1)], references: [titleOf(0)] },
    });
  });

  test("puts each student into the group of the closer one of two reference solutions", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openGroups(
      page,
      baseURL!,
      request,
      apiURL,
      [aa(5), bb(3), bb(5)],
      [aa(4), bb(4)],
    );

    await switchOn(page);

    await expectContents(page, {
      A: { students: [nameOf(0)], references: [titleOf(0)] },
      B: { students: [nameOf(1), nameOf(2)], references: [titleOf(1)] },
    });
  });

  test("puts a student whose program equals a reference solution into the group of that reference", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openGroups(
      page,
      baseURL!,
      request,
      apiURL,
      [bb(4), aa(5)],
      [aa(4), bb(4)],
    );

    await switchOn(page);

    await expectContents(page, {
      A: { students: [nameOf(1)], references: [titleOf(0)] },
      B: { students: [nameOf(0)], references: [titleOf(1)] },
    });
  });

  test("puts a student who is equally far from two reference solutions into the group of the later one", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openGroups(
      page,
      baseURL!,
      request,
      apiURL,
      [withLast("zz")],
      [withLast("xx"), withLast("yy")],
    );

    await switchOn(page);

    await expectContents(page, {
      A: { references: [titleOf(0)] },
      B: { students: [nameOf(0)], references: [titleOf(1)] },
    });
  });

  test("makes a group of its own for a reference solution which no student is close to and letters the groups in the order of the references", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openGroups(
      page,
      baseURL!,
      request,
      apiURL,
      [aa(5), aa(6)],
      [aa(4), bb(4), { program: family("cc", 4) }],
    );

    await switchOn(page);

    await expectContents(page, {
      A: { students: [nameOf(0), nameOf(1)], references: [titleOf(0)] },
      B: { references: [titleOf(1)] },
      C: { references: [titleOf(2)] },
    });
    expect(await labelsOf(page)).toEqual(["A", "B", "C"]);
  });
});
