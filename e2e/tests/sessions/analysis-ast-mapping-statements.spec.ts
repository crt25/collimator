import { useAdminUser } from "../../authentication-helpers";
import { expectKnownDefect } from "../task/task-form-fields-helpers";
import { expect, test } from "../../helpers";
import {
  actor,
  analysisLesson,
  assignment,
  breaking,
  breaks,
  callExpression,
  chooseSubtask,
  classDeclaration,
  condition,
  continuing,
  declaration,
  expectRanges,
  expressionStatement,
  listener,
  literal,
  loop,
  multiAssignment,
  named,
  openPrograms,
  operator,
  rangeOf,
  returning,
  sequence,
  simple,
  subtaskOptions,
  subtaskTrigger,
  variable,
  variableDeclaration,
  callStatement,
  type Node,
} from "./analysis-ast-mapping-helpers";

/** The program of the tests: some statements in one listener, and a node which names the component "a". */
const withComponentA = (statements: Node[]): Node[] => [
  simple(statements),
  named("a"),
];

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the statements of a chosen sub-task", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("drops a function declaration whose body belongs to another component", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    const program = [
      actor(
        [listener([breaking("a")])],
        [declaration("f", sequence([breaking()], "b"))],
      ),
    ];
    await openPrograms(page, baseURL!, lesson, [program]);
    await expectRanges(page, {
      functionDeclaration: "1 - 1",
      statement: "3 - 3",
    });

    await chooseSubtask(page, "a");

    // the declaration goes with its body: not even an empty declaration stays
    await expectRanges(page, {
      functionDeclaration: "0 - 0",
      statement: "1 - 1",
    });
  });

  test("neither counts nor lists the decorators of a function declaration (known quirk)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    const program = [
      actor(
        [listener([breaking("a")])],
        [declaration("f", sequence([]), [literal("b"), literal()])],
      ),
    ];
    await openPrograms(page, baseURL!, lesson, [program]);

    // the two decorator expressions are not counted and the component of one
    // of them is not offered, with or without a sub-task
    await expectRanges(page, {
      expression: "0 - 0",
      functionDeclaration: "1 - 1",
    });
    await subtaskTrigger(page).click();
    await expect(subtaskOptions(page)).toHaveText(["a"]);
    await subtaskOptions(page).first().click();
    await expectRanges(page, {
      expression: "0 - 0",
      functionDeclaration: "1 - 1",
    });
  });

  test("keeps a condition with empty branches when its branches belong to another component", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      withComponentA([condition(variable(), sequence(breaks(2), "b"))]),
    ]);
    await expectRanges(page, { condition: "1 - 1", statement: "3 - 3" });

    await chooseSubtask(page, "a");

    await expectRanges(page, { condition: "1 - 1", statement: "1 - 1" });
  });

  test("keeps a condition without its test when the test belongs to another component", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      withComponentA([
        condition(operator([variable(), variable()], "b"), sequence([])),
      ]),
    ]);
    await expectRanges(page, { condition: "1 - 1", expression: "3 - 3" });

    await chooseSubtask(page, "a");

    await expectRanges(page, { condition: "1 - 1", expression: "0 - 0" });
  });

  test("keeps a loop without its body and its test when they belong to another component", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      withComponentA([
        loop(operator([variable(), variable()], "b"), sequence(breaks(2), "b")),
      ]),
    ]);
    await expectRanges(page, {
      loop: "1 - 1",
      statement: "3 - 3",
      expression: "3 - 3",
    });

    await chooseSubtask(page, "a");

    await expectRanges(page, {
      loop: "1 - 1",
      statement: "1 - 1",
      expression: "0 - 0",
    });
  });

  test("drops an assignment of which the target or the value belongs to another component", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      withComponentA([
        assignment(variable(), literal()),
        assignment(variable(), literal("b")),
        assignment(variable("b"), literal()),
      ]),
    ]);
    await expectRanges(page, { statement: "3 - 3", expression: "6 - 6" });

    await chooseSubtask(page, "a");

    await expectRanges(page, { statement: "1 - 1", expression: "2 - 2" });
  });

  test("drops a variable declaration of which the value belongs to another component", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      withComponentA([
        variableDeclaration(literal()),
        variableDeclaration(literal("b")),
      ]),
    ]);
    await expectRanges(page, { statement: "2 - 2", expression: "2 - 2" });

    await chooseSubtask(page, "a");

    await expectRanges(page, { statement: "1 - 1", expression: "1 - 1" });
  });

  test("drops an expression statement of which the whole expression belongs to another component", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      withComponentA([
        expressionStatement(literal()),
        expressionStatement(literal("b")),
      ]),
    ]);
    await expectRanges(page, { statement: "2 - 2", expression: "2 - 2" });

    await chooseSubtask(page, "a");

    await expectRanges(page, { statement: "1 - 1", expression: "1 - 1" });
  });

  test("keeps a function call statement and drops the arguments of another component", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      withComponentA([
        callStatement("print", [literal(), literal(), literal("b")]),
      ]),
    ]);
    await expectRanges(page, { statement: "1 - 1", expression: "3 - 3" });

    await chooseSubtask(page, "a");

    await expectRanges(page, { statement: "1 - 1", expression: "2 - 2" });
  });

  test("keeps or drops return, break and continue by their own component", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      withComponentA([
        returning(),
        breaking(),
        continuing(),
        returning("b"),
        breaking("b"),
        continuing("b"),
      ]),
    ]);
    await expectRanges(page, { statement: "6 - 6" });

    await chooseSubtask(page, "a");

    await expectRanges(page, { statement: "3 - 3" });
  });

  test("keeps a multiple assignment and drops the values of another component", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      withComponentA([
        multiAssignment([variable(), variable()], [literal(), literal("b")]),
      ]),
    ]);
    await expectRanges(page, { statement: "1 - 1", expression: "4 - 4" });

    await chooseSubtask(page, "a");

    await expectRanges(page, { statement: "1 - 1", expression: "3 - 3" });
  });

  test("drops the targets of a multiple assignment which belong to another component (B)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      withComponentA([
        multiAssignment([variable(), variable("b")], [literal()]),
      ]),
    ]);
    await expectRanges(page, { statement: "1 - 1", expression: "3 - 3" });
    const expressions = await rangeOf(page, "expression");

    await chooseSubtask(page, "a");

    // the statement is kept (the control), and the target of the other
    // component should be gone: it is counted still
    await expectRanges(page, { statement: "1 - 1" });
    await expectKnownDefect(
      expect(expressions).toHaveText("2 - 2", { timeout: 3000 }),
    );
  });

  test("drops the statements of another component inside a class (B)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      withComponentA([
        classDeclaration(sequence([breaking("b"), breaking()])),
        breaking("b"),
      ]),
    ]);
    await expectRanges(page, { statement: "4 - 4" });
    const statements = await rangeOf(page, "statement");

    await chooseSubtask(page, "a");

    // the statement of the other component outside the class is gone (the
    // control); the one inside the class should be too
    await expect(statements).not.toHaveText("4 - 4");
    await expectKnownDefect(
      expect(statements).toHaveText("2 - 2", { timeout: 3000 }),
    );
  });

  test("drops the base classes and decorators of a class which belong to another component", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      withComponentA([
        classDeclaration(
          sequence([]),
          [literal(), literal("b")],
          [literal(), literal("b")],
        ),
      ]),
    ]);
    await expectRanges(page, { statement: "1 - 1", expression: "4 - 4" });

    await chooseSubtask(page, "a");

    await expectRanges(page, { statement: "1 - 1", expression: "2 - 2" });
  });

  test("drops the parts of another component inside the expression of an expression statement (B)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      withComponentA([
        expressionStatement(callExpression("print", [literal("b")])),
        expressionStatement(literal("b")),
      ]),
    ]);
    await expectRanges(page, { statement: "2 - 2", expression: "3 - 3" });
    const expressions = await rangeOf(page, "expression");

    await chooseSubtask(page, "a");

    // the statement of which the whole expression is foreign is gone (the
    // control); the argument of the other component inside the call should be
    // gone too
    await expectRanges(page, { statement: "1 - 1" });
    await expectKnownDefect(
      expect(expressions).toHaveText("1 - 1", { timeout: 3000 }),
    );
  });
});
