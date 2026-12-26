import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  actor,
  addFilter,
  builtInCriterion,
  callExpression,
  callStatement,
  calls,
  chooseFunction,
  declaration,
  expressionStatement,
  flags,
  listener,
  nicknameFor,
  openEntries,
  placesOf,
  positions,
  program,
  putOnX,
  selectValue,
  sequence,
  sweepChart,
} from "./criteria-builtin-and-tests-helpers";

/** The x values of the students 1001, 1002, ... in the order of their ids. */
const xs = async (
  page: Parameters<typeof sweepChart>[0],
  count: number,
): Promise<number[]> => {
  const places = await placesOf(page, sweepChart);

  return Array.from({ length: count }, (_, index) => {
    const place = places[nicknameFor(1001 + index)];

    return place === undefined ? Number.NaN : place[0];
  });
};

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the number of built-in function calls on the x axis", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("puts a solution at the number of calls written as statements and as expressions, added together", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openEntries(page, baseURL!, request, apiURL, [
      { program: calls("move") },
      {
        program: program([expressionStatement(callExpression("move"))]),
        tests: flags(1, 1),
      },
      {
        program: program([
          callStatement("f"),
          expressionStatement(callExpression("f")),
          callStatement("f"),
        ]),
        tests: flags(2),
      },
    ]);

    await putOnX(page, "builtInFunctionCall");

    await expect(selectValue(page, "analysis-x-axis")).toHaveText(
      "Built-in Function Calls",
    );
    await expect.poll(() => xs(page, 3), { timeout: 30000 }).toEqual([1, 1, 3]);
  });

  test("counts a call in every position the walk visits once", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const all = Object.entries(positions("target"));
    await openEntries(
      page,
      baseURL!,
      request,
      apiURL,
      all.map(([, [tree]]) => ({ program: tree })),
    );

    await putOnX(page, "builtInFunctionCall");

    await expect
      .poll(() => xs(page, all.length), { timeout: 30000 })
      .toEqual(all.map(([, [, count]]) => count));
  });

  test("adds up the calls of different functions and counts a solution without calls as 0", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openEntries(page, baseURL!, request, apiURL, [
      { program: calls("a", "b", "b") },
      { program: program([]), tests: flags(0, 2) },
    ]);

    await putOnX(page, "builtInFunctionCall");

    await expect.poll(() => xs(page, 2), { timeout: 30000 }).toEqual([3, 0]);
  });

  test("leaves out the calls of a function which is declared in the same program", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openEntries(page, baseURL!, request, apiURL, [
      // declared g, called twice, and one call of a
      {
        program: program(
          [callStatement("g"), callStatement("g"), callStatement("a")],
          [declaration("g")],
        ),
      },
      // g is declared in another actor than the one which calls it
      {
        program: [
          actor([listener([])], [declaration("g")]),
          actor([listener([callStatement("g"), callStatement("a")])]),
        ],
        tests: flags(2),
      },
      // calls before and after the declaration are treated the same
      {
        program: [
          actor([listener([callStatement("g")])]),
          actor([listener([])], [declaration("g")]),
          actor([listener([callStatement("g")])]),
        ],
        tests: flags(3),
      },
      // a recursive call inside its own declaration
      {
        program: program(
          [],
          [declaration("g", sequence([callStatement("g")]))],
        ),
        tests: flags(4),
      },
      // a declaration which nobody calls
      { program: program([], [declaration("g")]), tests: flags(5) },
    ]);

    await putOnX(page, "builtInFunctionCall");

    await expect
      .poll(() => xs(page, 5), { timeout: 30000 })
      .toEqual([1, 1, 0, 0, 0]);
  });

  test("counts every call on the axis even when the filter names one function", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openEntries(page, baseURL!, request, apiURL, [
      { program: calls("a", "b", "b", "b") },
      { program: calls("a"), tests: flags(2) },
    ]);
    await putOnX(page, "builtInFunctionCall");
    await expect.poll(() => xs(page, 2), { timeout: 30000 }).toEqual([4, 1]);
    await addFilter(page, builtInCriterion);

    await chooseFunction(page, "a");

    await expect.poll(() => xs(page, 2), { timeout: 30000 }).toEqual([4, 1]);
  });
});
