import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  actor,
  baseProgram,
  bodyOf,
  call,
  chooseSubtask,
  components,
  flag,
  ids,
  listener,
  openSolutions,
  paneLoads,
  panes,
  referenceOf,
  analysesBody,
  seq,
  shownIds,
  studentOf,
  subtaskClear,
  subtaskOptions,
  subtaskTrigger,
  subtaskValue,
  withLiteral,
} from "./dissimilar-solutions-helpers";

const placeholder = "All sub-tasks";

test.describe("/class/{id}/session/{id}/task/{id}/dissimilar-solutions: the sub-tasks", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("lists every component of the solutions and of the reference solutions once, with all sub-tasks as the placeholder", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openSolutions(page, baseURL!, request, apiURL, (lesson) =>
      bodyOf(
        lesson,
        [components("move", "say"), components("hide", "say")],
        [[actor([listener(flag, seq(call("move")))], [], "c3")]],
      ),
    );

    await expect(subtaskValue(page)).toHaveText(placeholder);
    await subtaskTrigger(page).click();

    await expect(subtaskOptions(page)).toHaveText(["c1", "c2", "c3"]);
  });

  test("lists no sub-task for solutions without components", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openSolutions(page, baseURL!, request, apiURL, (lesson) =>
      bodyOf(lesson, [baseProgram(), withLiteral("20")]),
    );
    await expect.poll(() => shownIds(page, ids)).toHaveLength(2);

    await subtaskTrigger(page).click();

    await expect(subtaskOptions(page)).toHaveCount(0);
  });

  test("tells the apps of the cards which sub-task to show and keeps the number of cards", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { app } = await openSolutions(
      page,
      baseURL!,
      request,
      apiURL,
      (lesson) =>
        bodyOf(lesson, [
          components("move", "say"),
          components("hide", "think"),
          components("stamp", "wait"),
        ]),
    );
    await expect
      .poll(async () =>
        (await paneLoads(page, app)).map((entry) => entry?.subTaskId),
      )
      .toEqual([undefined, undefined]);

    await chooseSubtask(page, "c1");

    await expect(subtaskValue(page)).toHaveText("c1");
    await expect
      .poll(async () =>
        (await paneLoads(page, app)).map((entry) => entry?.subTaskId),
      )
      .toEqual(["c1", "c1"]);
    await expect(panes(page)).toHaveCount(2);
  });

  test("goes back to all sub-tasks with the clear button of the select", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const { app } = await openSolutions(
      page,
      baseURL!,
      request,
      apiURL,
      (lesson) =>
        bodyOf(lesson, [
          components("move", "say"),
          components("move", "think"),
          components("hide", "say"),
        ]),
    );
    await expect.poll(() => shownIds(page, ids)).toEqual([1002, 1003]);
    await chooseSubtask(page, "c1");
    // in c1 the first two are the same, so the third is in the choice
    await expect.poll(() => shownIds(page, ids)).toEqual([1001, 1003]);
    await chooseSubtask(page, "c2");
    await expect.poll(() => shownIds(page, ids)).toEqual([1001, 1002]);

    await subtaskClear(page).click();

    await expect(subtaskValue(page)).toHaveText(placeholder);
    await expect.poll(() => shownIds(page, ids)).toEqual([1002, 1003]);
    await expect
      .poll(async () =>
        (await paneLoads(page, app)).map((entry) => entry?.subTaskId),
      )
      .toEqual([undefined, undefined]);
  });

  test("keeps a solution without the chosen component as a candidate with an empty tree", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openSolutions(page, baseURL!, request, apiURL, (lesson) =>
      analysesBody([
        studentOf(lesson, { id: 1001, ast: components("move", "say") }),
        studentOf(lesson, { id: 1002, ast: components("move", "think") }),
        studentOf(lesson, {
          id: 1003,
          ast: [actor([listener(flag, seq(call("say")))], [], "c2")],
        }),
      ]),
    );
    await expect.poll(() => shownIds(page, ids)).toEqual([1001, 1003]);

    await chooseSubtask(page, "c1");

    // 1001 and 1002 are the same in c1, so the choice takes 1003 which has
    // nothing in c1 (a student without the component is not dropped)
    await expect.poll(() => shownIds(page, ids)).toEqual([1001, 1003]);
    await expect(panes(page)).toHaveCount(2);
  });

  test("leaves a reference solution out of the choice although its components are listed", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openSolutions(page, baseURL!, request, apiURL, (lesson) =>
      analysesBody(
        [
          studentOf(lesson, { id: 1001, ast: components("move", "say") }),
          studentOf(lesson, { id: 1002, ast: components("hide", "say") }),
        ],
        [referenceOf(lesson, components("stamp", "wait"))],
      ),
    );

    await chooseSubtask(page, "c1");

    await expect.poll(() => shownIds(page, ids)).toEqual([1001, 1002]);
    await expect(panes(page)).toHaveCount(2);
  });
});
