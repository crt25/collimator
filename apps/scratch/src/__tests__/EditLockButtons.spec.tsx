import { test, expect } from "playwright-test-coverage";
import { defineCustomMessageEvent } from "./mock-message-event";
import {
  buildTask,
  getSavedCrtConfig,
  loadTaskFile,
  lockButton,
  openRoute,
  openVariablesCategory,
  paletteReporter,
} from "./lock-state-helpers";
import type { Page } from "playwright/test";

const hidden = "🔒";
const shared = "🔓";
const free = "✍️";

const loadTaskWithLocks = async (page: Page): Promise<void> => {
  const answer = await loadTaskFile(
    page,
    await buildTask({
      variables: {
        Stage: {
          "id-hidden": ["alpha", 1],
          "id-shared": ["beta", 2],
          "id-free": ["gamma", 3],
        },
      },
      lists: { Stage: { "id-list": ["items", []] } },
      crt: {
        lockStateByVariableId: {
          "id-hidden": "hidden",
          "id-shared": "shared",
          "id-free": "free",
          "id-list": "hidden",
        },
      },
    }),
  );
  expect(answer.error).toBeUndefined();
  await openVariablesCategory(page);
};

test.describe("/edit lock buttons of task variables", () => {
  test.beforeEach(async ({ page, baseURL }) => {
    await defineCustomMessageEvent(page);
    await openRoute(page, baseURL!, "edit");
  });

  test("shows a lock button with the lock state on every variable and list", async ({
    page,
  }) => {
    await loadTaskWithLocks(page);

    await expect(lockButton(page, "id-hidden")).toHaveText(hidden);
    await expect(lockButton(page, "id-shared")).toHaveText(shared);
    await expect(lockButton(page, "id-free")).toHaveText(free);
    await expect(lockButton(page, "id-list")).toHaveText(hidden);
  });

  test("shows every variable to the teacher, also the hidden one", async ({
    page,
  }) => {
    await loadTaskWithLocks(page);

    await expect(paletteReporter(page, "id-hidden")).toHaveCount(1);
    await expect(paletteReporter(page, "id-shared")).toHaveCount(1);
    await expect(paletteReporter(page, "id-free")).toHaveCount(1);
  });

  test("changes the lock state from hidden to shared to free and back when the button is clicked", async ({
    page,
  }) => {
    await loadTaskWithLocks(page);
    const button = lockButton(page, "id-hidden");

    await button.click();
    await expect(button).toHaveText(shared);
    await button.click();
    await expect(button).toHaveText(free);
    await button.click();
    await expect(button).toHaveText(hidden);
  });

  test("saves the lock state that was picked", async ({ page }) => {
    await loadTaskWithLocks(page);

    await lockButton(page, "id-hidden").click();
    await expect(lockButton(page, "id-hidden")).toHaveText(shared);

    expect(
      (await getSavedCrtConfig(page)).lockStateByVariableId["id-hidden"],
    ).toBe("shared");
  });

  test("remembers the picked lock state for the next new variable", async ({
    page,
  }) => {
    await loadTaskWithLocks(page);
    await lockButton(page, "id-free").click(); // free -> hidden

    await page.getByText("Make a Variable", { exact: true }).first().click();
    await page
      .locator("input[class*='prompt_variable-name-text-input']")
      .fill("delta");
    await page.keyboard.press("Enter");

    const saved = await getSavedCrtConfig(page);
    const created = Object.entries(saved.lockStateByVariableId).filter(
      ([id]) => !id.startsWith("id-") && !id.startsWith("`"),
    );

    expect(saved.newVariableLockState).toBe("hidden");
    expect(created).toEqual([[expect.any(String), "hidden"]]);
  });

  // module 1, S10: the default config must not be shared between loads
  test("does not take over the last picked lock state in a task loaded later", async ({
    page,
  }) => {
    // a task without crt.json runs for the default maximum execution time when saved
    test.setTimeout(90_000);

    await loadTaskWithLocks(page);
    await lockButton(page, "id-free").click();

    await loadTaskFile(page, await buildTask({ crt: null }));

    expect(
      (await getSavedCrtConfig(page, 60_000)).newVariableLockState,
    ).toBeUndefined();
  });

  // module 1, S13: after a failed load the open task keeps its lock buttons
  test("still shows the lock states of the open task after a load fails", async ({
    page,
  }) => {
    await loadTaskWithLocks(page);

    await loadTaskFile(page, await buildTask({ crt: "{not json" }));
    await openVariablesCategory(page);

    await expect(lockButton(page, "id-hidden")).toHaveText(hidden);
    await expect(lockButton(page, "id-shared")).toHaveText(shared);
  });
});
