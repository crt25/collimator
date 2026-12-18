import { test, expect } from "playwright-test-coverage";
import { defineCustomMessageEvent } from "./mock-message-event";
import {
  buildTask,
  getSavedProject,
  loadTaskFile,
  openRoute,
} from "./lock-state-helpers";
import { EditTaskPage } from "./page-objects/edit-task";
import type { Page } from "playwright/test";

class EditPage extends EditTaskPage {
  constructor(page: Page) {
    super(page);
  }
}

const START = 1;

const block = (
  opcode: string,
  fields: object,
  inputs: object,
  extra: object,
): object => ({
  opcode,
  next: null,
  parent: null,
  inputs,
  fields,
  shadow: false,
  topLevel: true,
  ...extra,
});

/** "when flag clicked, change [count] by 1, add thing to [items]" on Sprite1, far from the other blocks. */
const countingScript = (wait = false): { [id: string]: unknown } => ({
  hat: block(
    "event_whenflagclicked",
    {},
    {},
    { next: "change", x: 700, y: 700 },
  ),
  change: {
    ...block(
      "data_changevariableby",
      { VARIABLE: ["count", "count-id"] },
      { VALUE: [1, [4, "1"]] },
      { next: "add", topLevel: false },
    ),
    parent: "hat",
  },
  add: {
    ...block(
      "data_addtolist",
      { LIST: ["items", "items-id"] },
      { ITEM: [1, [10, "thing"]] },
      { next: wait ? "wait" : null, topLevel: false },
    ),
    parent: "change",
  },
  ...(wait
    ? {
        wait: {
          ...block(
            "control_wait",
            {},
            { DURATION: [1, [5, "30"]] },
            { topLevel: false },
          ),
          parent: "add",
        },
      }
    : {}),
});

/**
 * "when flag clicked, change [count] by 1, wait 1 second, change [count] by 1, add thing to [items]":
 * a run is visible on the monitor while it runs, so a second run can be told from the first.
 */
const twoStepScript = (): { [id: string]: unknown } => ({
  hat: block(
    "event_whenflagclicked",
    {},
    {},
    { next: "first", x: 700, y: 700 },
  ),
  first: {
    ...block(
      "data_changevariableby",
      { VARIABLE: ["count", "count-id"] },
      { VALUE: [1, [4, "1"]] },
      { next: "pause", topLevel: false },
    ),
    parent: "hat",
  },
  pause: {
    ...block(
      "control_wait",
      {},
      { DURATION: [1, [5, "1"]] },
      { next: "second", topLevel: false },
    ),
    parent: "first",
  },
  second: {
    ...block(
      "data_changevariableby",
      { VARIABLE: ["count", "count-id"] },
      { VALUE: [1, [4, "1"]] },
      { next: "add", topLevel: false },
    ),
    parent: "pause",
  },
  add: {
    ...block(
      "data_addtolist",
      { LIST: ["items", "items-id"] },
      { ITEM: [1, [10, "thing"]] },
      { topLevel: false },
    ),
    parent: "second",
  },
});

const monitor = {
  id: "count-id",
  mode: "default",
  opcode: "data_variable",
  params: { VARIABLE: "count" },
  spriteName: null,
  value: START,
  width: 0,
  height: 0,
  x: 5,
  y: 5,
  visible: true,
};

const loadCountingTask = async (
  page: Page,
  {
    base,
    wait,
    twoStep,
  }: { base: "test" | "assertion"; wait?: boolean; twoStep?: boolean },
): Promise<void> => {
  await loadTaskFile(
    page,
    await buildTask({
      base,
      variables: { Stage: { "count-id": ["count", START] } },
      lists: { Stage: { "items-id": ["items", []] } },
      blocks: { Sprite1: twoStep ? twoStepScript() : countingScript(wait) },
      monitors: [monitor],
      crt: {},
    }),
  );
};

const countValue = (page: Page) =>
  page.locator("[class*='monitor_value']").first();

test.describe("/edit variable values after a run", () => {
  test.beforeEach(async ({ page, baseURL }) => {
    await defineCustomMessageEvent(page);
    await openRoute(page, baseURL!, "edit");
  });

  test("saves the start values of a variable and a list after a run", async ({
    page,
  }) => {
    const editor = new EditPage(page);

    await loadCountingTask(page, { base: "assertion" });
    await editor.pressGreenFlag();
    await expect(countValue(page)).toHaveText(String(START + 1));

    const stage = (await getSavedProject(page)).targets.find(
      ({ name }) => name === "Stage",
    )!;

    expect(stage.variables["count-id"]).toEqual(["count", START]);
    expect(stage.lists["items-id"]).toEqual(["items", []]);
  });

  test("starts every run with the start values when assertions are enabled", async ({
    page,
  }) => {
    const editor = new EditPage(page);

    await loadCountingTask(page, { base: "test", twoStep: true });
    // the start values are the ones when assertions are enabled
    await editor.enableAssertions();
    await editor.pressGreenFlag();
    await expect(countValue(page)).toHaveText(String(START + 2));

    await editor.pressGreenFlag();

    // the second run starts over: the monitor goes back to START + 1 on its way to START + 2.
    // Without the reset it would go on from START + 2 to START + 3 and START + 4.
    await expect(countValue(page)).toHaveText(String(START + 1));
    await expect(countValue(page)).toHaveText(String(START + 2));
  });

  test("resets the values when the stop button is pressed and assertions are enabled", async ({
    page,
  }) => {
    const editor = new EditPage(page);

    await loadCountingTask(page, { base: "test", wait: true });
    await editor.enableAssertions();
    await editor.pressGreenFlag();
    await expect(countValue(page)).toHaveText(String(START + 1));
    await editor.pressStopButton();

    await expect(countValue(page)).toHaveText(String(START));
  });

  test("keeps the values of a run when assertions are not enabled", async ({
    page,
  }) => {
    const editor = new EditPage(page);

    await loadCountingTask(page, { base: "test" });
    await editor.pressGreenFlag();
    await expect(countValue(page)).toHaveText(String(START + 1));
    await editor.pressGreenFlag();

    await expect(countValue(page)).toHaveText(String(START + 2));
  });
});
