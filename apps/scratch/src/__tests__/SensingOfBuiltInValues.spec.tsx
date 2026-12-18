import * as fs from "fs";
import * as path from "path";
import { test, expect } from "playwright-test-coverage";
import { builtInSensingOfValues } from "../utils/sensing-of-built-in-values";

/*
 * Canary for the list of built-in options of the "(property) of (sprite)" block, which the variable
 * overrides keep when they hide task variables. Scratch does not export the list, so it is read from
 * the two places it comes from, in the node process of the test runner. When a Scratch upgrade adds,
 * renames or removes an option, this fails instead of an option silently disappearing for students
 * whenever a teacher variable has the same name.
 */

const MENU_FILE = path.resolve(
  __dirname,
  "..",
  "scratch-editor",
  "packages",
  "scratch-gui",
  "src",
  "lib",
  "blocks.js",
);
const VM_FILE = path.resolve(
  __dirname,
  "..",
  "..",
  "node_modules",
  "@scratch",
  "scratch-vm",
  "src",
  "blocks",
  "scratch3_sensing.js",
);

/** The part of the menu file that builds the menu of the block. */
const sensingOfMenuSource = (): string => {
  const source = fs.readFileSync(MENU_FILE, "utf8");
  const start = source.indexOf("const stageOptions = [");
  const end = source.indexOf("const stageVariableOptions");

  expect(start, "stageOptions is in the menu file").toBeGreaterThan(-1);
  expect(end, "the variables are added after the options").toBeGreaterThan(
    start,
  );

  return source.slice(start, end);
};

/** The values of the options in the menu: the second item of every [message, value] pair. */
const valuesInMenu = (): string[] =>
  [
    ...sensingOfMenuSource().matchAll(/ScratchBlocks\.Msg\.\w+,\s*'([^']+)'/g),
  ].map((match) => match[1]);

test.describe("built-in values of the 'of' block", () => {
  test("are exactly the options of the menu", () => {
    expect([...new Set(valuesInMenu())].sort()).toEqual(
      [...builtInSensingOfValues].sort(),
    );
  });

  test("can all be read by the VM", () => {
    const source = fs.readFileSync(VM_FILE, "utf8");

    for (const value of builtInSensingOfValues) {
      expect(source, `getAttributeOf reads '${value}'`).toContain(
        `case '${value}'`,
      );
    }
  });
});
