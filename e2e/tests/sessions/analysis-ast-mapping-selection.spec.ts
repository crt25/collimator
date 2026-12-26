/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  actor,
  analysisLesson,
  breaking,
  breaks,
  callStatement,
  chooseOption,
  chooseSubtask,
  comparisonTag,
  declaration,
  expectRanges,
  heading,
  listener,
  named,
  literal,
  nicknameFor,
  openPrograms,
  press,
  rangeOf,
  sequence,
  simple,
  subtaskClear,
  subtaskValue,
  sweepChart,
  thumbs,
} from "./analysis-ast-mapping-helpers";

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the nodes of a chosen sub-task", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("leaves out the actors of the other components", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      [simple(breaks(2), "a"), simple(breaks(3), "b")],
    ]);
    await expectRanges(page, { statement: "5 - 5" });

    await chooseSubtask(page, "a");

    await expectRanges(page, { statement: "2 - 2" });
  });

  test("gives back all nodes when the choice is cleared, and does not change what is chosen from", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      [simple(breaks(2), "a"), simple(breaks(3), "b")],
    ]);

    await chooseSubtask(page, "a");
    await expectRanges(page, { statement: "2 - 2" });
    // the second choice starts from all nodes, not from the ones left by the first
    await chooseSubtask(page, "b");
    await expectRanges(page, { statement: "3 - 3" });
    await subtaskClear(page).click();

    await expect(subtaskValue(page)).toHaveText("All sub-tasks");
    await expectRanges(page, { statement: "5 - 5" });
  });

  test("keeps the nodes without a component in every sub-task", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      [simple(breaks(4)), simple(breaks(2), "a"), named("b")],
    ]);
    await expectRanges(page, { statement: "6 - 6" });

    await chooseSubtask(page, "b");
    await expectRanges(page, { statement: "4 - 4" });

    await chooseSubtask(page, "a");
    await expectRanges(page, { statement: "6 - 6" });
  });

  test("takes the nodes of a listener of another component with it, though they have no component", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      [actor([listener(breaks(3), { component: "b" })]), named("a")],
    ]);
    await expectRanges(page, { statement: "3 - 3" });

    await chooseSubtask(page, "a");

    await expectRanges(page, { statement: "0 - 0" });
  });

  test("drops a statement of another component from a listener which stays", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      [simple([breaking("a"), breaking("b"), breaking()])],
    ]);
    await expectRanges(page, { statement: "3 - 3" });

    await chooseSubtask(page, "a");

    await expectRanges(page, { statement: "2 - 2" });
  });

  test("drops the listener of another component and keeps its sibling", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      [
        actor([
          listener(breaks(2), { component: "a" }),
          listener(breaks(5), { component: "b" }),
        ]),
      ],
    ]);
    await expectRanges(page, { statement: "7 - 7" });

    await chooseSubtask(page, "a");

    await expectRanges(page, { statement: "2 - 2" });
  });

  test("drops an event parameter of another component", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      [
        actor([
          listener([breaking("a")], {
            parameters: [literal(), literal("b")],
          }),
        ]),
      ],
    ]);
    await expectRanges(page, { expression: "2 - 2" });

    await chooseSubtask(page, "a");

    await expectRanges(page, { expression: "1 - 1" });
  });

  test("drops the declarations of another component, in the actor and in a listener", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    const program = [
      actor(
        [
          listener([
            sequence([declaration("h", sequence([]), undefined, "b")]),
          ]),
        ],
        [
          declaration("f", sequence([]), undefined, "a"),
          declaration("g", sequence([]), undefined, "b"),
        ],
      ),
    ];
    await openPrograms(page, baseURL!, lesson, [program]);
    await expectRanges(page, { functionDeclaration: "3 - 3" });

    await chooseSubtask(page, "a");

    await expectRanges(page, { functionDeclaration: "1 - 1" });
  });

  test("counts zero for an analysis which has nothing of the chosen sub-task, and the chosen amount for the others", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      [simple(breaks(2), "a")],
      [simple(breaks(4), "b")],
    ]);
    await expectRanges(page, { statement: "2 - 4" });

    await chooseSubtask(page, "a");

    await expectRanges(page, { statement: "0 - 2" });
  });

  test("keeps the student and the reference analyses apart when a sub-task is chosen", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(
      page,
      baseURL!,
      lesson,
      [[simple(breaks(2), "a"), simple(breaks(4), "b")]],
      [[simple(breaks(3), "a"), simple(breaks(1), "b")]],
    );
    // the solutions are listed under the heading of their kind
    const students = heading(page, "Student solutions").locator("..");
    const references = heading(page, "Reference solutions").locator("..");
    const expectKinds = async () => {
      await expect(comparisonTag(students, nicknameFor(1001))).toHaveCount(1);
      await expect(comparisonTag(students, "model answer 1")).toHaveCount(0);
      await expect(comparisonTag(references, "model answer 1")).toHaveCount(1);
      await expect(comparisonTag(references, nicknameFor(1001))).toHaveCount(0);
    };
    await expectKinds();
    await expectRanges(page, { statement: "4 - 6" });

    await chooseSubtask(page, "a");

    // both programs are narrowed, and each stays what it was
    await expectRanges(page, { statement: "2 - 3" });
    await expectKinds();
  });

  test("keeps following the chosen sub-task when a filter is changed", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    await openPrograms(page, baseURL!, lesson, [
      [simple(breaks(2), "a"), simple(breaks(3), "b")],
      [simple(breaks(4), "a"), simple(breaks(1), "b")],
    ]);
    await chooseSubtask(page, "a");
    await expectRanges(page, { statement: "2 - 4" });

    await press(
      page,
      thumbs(page.getByTestId("statement-filter-form")).nth(0),
      "ArrowRight",
    );

    await expect(await rangeOf(page, "statement")).toHaveText("3 - 4");
    await expect(subtaskValue(page)).toHaveText("a");
  });

  test("puts the numbers of the chosen sub-task on both axes of the chart", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const lesson = await analysisLesson(request, apiURL);
    const print = (count: number) =>
      callStatement(
        "print",
        Array.from({ length: count }, () => literal()),
      );
    await openPrograms(page, baseURL!, lesson, [
      [simple([print(1), breaking()], "a"), simple([print(3)], "b")],
      [simple(breaks(3), "a"), simple([print(1)], "b")],
    ]);
    await chooseOption(page, "analysis-y-axis", "expression");
    await expect
      .poll(async () => (await sweepChart(page)).map(({ x, y }) => ({ x, y })))
      .toEqual([
        { x: 3, y: 4 },
        { x: 4, y: 1 },
      ]);

    await chooseSubtask(page, "a");

    await expect
      .poll(async () => (await sweepChart(page)).map(({ x, y }) => ({ x, y })))
      .toEqual([
        { x: 2, y: 1 },
        { x: 3, y: 0 },
      ]);
  });
});
