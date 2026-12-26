import { useAdminUser } from "../../authentication-helpers";
import { test } from "../../helpers";
import {
  actor,
  analysisLesson,
  assignment,
  breaking,
  callExpression,
  callStatement,
  classDeclaration,
  continuing,
  declaration,
  expectRanges,
  expressionStatement,
  listener,
  literal,
  multiAssignment,
  openPrograms,
  operator,
  returning,
  returningValue,
  sequence,
  simple,
  variable,
  variableDeclaration,
} from "./ast-walk-helpers";

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the walk through the statements", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("walks the arguments of a call statement, which counts as a call by its name", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      [simple([callStatement("move", [operator([literal(), literal()])])])],
    ]);

    await expectRanges(page, {
      statement: "1 - 1",
      expression: "3 - 3",
      builtInFunctionCall: "1 - 1",
      customFunctionCall: "0 - 0",
    });
  });

  test("walks the target and the value of an assignment", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      [simple([assignment(variable(), operator([variable(), literal()]))])],
    ]);

    await expectRanges(page, { statement: "1 - 1", expression: "4 - 4" });
  });

  test("walks all targets and all values of a multiple assignment", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      [
        simple([
          multiAssignment([variable(), variable()], [literal(), literal()]),
        ]),
      ],
    ]);

    await expectRanges(page, { statement: "1 - 1", expression: "4 - 4" });
  });

  test("counts an expression statement and walks its expression", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      [simple([expressionStatement(callExpression("f"))])],
    ]);

    await expectRanges(page, { statement: "1 - 1", expression: "1 - 1" });
  });

  test("walks the value of a variable declaration", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      [simple([variableDeclaration(operator([literal(), literal()]))])],
    ]);

    await expectRanges(page, { statement: "1 - 1", expression: "3 - 3" });
  });

  test("walks the base classes, the decorators and the body of a class", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      [
        simple([
          classDeclaration(
            sequence([callStatement("move")]),
            [variable()],
            [callExpression("deco")],
          ),
        ]),
      ],
    ]);

    await expectRanges(page, { statement: "2 - 2", expression: "2 - 2" });
  });

  test("counts a function declaration of an actor and walks its body", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      [
        actor(
          [listener([])],
          [declaration("f", sequence([callStatement("move")]))],
        ),
      ],
    ]);

    await expectRanges(page, {
      functionDeclaration: "1 - 1",
      statement: "2 - 2",
      customFunctionCall: "0 - 0",
    });
  });

  test("counts a function declaration inside another one and walks both bodies", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      [
        simple([
          declaration(
            "f",
            sequence([declaration("g", sequence([callStatement("move")]))]),
          ),
        ]),
      ],
    ]);

    await expectRanges(page, {
      functionDeclaration: "2 - 2",
      statement: "3 - 3",
    });
  });

  test("counts return, break and continue, and does not walk the value of a return (known quirk)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      [
        simple([
          returningValue(operator([literal(), literal()])),
          breaking(),
          continuing(),
        ]),
      ],
    ]);

    // walking the value of the return would give 3 expressions
    await expectRanges(page, { statement: "3 - 3", expression: "0 - 0" });
  });

  test("counts a return without a value as a statement", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [[simple([returning()])]]);

    await expectRanges(page, { statement: "1 - 1", expression: "0 - 0" });
  });
});
