import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  actor,
  analysisLesson,
  breaking,
  breaks,
  callStatement,
  condition,
  declaration,
  expectRanges,
  listener,
  literal,
  loop,
  openPrograms,
  operator,
  sequence,
  simple,
  variable,
} from "./ast-walk-helpers";

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the walk through the structure of a program", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("does not count actors and listeners as statements", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [[simple([])]]);

    await expectRanges(page, { statement: "0 - 0", expression: "0 - 0" });
  });

  test("counts the children of a sequence, not the sequence", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      [
        simple([
          callStatement("move", [literal()]),
          callStatement("turn", [literal()]),
          callStatement("say", [literal()]),
        ]),
      ],
    ]);

    await expectRanges(page, { statement: "3 - 3", expression: "3 - 3" });
  });

  test("counts a condition, walks its test and both branches", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      [
        simple([
          condition(
            operator([variable(), literal()]),
            sequence([callStatement("say", [literal()])]),
            sequence([callStatement("hide")]),
          ),
        ]),
      ],
    ]);

    await expectRanges(page, {
      statement: "3 - 3",
      expression: "4 - 4",
      condition: "1 - 1",
    });
  });

  test("walks both branches of a condition which has no test", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      [
        simple([
          condition(
            null,
            sequence([callStatement("say", [literal()])]),
            sequence([callStatement("hide")]),
          ),
        ]),
      ],
    ]);

    await expectRanges(page, {
      statement: "3 - 3",
      expression: "1 - 1",
      condition: "1 - 1",
    });
  });

  test("counts a loop, walks its test and its body", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      [
        simple([
          loop(
            operator([variable(), literal()]),
            sequence([callStatement("move", [literal()])]),
          ),
        ]),
      ],
    ]);

    await expectRanges(page, {
      loop: "1 - 1",
      statement: "2 - 2",
      expression: "4 - 4",
    });
  });

  test("walks the body of a loop which has no test", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      [simple([loop(null, sequence([callStatement("move", [literal()])]))])],
    ]);

    await expectRanges(page, {
      loop: "1 - 1",
      statement: "2 - 2",
      expression: "1 - 1",
    });
  });

  test("walks conditions and loops nested four levels deep", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      [
        simple([
          loop(
            variable(),
            sequence([
              condition(
                variable(),
                sequence([
                  loop(
                    variable(),
                    sequence([
                      condition(
                        variable(),
                        sequence([callStatement("move")]),
                        sequence([]),
                      ),
                    ]),
                  ),
                ]),
                sequence([]),
              ),
            ]),
          ),
        ]),
      ],
    ]);

    await expectRanges(page, {
      condition: "2 - 2",
      loop: "2 - 2",
      statement: "5 - 5",
      expression: "4 - 4",
    });
  });

  test("adds up all actors, all listeners and the functions of the actors", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      [
        actor(
          [listener(breaks(2)), listener(breaks(1))],
          [declaration("f", sequence([breaking()]))],
        ),
        actor([listener(breaks(1)), listener(breaks(3))]),
      ],
    ]);

    await expectRanges(page, {
      statement: "9 - 9",
      functionDeclaration: "1 - 1",
    });
  });

  test("walks every program on its own", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      [simple(breaks(1))],
      [simple(breaks(4))],
    ]);

    await expect(async () => {
      await expectRanges(page, { statement: "1 - 4" });
    }).toPass();
  });
});
