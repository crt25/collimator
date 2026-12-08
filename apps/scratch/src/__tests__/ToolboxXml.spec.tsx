import { test, expect } from "playwright-test-coverage";
import type makeToolboxXMLType from "../blocks/make-toolbox-xml";

/*
 * makeToolboxXML called directly, in the node process of the test runner. Two of its inputs cannot
 * be reached from the app: the app always passes isInitialSetup = false, and the VM never hands
 * over a core category. The module imports scratch-blocks, which needs a DOM, so a jsdom window is
 * installed on the global object while the module is loaded and used.
 */

type MakeToolboxXML = typeof makeToolboxXMLType;

const globalsFromJsdom = [
  "window",
  "document",
  "navigator",
  "DOMParser",
  "XMLSerializer",
  "Element",
  "Node",
  "HTMLElement",
  "SVGElement",
  "getComputedStyle",
];

const installedGlobals: string[] = [];
let makeToolboxXML: MakeToolboxXML;

/** Every category gets the same colours: the tests do not look at them. */
const colors = new Proxy(
  {},
  {
    get: () => ({
      primary: "#111111",
      secondary: "#222222",
      tertiary: "#333333",
    }),
  },
) as Parameters<MakeToolboxXML>[3];

test.describe("makeToolboxXML", () => {
  test.beforeAll(async () => {
    const { JSDOM } = await import("jsdom");
    const dom = new JSDOM("<!doctype html><html><body></body></html>", {
      pretendToBeVisual: true,
      url: "http://localhost/",
    });
    const globals = globalThis as Record<string, unknown>;

    for (const name of globalsFromJsdom) {
      if (globals[name] === undefined) {
        globals[name] =
          name === "window"
            ? dom.window
            : (dom.window as unknown as Record<string, unknown>)[name];
        installedGlobals.push(name);
      }
    }

    const toolboxModule = await import("../blocks/make-toolbox-xml");
    // the module is loaded as commonjs, so its default export can be nested once more
    makeToolboxXML = (
      typeof toolboxModule.default === "function"
        ? toolboxModule.default
        : (toolboxModule.default as unknown as { default: MakeToolboxXML })
            .default
    ) as MakeToolboxXML;
  });

  test.afterAll(() => {
    for (const name of installedGlobals) {
      delete (globalThis as Record<string, unknown>)[name];
    }
  });

  test("builds the stage toolbox without the blocks with localized defaults for the initial setup", () => {
    const build = (isInitialSetup: boolean) =>
      makeToolboxXML(
        isInitialSetup,
        false,
        "target",
        colors,
        [],
        "costume",
        "backdrop",
        "sound",
        null,
      );
    const localizedDefaults = [
      "sensing_askandwait",
      "operator_join",
      "operator_letter_of",
      "operator_length",
      "operator_contains",
    ];

    // the control: a sprite outside the initial setup has the blocks and no stage label
    const sprite = build(false);
    for (const opcode of localizedDefaults) {
      expect(sprite).toContain(`type="${opcode}"`);
    }
    expect(sprite).toContain('type="motion_movesteps"');
    expect(sprite).not.toContain("Stage selected: no motion blocks");

    // the initial setup is built for the stage although isStage is false
    const initialSetup = build(true);
    for (const opcode of localizedDefaults) {
      expect(initialSetup).not.toContain(`type="${opcode}"`);
    }
    expect(initialSetup).toContain(
      '<label text="Stage selected: no motion blocks"></label>',
    );
    expect(initialSetup).not.toContain('type="motion_movesteps"');
    expect(initialSetup).not.toContain('type="looks_say"');
    expect(initialSetup).toContain('type="looks_switchbackdroptoandwait"');
  });

  test("puts a core category given by the caller in place of the built one, once", () => {
    const motion = '<category id="x"><block type="a"></block></category>';
    const categories = [{ id: "motion", xml: motion }];

    const xml = makeToolboxXML(
      false,
      false,
      "target",
      colors,
      categories,
      "costume",
      "backdrop",
      "sound",
      null,
    );

    // in the motion position: before the looks category, and only once
    expect(xml.split(motion)).toHaveLength(2);
    expect(xml.indexOf(motion)).toBeLessThan(xml.indexOf('id="looks"'));
    expect(xml.indexOf(motion)).toBeGreaterThan(-1);
    // the built motion category is left out
    expect(xml).not.toContain('id="motion"');
    expect(xml).not.toContain('type="motion_movesteps"');
    // the array of the caller is not shortened
    expect(categories).toEqual([{ id: "motion", xml: motion }]);
  });
});
