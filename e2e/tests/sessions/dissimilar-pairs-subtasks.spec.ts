import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { focusUntil } from "../robustness/data-loading-helpers";
import {
  actor,
  bodyOf,
  call,
  chooseSubtask,
  expectPairs,
  flag,
  ids,
  listener,
  numberField,
  openPairs,
  paneLoads,
  pair,
  rowCount,
  seq,
  setNumber,
  shownPairs,
  subtaskClear,
  subtaskOptions,
  subtaskTrigger,
  subtaskValue,
  baseProgram,
  withLiteral,
  type Node,
} from "./dissimilar-pairs-helpers";

/** A program of two components, each with one statement. */
const components = (first: string, second: string): Node[] => [
  actor([listener(flag, seq(call(first)))], [], "c1"),
  actor([listener(flag, seq(call(second)))], [], "c2"),
];

const placeholder = "All sub-tasks";

test.describe("/class/{id}/session/{id}/task/{id}/dissimilar-pairs: the sub-tasks", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("lists every component of the programs once as a sub-task", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openPairs(page, baseURL!, request, apiURL, (lesson) =>
      bodyOf(lesson, [
        components("move", "say"),
        components("move", "think"),
        components("hide", "say"),
      ]),
    );

    await subtaskTrigger(page).click();

    await expect(subtaskOptions(page)).toHaveText(["c1", "c2"]);
    await expect(subtaskValue(page)).toHaveText(placeholder);
  });

  test("lists no sub-task for programs without components", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openPairs(page, baseURL!, request, apiURL, (lesson) =>
      bodyOf(lesson, [baseProgram(), withLiteral("20")]),
    );
    await expect.poll(() => rowCount(page)).toBe(1);

    await subtaskTrigger(page).click();

    await expect(subtaskOptions(page)).toHaveCount(0);
  });

  test("pairs the programs on the chosen sub-task only and tells the panes which sub-task to show", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { app } = await openPairs(page, baseURL!, request, apiURL, (lesson) =>
      bodyOf(lesson, [
        components("move", "say"),
        components("move", "think"),
        components("hide", "stamp"),
      ]),
    );
    await setNumber(page, "pairs", 9);
    await expectPairs(page, ["1001-1002", "1001-1003", "1002-1003"]);

    await chooseSubtask(page, "c1");

    // the first components of the programs 1 and 2 are the same
    await expectPairs(page, ["1001-1003", "1002-1003"]);
    await expect
      .poll(async () =>
        (await paneLoads(page, app)).map((entry) => entry?.subTaskId),
      )
      .toEqual(["c1", "c1", "c1", "c1"]);

    await chooseSubtask(page, "c2");

    await expectPairs(page, ["1001-1002", "1001-1003", "1002-1003"]);
    await expect
      .poll(async () =>
        (await paneLoads(page, app)).map((entry) => entry?.subTaskId),
      )
      .toEqual(Array(6).fill("c2"));
  });

  test("hides a pair which differs only outside the chosen sub-task and brings it back with the other sub-task", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openPairs(page, baseURL!, request, apiURL, (lesson) =>
      bodyOf(lesson, [components("move", "say"), components("move", "think")]),
    );
    await expect.poll(() => shownPairs(page, ids)).toEqual([pair(1001, 1002)]);

    await chooseSubtask(page, "c1");

    await expect.poll(() => rowCount(page)).toBe(0);
    await expect(page.locator("iframe")).toHaveCount(0);
    await chooseSubtask(page, "c2");
    await expect.poll(() => shownPairs(page, ids)).toEqual([pair(1001, 1002)]);
  });

  test("returns to all sub-tasks with the clear button of the select", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { app } = await openPairs(page, baseURL!, request, apiURL, (lesson) =>
      bodyOf(lesson, [components("move", "say"), components("move", "think")]),
    );
    await chooseSubtask(page, "c1");
    await expect.poll(() => rowCount(page)).toBe(0);
    await expect(subtaskValue(page)).toHaveText("c1");

    await subtaskClear(page).click();

    await expect(subtaskValue(page)).toHaveText(placeholder);
    await expect.poll(() => shownPairs(page, ids)).toEqual([pair(1001, 1002)]);
    await expect
      .poll(async () =>
        (await paneLoads(page, app)).map((entry) => entry?.subTaskId),
      )
      .toEqual([undefined, undefined]);
  });

  test("keeps the sub-task and the number when the analyses are asked for again", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { answered } = await openPairs(
      page,
      baseURL!,
      request,
      apiURL,
      (lesson) =>
        bodyOf(lesson, [
          components("move", "say"),
          components("hide", "say"),
          components("stamp", "say"),
        ]),
    );
    await setNumber(page, "pairs", 3);
    await chooseSubtask(page, "c1");
    await expectPairs(page, ["1001-1002", "1001-1003", "1002-1003"]);
    await chooseSubtask(page, "c2");
    await expect.poll(() => rowCount(page)).toBe(0);
    await chooseSubtask(page, "c1");
    await expect.poll(() => rowCount(page)).toBe(3);

    await focusUntil(page, () => answered.urls.length > 1);

    await expect(subtaskValue(page)).toHaveText("c1");
    await expect(numberField(page, "pairs")).toHaveValue("3");
    await expect.poll(() => rowCount(page)).toBe(3);
  });
});
