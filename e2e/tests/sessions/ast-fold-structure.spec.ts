import { useAdminUser } from "../../authentication-helpers";
import { test } from "../../helpers";
import {
  actor,
  analysisLesson,
  breaking,
  breaks,
  callStatement,
  chooseSubtask,
  condition,
  declaration,
  expectRanges,
  listener,
  literal,
  loop,
  named,
  openPrograms,
  sequence,
  simple,
  variable,
  type Node,
} from "./analysis-ast-mapping-helpers";

/** A listener with one event parameter whose action sequence carries a component of its own. */
const listenerWithAction = (
  parameters: Node[],
  statements: Node[],
  actionComponent: string,
): Node => ({
  ...listener([], { parameters }),
  action: sequence(statements, actionComponent),
});

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the structure kept when a sub-task is chosen", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("drops what has the chosen component below an actor of another component", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      [
        actor(
          [
            listener(breaks(2), { component: "a" }),
            listener(breaks(3), { component: "b" }),
          ],
          [],
          "b",
        ),
      ],
    ]);
    await expectRanges(page, { statement: "5 - 5" });

    await chooseSubtask(page, "b");
    // the listener of the other component is gone, the actor stays
    await expectRanges(page, { statement: "3 - 3" });

    await chooseSubtask(page, "a");
    // the actor of the other component is gone with the listener inside it
    await expectRanges(page, { statement: "0 - 0" });
  });

  test("keeps the listeners of the chosen component and without a component, and drops the others", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      [
        actor([
          listener(breaks(1), { component: "a" }),
          listener(breaks(2), { component: "b" }),
          listener(breaks(4)),
        ]),
      ],
    ]);
    await expectRanges(page, { statement: "7 - 7" });

    await chooseSubtask(page, "a");
    await expectRanges(page, { statement: "5 - 5" });

    await chooseSubtask(page, "b");
    await expectRanges(page, { statement: "6 - 6" });
  });

  test("keeps a listener whose action belongs to another component, with an empty action", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      [actor([listenerWithAction([literal()], breaks(3), "b")]), named("a")],
    ]);
    await expectRanges(page, { statement: "3 - 3", expression: "1 - 1" });

    await chooseSubtask(page, "a");

    // the statements went with the action, the parameter of the listener stays
    await expectRanges(page, { statement: "0 - 0", expression: "1 - 1" });
  });

  test("drops one statement in the middle of a sequence and keeps its siblings", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      [
        simple([
          callStatement("first"),
          callStatement("second"),
          breaking("b"),
          callStatement("fourth"),
        ]),
        named("a"),
      ],
    ]);
    await expectRanges(page, { statement: "4 - 4" });

    await chooseSubtask(page, "a");

    await expectRanges(page, { statement: "3 - 3" });
  });

  test("reaches a node nested in a listener, a loop and a condition, and keeps the ones around it", async ({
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
            null,
            sequence([
              condition(
                null,
                sequence([callStatement("print", [], "b")]),
                sequence([]),
              ),
            ]),
          ),
        ]),
        named("a"),
      ],
    ]);
    await expectRanges(page, {
      loop: "1 - 1",
      condition: "1 - 1",
      statement: "3 - 3",
    });

    await chooseSubtask(page, "a");

    await expectRanges(page, {
      loop: "1 - 1",
      condition: "1 - 1",
      statement: "2 - 2",
    });
  });

  test("keeps a condition when only its first branch belongs to another component", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      [
        simple([
          condition(null, sequence(breaks(2), "b"), sequence(breaks(1))),
        ]),
        named("a"),
      ],
    ]);
    await expectRanges(page, { condition: "1 - 1", statement: "4 - 4" });

    await chooseSubtask(page, "a");

    // the branch of the other component is empty, the other branch stays
    await expectRanges(page, { condition: "1 - 1", statement: "2 - 2" });
  });

  test("keeps a condition when only its second branch belongs to another component", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      [
        simple([
          condition(null, sequence(breaks(1)), sequence(breaks(2), "b")),
        ]),
        named("a"),
      ],
    ]);
    await expectRanges(page, { condition: "1 - 1", statement: "4 - 4" });

    await chooseSubtask(page, "a");

    await expectRanges(page, { condition: "1 - 1", statement: "2 - 2" });
  });

  test("drops a condition of another component with both of its branches", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      [
        simple([
          condition(null, sequence(breaks(1)), sequence(breaks(1)), "b"),
          breaking(),
        ]),
        named("a"),
      ],
    ]);
    await expectRanges(page, { condition: "1 - 1", statement: "4 - 4" });

    await chooseSubtask(page, "a");

    await expectRanges(page, { condition: "0 - 0", statement: "1 - 1" });
  });

  test("handles three loops: the body, the test and the loop itself belong to another component", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      [
        simple([
          loop(variable(), sequence(breaks(2), "b")),
          loop(variable("b"), sequence(breaks(1))),
          loop(null, sequence(breaks(1)), "b"),
        ]),
        named("a"),
      ],
    ]);
    await expectRanges(page, {
      loop: "3 - 3",
      statement: "7 - 7",
      expression: "2 - 2",
    });

    await chooseSubtask(page, "a");

    // the first loop has an empty body, the second no test, the third is gone
    await expectRanges(page, {
      loop: "2 - 2",
      statement: "3 - 3",
      expression: "1 - 1",
    });
  });

  test("keeps the declarations of the chosen component, in the actor and in a listener, with their bodies", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    const program = [
      actor(
        [listener([declaration("h", sequence(breaks(1)), undefined, "a")])],
        [declaration("f", sequence(breaks(2)), undefined, "a")],
      ),
    ];
    await openPrograms(page, baseURL!, lesson, [program]);
    await expectRanges(page, { functionDeclaration: "2 - 2" });
    await expectRanges(page, { statement: "5 - 5" });

    await chooseSubtask(page, "a");

    await expectRanges(page, {
      functionDeclaration: "2 - 2",
      statement: "5 - 5",
    });
  });

  test("drops the declarations of another component with their bodies", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    const program = [
      actor(
        [listener([declaration("h", sequence(breaks(1)), undefined, "b")])],
        [declaration("f", sequence(breaks(2)), undefined, "b")],
      ),
      named("a"),
    ];
    await openPrograms(page, baseURL!, lesson, [program]);
    await expectRanges(page, { functionDeclaration: "2 - 2" });

    await chooseSubtask(page, "a");

    await expectRanges(page, {
      functionDeclaration: "0 - 0",
      statement: "0 - 0",
    });
  });
});
