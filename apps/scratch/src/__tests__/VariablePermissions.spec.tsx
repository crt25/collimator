import { test, expect } from "playwright-test-coverage";
import { VariableLockStates } from "../blocks/types";
import { isHiddenInSensingOf } from "../permissions/sensing-of-permissions";
import {
  VariableAction,
  getLockState,
  isVariableActionAllowed,
} from "../permissions/variable-permissions";
import type VM from "@scratch/scratch-vm";

/*
 * The permission matrix of task variables, run in the node process of the test runner
 * on a VM-shaped stub: the functions only read crtConfig, canEditTask and the targets.
 */

type Variable = { id: string; name: string };
type Targets = { [targetName: string]: Variable[] };

const makeVm = ({
  locks,
  canEditTask = false,
  targets = {},
}: {
  locks?: { [variableId: string]: VariableLockStates };
  canEditTask?: boolean;
  targets?: Targets;
}): VM => {
  const toTarget = (name: string, variables: Variable[]) => ({
    isStage: name === "_stage_",
    sprite: { name },
    variables: Object.fromEntries(variables.map((v) => [v.id, v])),
  });

  const all = Object.entries(targets).map(([name, variables]) =>
    toTarget(name, variables),
  );

  return {
    canEditTask,
    crtConfig: locks && { lockStateByVariableId: locks },
    runtime: {
      targets: all,
      getTargetForStage: () => all.find((t) => t.isStage),
      getSpriteTargetByName: (name: string) =>
        all.find((t) => !t.isStage && t.sprite.name === name),
    },
  } as unknown as VM;
};

const allowed = (vm: VM, id: string): Record<VariableAction, boolean> =>
  Object.fromEntries(
    Object.values(VariableAction).map((action) => [
      action,
      isVariableActionAllowed(vm, action, id),
    ]),
  ) as Record<VariableAction, boolean>;

const everything = {
  [VariableAction.SeeOnStage]: true,
  [VariableAction.OfferInMenus]: true,
  [VariableAction.Change]: true,
  [VariableAction.Rename]: true,
  [VariableAction.Delete]: true,
};

test.describe("task variable permissions", () => {
  test("lets a teacher do everything with a hidden variable", () => {
    const vm = makeVm({
      canEditTask: true,
      locks: { v: VariableLockStates.hidden },
    });

    expect(allowed(vm, "v")).toEqual(everything);
  });

  test("lets a student only see a hidden variable on the stage", () => {
    const vm = makeVm({ locks: { v: VariableLockStates.hidden } });

    expect(allowed(vm, "v")).toEqual({
      ...everything,
      [VariableAction.OfferInMenus]: false,
      [VariableAction.Change]: false,
      [VariableAction.Rename]: false,
      [VariableAction.Delete]: false,
    });
  });

  test("lets a student use and change a shared variable but not rename or delete it", () => {
    const vm = makeVm({ locks: { v: VariableLockStates.shared } });

    expect(allowed(vm, "v")).toEqual({
      ...everything,
      [VariableAction.Rename]: false,
      [VariableAction.Delete]: false,
    });
  });

  test("lets a student do everything with a free variable", () => {
    const vm = makeVm({ locks: { v: VariableLockStates.free } });

    expect(allowed(vm, "v")).toEqual(everything);
  });

  test("treats a variable without an entry as free", () => {
    const vm = makeVm({ locks: { other: VariableLockStates.hidden } });

    expect(allowed(vm, "v")).toEqual(everything);
  });

  test("treats every variable as free when there is no config", () => {
    const vm = makeVm({});

    expect(getLockState(vm, "v")).toBeUndefined();
    expect(allowed(vm, "v")).toEqual(everything);
  });

  test("returns the lock state of the variable", () => {
    const vm = makeVm({ locks: { v: VariableLockStates.shared } });

    expect(getLockState(vm, "v")).toBe(VariableLockStates.shared);
    expect(getLockState(vm, "w")).toBeUndefined();
  });
});

test.describe("(property) of (sprite) permissions", () => {
  const hidden = { score: VariableLockStates.hidden };

  test("never hides a built-in property, even if a hidden variable has its name", () => {
    const vm = makeVm({
      locks: { a: VariableLockStates.hidden },
      targets: { _stage_: [{ id: "a", name: "volume" }] },
    });

    expect(isHiddenInSensingOf(vm, "volume", "_stage_")).toBe(false);
    expect(isHiddenInSensingOf(vm, "volume", undefined)).toBe(false);
  });

  test("only looks at the picked sprite", () => {
    const vm = makeVm({
      locks: { a: hidden.score, b: VariableLockStates.free },
      targets: {
        _stage_: [{ id: "a", name: "score" }],
        Sprite2: [{ id: "b", name: "score" }],
      },
    });

    expect(isHiddenInSensingOf(vm, "score", "_stage_")).toBe(true);
    expect(isHiddenInSensingOf(vm, "score", "Sprite2")).toBe(false);
  });

  test("looks at every target when a reporter is plugged in", () => {
    const vm = makeVm({
      locks: { a: hidden.score },
      targets: { _stage_: [], Sprite2: [{ id: "a", name: "score" }] },
    });

    expect(isHiddenInSensingOf(vm, "score", undefined)).toBe(true);
    expect(isHiddenInSensingOf(vm, "other", undefined)).toBe(false);
  });

  test("takes _stage_ for the stage, also when a sprite is called Stage", () => {
    const vm = makeVm({
      locks: { a: VariableLockStates.free, b: hidden.score },
      targets: {
        _stage_: [{ id: "a", name: "score" }],
        Stage: [{ id: "b", name: "score" }],
      },
    });

    expect(isHiddenInSensingOf(vm, "score", "_stage_")).toBe(false);
    expect(isHiddenInSensingOf(vm, "score", "Stage")).toBe(true);
  });

  test("does not hide a shared variable", () => {
    const vm = makeVm({
      locks: { a: VariableLockStates.shared },
      targets: { _stage_: [{ id: "a", name: "score" }] },
    });

    expect(isHiddenInSensingOf(vm, "score", "_stage_")).toBe(false);
  });

  test("does not hide anything from a teacher", () => {
    const vm = makeVm({
      canEditTask: true,
      locks: { a: hidden.score },
      targets: { _stage_: [{ id: "a", name: "score" }] },
    });

    expect(isHiddenInSensingOf(vm, "score", "_stage_")).toBe(false);
  });

  // quirk: a sprite that does not exist is looked up in every target
  test("checks every target when the picked sprite does not exist", () => {
    const vm = makeVm({
      locks: { a: hidden.score },
      targets: { _stage_: [{ id: "a", name: "score" }] },
    });

    expect(isHiddenInSensingOf(vm, "score", "Ghost")).toBe(true);
  });

  // quirk: by name, so a free variable shares the fate of a hidden one of the same name
  test("hides a name when any target has a hidden variable of that name and no sprite is picked", () => {
    const vm = makeVm({
      locks: { a: VariableLockStates.free, b: hidden.score },
      targets: {
        Sprite1: [{ id: "a", name: "score" }],
        Sprite2: [{ id: "b", name: "score" }],
      },
    });

    expect(isHiddenInSensingOf(vm, "score", undefined)).toBe(true);
  });
});
