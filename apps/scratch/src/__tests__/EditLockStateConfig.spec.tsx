import { test, expect } from "playwright-test-coverage";
import { defineCustomMessageEvent } from "./mock-message-event";
import {
  buildTask,
  getSavedCrtConfig,
  loadTaskFile,
} from "./lock-state-helpers";
import { ScratchEditorPage } from "./page-objects/scratch-editor";

const locks = {
  "hidden-id": "hidden",
  "shared-id": "shared",
  "free-id": "free",
} as const;

// the variable that the test task has on its own, it is saved with the default state
const base = { "`jEk@4|i[#Fk?(8x)AV.-my variable": "free" } as const;

const variables = {
  Stage: { "hidden-id": ["secret", 1] as [string, unknown] },
  Sprite1: {
    "shared-id": ["shared", 2] as [string, unknown],
    "free-id": ["free", 3] as [string, unknown],
  },
};

test.describe("/edit lock states in the CRT config", () => {
  test.beforeEach(async ({ page, baseURL }) => {
    await defineCustomMessageEvent(page);
    await page.addInitScript(() => {
      window.postedMessages = [];
      // @ts-expect-error - we mock the parent window
      window.parent = {
        postMessage: (message: unknown, options: unknown) => {
          window.postedMessages.push({ message, options });
        },
      };
    });
    await page.goto(`${baseURL!}/edit`);
    await page.waitForSelector(ScratchEditorPage.zoomResetButtonSelector);
    await page.addStyleTag({ content: "nextjs-portal { display: none; }" });
  });

  test("keeps the lock states of a task when saving", async ({ page }) => {
    await loadTaskFile(
      page,
      await buildTask({ variables, crt: { lockStateByVariableId: locks } }),
    );

    expect((await getSavedCrtConfig(page)).lockStateByVariableId).toEqual({
      ...base,
      ...locks,
    });
  });

  test("saves a variable without a lock state as free", async ({ page }) => {
    await loadTaskFile(
      page,
      await buildTask({
        variables,
        crt: { lockStateByVariableId: { "hidden-id": "hidden" } },
      }),
    );

    expect((await getSavedCrtConfig(page)).lockStateByVariableId).toEqual({
      ...base,
      "hidden-id": "hidden",
      "shared-id": "free",
      "free-id": "free",
    });
  });

  test("drops the lock state of a variable that no longer exists", async ({
    page,
  }) => {
    await loadTaskFile(
      page,
      await buildTask({
        variables,
        crt: { lockStateByVariableId: { ...locks, "gone-id": "hidden" } },
      }),
    );

    const saved = (await getSavedCrtConfig(page)).lockStateByVariableId;

    expect(saved).not.toHaveProperty("gone-id");
    expect(saved).toEqual({ ...base, ...locks });
  });

  test("saves a lock state for the variables and lists of every target", async ({
    page,
  }) => {
    await loadTaskFile(
      page,
      await buildTask({
        variables,
        lists: { Sprite2: { "list-id": ["items", []] } },
        crt: {
          lockStateByVariableId: { ...locks, "list-id": "shared" },
        },
      }),
    );

    expect((await getSavedCrtConfig(page)).lockStateByVariableId).toEqual({
      ...base,
      ...locks,
      "list-id": "shared",
    });
  });

  test("saves the same lock states again after loading what it saved", async ({
    page,
  }) => {
    await loadTaskFile(
      page,
      await buildTask({
        variables,
        crt: { lockStateByVariableId: { "hidden-id": "hidden" } },
      }),
    );
    const first = await getSavedCrtConfig(page);

    const saved = await buildTask({ variables, crt: first });
    await loadTaskFile(page, saved);

    expect(await getSavedCrtConfig(page)).toEqual(first);
  });

  test("keeps the other settings of the task when saving", async ({ page }) => {
    const crt = {
      allowedBlocks: { motion_movesteps: 7, motion_goto: -1 },
      // blocks of the task, a freeze state of a block that is not there is not kept
      freezeStateByBlockId: {
        "*t~VMcxLD[(lt8Ja;s#-": "frozen" as const,
        "iY}I[=PNCjG}GzJS1G/X": "appendable" as const,
      },
      lockStateByVariableId: locks,
      newVariableLockState: "hidden" as const,
      maximumExecutionTimeInMs: 1234,
    };

    await loadTaskFile(page, await buildTask({ variables, crt }));

    const saved = await getSavedCrtConfig(page);

    expect(saved).toMatchObject({
      allowedBlocks: crt.allowedBlocks,
      freezeStateByBlockId: crt.freezeStateByBlockId,
      maximumExecutionTimeInMs: 1234,
      newVariableLockState: "hidden",
    });
    expect(saved.lockStateByVariableId).toEqual({ ...base, ...locks });
  });

  test("saves a task from before locks existed with every variable free", async ({
    page,
  }) => {
    // CRT-490: the crt.json of such a task has no lockStateByVariableId
    await loadTaskFile(
      page,
      await buildTask({ variables, crt: { allowedBlocks: {} } }),
    );

    expect((await getSavedCrtConfig(page)).lockStateByVariableId).toEqual({
      ...base,
      "hidden-id": "free",
      "shared-id": "free",
      "free-id": "free",
    });
  });

  test("does not take over the lock states of the previous task", async ({
    page,
  }) => {
    // a task without crt.json runs for the default maximum execution time when saved
    test.setTimeout(90_000);

    await loadTaskFile(
      page,
      await buildTask({ variables, crt: { lockStateByVariableId: locks } }),
    );
    await loadTaskFile(page, await buildTask({ crt: null }));

    // only the variable of the new task, with no state of the previous one
    expect(
      (await getSavedCrtConfig(page, 60_000)).lockStateByVariableId,
    ).toEqual(base);
  });

  test("fails to load a task whose crt.json is not JSON", async ({ page }) => {
    const answer = await loadTaskFile(
      page,
      await buildTask({ crt: "{not json" }),
    );

    expect(answer.error).toEqual(expect.any(String));
  });

  test("keeps the config of the open task when a load fails", async ({
    page,
  }) => {
    await loadTaskFile(
      page,
      await buildTask({ variables, crt: { lockStateByVariableId: locks } }),
    );

    const answer = await loadTaskFile(
      page,
      await buildTask({ crt: "{not json" }),
    );
    expect(answer.error).toEqual(expect.any(String));

    expect((await getSavedCrtConfig(page)).lockStateByVariableId).toEqual({
      ...base,
      ...locks,
    });
  });
});
