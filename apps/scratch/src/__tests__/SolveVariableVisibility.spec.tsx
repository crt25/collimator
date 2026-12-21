import { test, expect } from "playwright-test-coverage";
import { defineCustomMessageEvent } from "./mock-message-event";
import {
  buildTask,
  loadTaskFile,
  lockButton,
  openRoute,
  openVariablesCategory,
  paletteReporter,
} from "./lock-state-helpers";
import type { Page } from "playwright/test";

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
        // the Variables category is there for a student when the task allows variables
        allowedBlocks: { variables: true },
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

/**
 * The entries of the context menu that opens on a reporter in the palette.
 * Scratch builds the menu while it handles the click, so it is there when the click returns,
 * or there is none because there is nothing to offer. The test of the free variable reads
 * its menu in the same way, and would fail if the menu came later.
 */
const contextMenuOf = async (
  page: Page,
  variableId: string,
): Promise<string[]> => {
  await paletteReporter(page, variableId).click({ button: "right" });

  const texts = await page
    .locator(".blocklyContextMenu .goog-menuitem")
    .allInnerTexts();

  await page.keyboard.press("Escape");

  return texts;
};

test.describe("/solve task variables as a student", () => {
  test.beforeEach(async ({ page, baseURL }) => {
    await defineCustomMessageEvent(page);
    await openRoute(page, baseURL!, "solve");
  });

  test("does not offer a hidden variable or list in the palette", async ({
    page,
  }) => {
    await loadTaskWithLocks(page);

    await expect(paletteReporter(page, "id-free")).toHaveCount(1);
    await expect(paletteReporter(page, "id-hidden")).toHaveCount(0);
    await expect(paletteReporter(page, "id-list")).toHaveCount(0);
  });

  test("offers a shared and a free variable in the palette", async ({
    page,
  }) => {
    await loadTaskWithLocks(page);

    await expect(paletteReporter(page, "id-shared")).toHaveCount(1);
    await expect(paletteReporter(page, "id-free")).toHaveCount(1);
  });

  test("does not show lock buttons", async ({ page }) => {
    await loadTaskWithLocks(page);

    await expect(paletteReporter(page, "id-free")).toHaveCount(1);
    await expect(lockButton(page, "id-free")).toHaveCount(0);
    await expect(lockButton(page, "id-shared")).toHaveCount(0);
  });

  test("lets a student rename and delete a free variable", async ({ page }) => {
    await loadTaskWithLocks(page);

    const menu = await contextMenuOf(page, "id-free");

    expect(menu.length).toBeGreaterThan(0);
    expect(menu.some((text) => /rename/i.test(text))).toBe(true);
    expect(menu.some((text) => /delete/i.test(text))).toBe(true);
  });

  test("does not let a student rename or delete a shared variable", async ({
    page,
  }) => {
    await loadTaskWithLocks(page);

    // a free variable has a menu, so right clicks do open menus here
    expect((await contextMenuOf(page, "id-free")).length).toBeGreaterThan(0);

    const menu = await contextMenuOf(page, "id-shared");

    expect(menu.some((text) => /rename/i.test(text))).toBe(false);
    expect(menu.some((text) => /delete/i.test(text))).toBe(false);
  });
});
