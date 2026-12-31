import { test, expect } from "playwright-test-coverage";
import {
  defineCustomMessageEvent,
  MockMessageEvent,
} from "./mock-message-event";
import { EditTaskPage, Extension } from "./page-objects/edit-task";
import { ScratchEditorPage } from "./page-objects/scratch-editor";
import { TargetPanePage } from "./page-objects/target-pane";
import { ToolboxPage } from "./page-objects/toolbox-page";
import { sendRpc, sendTask } from "./rpc-helpers";
import tasks from "./tasks";
import { changedTask } from "./tasks/task-builders";

declare global {
  interface Window {
    // we store posted messages on the window object instead of actually posting so we can assert on them
    postedMessages: { message: unknown; options: unknown }[];
    MockMessageEvent: typeof MockMessageEvent;
  }
}

const englishCategories = [
  "Motion",
  "Looks",
  "Sound",
  "Events",
  "Control",
  "Sensing",
  "Operators",
  "Variables",
  "My Blocks",
  // the editor always has the assertions extension loaded
  "Assertions",
];

const stageLabel = "Stage selected: no motion blocks";

/** The opcodes of the flyout blocks of one category (by the opcode prefix), top to bottom. */
const opcodesOf = async (page: ToolboxPage, prefix: string) =>
  (await page.flyoutOpcodes()).filter((opcode) =>
    opcode.startsWith(`${prefix}_`),
  );

/** Selects the stage and waits until the toolbox has been rebuilt for it (the stage label of the motion category). */
const selectStage = async (page: ToolboxPage) => {
  await page.selectStage();
  await expect(page.flyoutLabels.filter({ hasText: stageLabel })).toHaveCount(
    1,
  );
};

/** Selects a sprite and waits until the toolbox has been rebuilt for it (the motion blocks are back). */
const selectSprite = async (page: ToolboxPage, name: string) => {
  await page.getSpriteSelectorItem(name).click();
  await expect(page.flyoutLabels.filter({ hasText: stageLabel })).toHaveCount(
    0,
  );
  await expect(page.getBlockInToolbox("motion_movesteps")).toHaveCount(1);
};

test.describe("/edit toolbox", () => {
  test.beforeEach(async ({ page, baseURL }) => {
    await defineCustomMessageEvent(page);

    await page.addInitScript(() => {
      window.postedMessages = [];

      // @ts-expect-error - we mock the parent window
      window.parent = {
        postMessage: (message, options) => {
          window.postedMessages.push({ message, options });
        },
      };
    });

    await page.goto(`${baseURL!}/edit`);

    await page.waitForSelector(ScratchEditorPage.zoomResetButtonSelector);

    // Hide nextjs portal elements that interfere with visual tests that are shown in development mode
    await page.addStyleTag({ content: "nextjs-portal { display: none; }" });
  });

  test("shows the editor every block and category whatever the task allows", async ({
    page: pwPage,
  }) => {
    const page = ToolboxPage.attach(pwPage);

    // test-task allows only three motion blocks to students
    await sendTask(pwPage, tasks.testTask.file);

    await expect(page.categories).toHaveText(englishCategories);
    await expect(page.getBlockInToolbox("motion_turnleft")).toHaveCount(1);
    await expect(page.getBlockInToolbox("looks_say")).toHaveCount(1);
    await expect(page.getBlockInToolbox("control_wait")).toHaveCount(1);
  });

  test("shows the editor the variables and my blocks categories even when the task disallows them", async ({
    page: pwPage,
  }) => {
    const page = ToolboxPage.attach(pwPage);

    await sendTask(
      pwPage,
      changedTask(tasks.testTask, {
        crt: (crt) => {
          (crt.allowedBlocks as Record<string, unknown>).variables = false;
          (crt.allowedBlocks as Record<string, unknown>).customBlocks = false;
        },
      }).file,
    );

    await expect(page.getCategory("Variables")).toHaveCount(1);
    await expect(page.getCategory("My Blocks")).toHaveCount(1);
  });

  test("shows a label instead of the motion blocks when the stage is selected", async ({
    page: pwPage,
  }) => {
    const page = ToolboxPage.attach(pwPage);

    await sendTask(pwPage, tasks.testTask.file);
    await expect(page.getBlockInToolbox("motion_movesteps")).toHaveCount(1);
    await expect(page.flyoutLabels.filter({ hasText: stageLabel })).toHaveCount(
      0,
    );

    await page.selectStage();

    await expect(page.flyoutLabels.filter({ hasText: stageLabel })).toHaveCount(
      1,
    );
    await expect(page.getCategory("Motion")).toHaveCount(1);
    await expect(page.getBlockInToolbox("motion_movesteps")).toHaveCount(0);
    await expect(page.getTargetBlockInToolbox("motion_xposition")).toHaveCount(
      0,
    );
  });

  test("shows the eighteen motion blocks for a sprite in palette order", async ({
    page: pwPage,
  }) => {
    const page = ToolboxPage.attach(pwPage);

    await sendTask(pwPage, tasks.testTask.file);

    await expect
      .poll(() => opcodesOf(page, "motion"))
      .toEqual([
        "motion_movesteps",
        "motion_turnright",
        "motion_turnleft",
        "motion_goto",
        "motion_gotoxy",
        "motion_glideto",
        "motion_glidesecstoxy",
        "motion_pointindirection",
        "motion_pointtowards",
        "motion_changexby",
        "motion_setx",
        "motion_changeyby",
        "motion_sety",
        "motion_ifonedgebounce",
        "motion_setrotationstyle",
        "motion_xposition",
        "motion_yposition",
        "motion_direction",
      ]);
  });

  test("shows the looks blocks of a sprite for a sprite and the backdrop blocks for the stage", async ({
    page: pwPage,
  }) => {
    const page = ToolboxPage.attach(pwPage);

    await sendTask(pwPage, tasks.testTask.file);

    await expect
      .poll(() => opcodesOf(page, "looks"))
      .toEqual([
        "looks_sayforsecs",
        "looks_say",
        "looks_thinkforsecs",
        "looks_think",
        "looks_switchbackdropto",
        "looks_nextbackdrop",
        "looks_switchcostumeto",
        "looks_nextcostume",
        "looks_changesizeby",
        "looks_setsizeto",
        "looks_changeeffectby",
        "looks_seteffectto",
        "looks_cleargraphiceffects",
        "looks_show",
        "looks_hide",
        "looks_gotofrontback",
        "looks_goforwardbackwardlayers",
        "looks_backdropnumbername",
        "looks_costumenumbername",
        "looks_size",
      ]);

    await selectStage(page);

    // "switch costume to" is offered for the stage too (stock Scratch shows it only for sprites):
    // quirk Q26, pinned as the app behaves today
    await expect
      .poll(() => opcodesOf(page, "looks"))
      .toEqual([
        "looks_switchbackdropto",
        "looks_switchbackdroptoandwait",
        "looks_nextbackdrop",
        "looks_switchcostumeto",
        "looks_changeeffectby",
        "looks_seteffectto",
        "looks_cleargraphiceffects",
        "looks_backdropnumbername",
      ]);
  });

  test("shows the clicked hat of the selected target in the events", async ({
    page: pwPage,
  }) => {
    const page = ToolboxPage.attach(pwPage);
    const otherEvents = [
      "event_whenflagclicked",
      "event_whenkeypressed",
      "event_whenbackdropswitchesto",
      "event_whengreaterthan",
      "event_whenbroadcastreceived",
      "event_broadcast",
      "event_broadcastandwait",
    ];

    await sendTask(pwPage, tasks.testTask.file);

    await expect
      .poll(() => opcodesOf(page, "event"))
      .toEqual([
        ...otherEvents.slice(0, 2),
        "event_whenthisspriteclicked",
        ...otherEvents.slice(2),
      ]);

    await selectStage(page);

    await expect
      .poll(() => opcodesOf(page, "event"))
      .toEqual([
        ...otherEvents.slice(0, 2),
        "event_whenstageclicked",
        ...otherEvents.slice(2),
      ]);
  });

  test("shows the clone hat and the delete clone block only for a sprite", async ({
    page: pwPage,
  }) => {
    const page = ToolboxPage.attach(pwPage);
    const bothTargets = [
      "control_wait",
      "control_repeat",
      "control_forever",
      "control_if",
      "control_if_else",
      "control_wait_until",
      "control_repeat_until",
      "control_stop",
      "control_create_clone_of",
    ];

    await sendTask(pwPage, tasks.testTask.file);

    await expect
      .poll(() => opcodesOf(page, "control"))
      .toEqual([
        ...bothTargets,
        "control_start_as_clone",
        "control_delete_this_clone",
      ]);

    await selectStage(page);

    await expect.poll(() => opcodesOf(page, "control")).toEqual(bothTargets);
  });

  test("shows the touching, distance and drag mode blocks only for a sprite", async ({
    page: pwPage,
  }) => {
    const page = ToolboxPage.attach(pwPage);
    const afterSpriteOnly = [
      "sensing_askandwait",
      "sensing_answer",
      "sensing_keypressed",
      "sensing_mousedown",
      "sensing_mousex",
      "sensing_mousey",
    ];
    const afterDragMode = [
      "sensing_loudness",
      "sensing_timer",
      "sensing_resettimer",
      "sensing_of",
      "sensing_current",
      "sensing_dayssince2000",
      "sensing_username",
    ];

    await sendTask(pwPage, tasks.testTask.file);

    await expect
      .poll(() => opcodesOf(page, "sensing"))
      .toEqual([
        "sensing_touchingobject",
        "sensing_touchingcolor",
        "sensing_coloristouchingcolor",
        "sensing_distanceto",
        ...afterSpriteOnly,
        "sensing_setdragmode",
        ...afterDragMode,
      ]);

    await selectStage(page);

    await expect
      .poll(() => opcodesOf(page, "sensing"))
      .toEqual([...afterSpriteOnly, ...afterDragMode]);
  });

  test("shows the same sound and operator blocks for a sprite and for the stage", async ({
    page: pwPage,
  }) => {
    const page = ToolboxPage.attach(pwPage);
    const sound = [
      "sound_playuntildone",
      "sound_play",
      "sound_stopallsounds",
      "sound_changeeffectby",
      "sound_seteffectto",
      "sound_cleareffects",
      "sound_changevolumeby",
      "sound_setvolumeto",
      "sound_volume",
    ];
    const operators = [
      "operator_add",
      "operator_subtract",
      "operator_multiply",
      "operator_divide",
      "operator_random",
      "operator_gt",
      "operator_lt",
      "operator_equals",
      "operator_and",
      "operator_or",
      "operator_not",
      "operator_join",
      "operator_letter_of",
      "operator_length",
      "operator_contains",
      "operator_mod",
      "operator_round",
      "operator_mathop",
    ];

    await sendTask(pwPage, tasks.testTask.file);

    await expect.poll(() => opcodesOf(page, "sound")).toEqual(sound);
    await expect.poll(() => opcodesOf(page, "operator")).toEqual(operators);

    await selectStage(page);

    await expect.poll(() => opcodesOf(page, "sound")).toEqual(sound);
    await expect.poll(() => opcodesOf(page, "operator")).toEqual(operators);
  });

  test("rebuilds the toolbox for the sprite that is selected", async ({
    page: pwPage,
  }) => {
    const page = ToolboxPage.attach(pwPage);
    const xPosition = page.getTargetBlockInToolbox("motion_xposition");

    await sendTask(pwPage, tasks.testTask.file);
    await expect(xPosition).toHaveCount(1);
    const idOfSprite1 = await xPosition.getAttribute("data-id");

    await page.getSpriteSelectorItem("Sprite2").click();

    // the reporter blocks carry the id of the selected target
    await expect
      .poll(() => xPosition.getAttribute("data-id"))
      .not.toEqual(idOfSprite1);
    const idOfSprite2 = await xPosition.getAttribute("data-id");
    expect(idOfSprite2).toMatch(/__motion_xposition$/);

    await selectStage(page);
    await expect(xPosition).toHaveCount(0);

    await selectSprite(page, "Sprite2");
    await expect(xPosition).toHaveAttribute("data-id", idOfSprite2!);
  });

  test("offers the last costume of the sprite and the last backdrop in the dropdown blocks", async ({
    page: pwPage,
  }) => {
    const page = ToolboxPage.attach(pwPage);
    const switchCostume = page.getTargetBlockInToolbox("looks_switchcostumeto");

    // Sprite1 has costume1 and costume2, Sprite2 only costume1, the stage only backdrop1
    await sendTask(pwPage, tasks.testTask.file);

    await expect
      .poll(() => page.fieldTexts(switchCostume))
      .toEqual(["costume2", "switch costume to"]);
    await expect
      .poll(() =>
        page.fieldTexts(page.getBlockInToolbox("looks_switchbackdropto")),
      )
      .toEqual(["backdrop1", "switch backdrop to"]);

    await selectSprite(page, "Sprite2");

    await expect
      .poll(() => page.fieldTexts(switchCostume))
      .toEqual(["costume1", "switch costume to"]);
  });

  test("keeps a text typed into the toolbox when another sprite is selected", async ({
    page: pwPage,
  }) => {
    const page = ToolboxPage.attach(pwPage);
    const say = page.getBlockInToolbox("looks_say");
    const switchCostume = page.getTargetBlockInToolbox("looks_switchcostumeto");

    await sendTask(pwPage, tasks.testTask.file);
    await expect
      .poll(() => page.fieldTexts(switchCostume))
      .toEqual(["costume2", "switch costume to"]);

    await page.getCategory("Looks").click();
    await say.locator("g.blocklyEditableText").click();
    await pwPage.locator("input.blocklyHtmlInput").fill("typed");
    await pwPage.keyboard.press("Enter");
    await expect.poll(() => page.fieldTexts(say)).toEqual(["typed", "say"]);

    await selectSprite(page, "Sprite2");
    // the toolbox has been drawn for the other sprite
    await expect
      .poll(() => page.fieldTexts(switchCostume))
      .toEqual(["costume1", "switch costume to"]);

    await expect.poll(() => page.fieldTexts(say)).toEqual(["typed", "say"]);
  });

  test("offers the last sound of the sprite in the sound blocks", async ({
    page: pwPage,
  }) => {
    const page = ToolboxPage.attach(pwPage);

    await sendTask(pwPage, withTwoSoundsOnSprite1().file);

    await expect
      .poll(() => page.fieldTexts(page.getTargetBlockInToolbox("sound_play")))
      .toEqual(["last sound", "start sound"]);
    await expect
      .poll(() =>
        page.fieldTexts(page.getTargetBlockInToolbox("sound_playuntildone")),
      )
      .toEqual(["last sound", "play sound", "until done"]);
  });

  test("shows the sound blocks with an empty dropdown for a sprite without sounds", async ({
    page: pwPage,
  }) => {
    const page = ToolboxPage.attach(pwPage);

    // no target of test-task has a sound
    await sendTask(pwPage, tasks.testTask.file);

    await expect(page.getCategory("Sound")).toHaveCount(1);
    await expect(page.getTargetBlockInToolbox("sound_play")).toHaveCount(1);
    await expect(page.getBlockInToolbox("sound_stopallsounds")).toHaveCount(1);
    await expect
      .poll(async () =>
        (await page.fieldTexts(page.getTargetBlockInToolbox("sound_play"))).map(
          (text) => text.trim(),
        ),
      )
      .toEqual(["", "start sound"]);
  });

  test("shows costume and backdrop names with xml special characters as they are", async ({
    page: pwPage,
  }) => {
    const page = ToolboxPage.attach(pwPage);
    const costumeName = `a<b>&"c'd`;
    const backdropName = `x<y>&"z'w`;

    await sendTask(
      pwPage,
      changedTask(tasks.testTask, {
        project: (project) => {
          // the costumes of project.json have names, the type of the builder does not list them
          (project.targets[0].costumes[0] as { name?: string }).name =
            backdropName;
          (project.targets[1].costumes[1] as { name?: string }).name =
            costumeName;
        },
      }).file,
    );

    await expect(page.getBlockInToolbox("motion_movesteps")).toHaveCount(1);
    await expect
      .poll(() =>
        page.fieldTexts(page.getTargetBlockInToolbox("looks_switchcostumeto")),
      )
      .toEqual([costumeName, "switch costume to"]);
    await expect
      .poll(() =>
        page.fieldTexts(page.getBlockInToolbox("looks_switchbackdropto")),
      )
      .toEqual([backdropName, "switch backdrop to"]);
  });

  test("fills the inputs of the blocks with their default values", async ({
    page: pwPage,
  }) => {
    const page = ToolboxPage.attach(pwPage);
    const expectedTexts: Record<string, string[]> = {
      motion_movesteps: ["10", "move", "steps"],
      motion_turnright: ["15", "turn", "degrees"],
      motion_gotoxy: ["0", "0", "go to x:", "y:"],
      motion_pointindirection: ["90", "point in direction"],
      looks_sayforsecs: ["Hello!", "2", "say", "for", "seconds"],
      looks_thinkforsecs: ["Hmm...", "2", "think", "for", "seconds"],
      looks_setsizeto: ["100", "set size to", "%"],
      looks_changeeffectby: ["25", "change", "color", "effect by"],
      sound_changevolumeby: ["-10", "change volume by"],
      sound_setvolumeto: ["100", "set volume to", "%"],
      event_whengreaterthan: ["10", "when", "loudness", ">"],
      control_wait: ["1", "wait", "seconds"],
      control_repeat: ["10", "repeat"],
      sensing_askandwait: ["What's your name?", "ask", "and wait"],
      operator_random: ["1", "10", "pick random", "to"],
      operator_gt: [" ", "50", ">"],
      operator_join: ["apple ", "banana", "join"],
      operator_letter_of: ["1", "apple", "letter", "of"],
      operator_length: ["apple", "length of"],
      operator_contains: ["apple", "a", "contains", "?"],
    };

    await sendTask(pwPage, tasks.testTask.file);
    await expect(page.getBlockInToolbox("motion_movesteps")).toHaveCount(1);

    for (const [opcode, texts] of Object.entries(expectedTexts)) {
      await expect
        .poll(() => page.fieldTexts(page.getBlockInToolbox(opcode)), {
          message: opcode,
        })
        .toEqual(texts);
    }
  });

  test("adds a loaded extension once, as the last category after my blocks", async ({
    page: pwPage,
  }) => {
    const editPage = await EditTaskPage.load(pwPage);
    const page = ToolboxPage.attach(pwPage);

    await editPage.addExtensionButton.click();
    await editPage.loadExtension(Extension.Assertions);

    await expect(
      page.getBlockInToolbox("assertions_event_whenTaskFinishedRunning"),
    ).toHaveCount(1);
    await expect(page.getBlockInToolbox("assertions_noop_assert")).toHaveCount(
      1,
    );
    await expect(page.categories).toHaveText(englishCategories);
  });

  test("colours the categories with the colours of the theme", async ({
    page: pwPage,
  }) => {
    const page = ToolboxPage.attach(pwPage);
    const motionBubble = page
      .getCategory("Motion")
      .locator(".scratchCategoryItemBubble");

    await expect(motionBubble).toHaveCSS(
      "background-color",
      "rgb(76, 151, 255)",
    );

    // the high contrast theme is chosen from the system setting when the page loads
    await pwPage.emulateMedia({ contrast: "more" });
    await pwPage.reload();
    await pwPage.waitForSelector(
      '[*|href="/scratch/static/blocks-media/high-contrast/zoom-reset.svg"]',
    );

    await expect(motionBubble).toHaveCSS(
      "background-color",
      "rgb(128, 181, 255)",
    );
    await expect(page.categories).toHaveText(englishCategories);
  });

  test("translates the category names and the stage label", async ({
    page: pwPage,
  }) => {
    const page = ToolboxPage.attach(pwPage);

    await sendTask(pwPage, tasks.testTask.file, {
      params: { language: "fr" },
    });

    await expect(page.categories).toHaveText([
      "Mouvement",
      "Apparence",
      "Son",
      "Événements",
      "Contrôle",
      "Capteurs",
      "Opérateurs",
      "Variables",
      "Mes Blocs",
      "Affirmations",
    ]);

    await page.selectStage();

    await expect(
      page.flyoutLabels.filter({
        hasText: "Scène sélectionnée: pas de blocs de mouvement",
      }),
    ).toHaveCount(1);
    await expect(page.flyoutLabels.filter({ hasText: stageLabel })).toHaveCount(
      0,
    );
  });

  test("translates the default letter of the contains block", async ({
    page: pwPage,
  }) => {
    const page = ToolboxPage.attach(pwPage);

    await sendTask(pwPage, tasks.testTask.file, {
      params: { language: "fr" },
    });

    await expect
      .poll(() => page.fieldTexts(page.getBlockInToolbox("operator_contains")))
      .toEqual(["pomme", "p", "contient", "?"]);
  });

  test("translates the default texts of the say, think, ask and join blocks", async ({
    page: pwPage,
  }) => {
    const page = ToolboxPage.attach(pwPage);

    await sendTask(pwPage, tasks.testTask.file, {
      params: { language: "fr" },
    });
    await expect(page.getCategory("Mouvement")).toHaveCount(1);

    await expect
      .poll(() => page.fieldTexts(page.getBlockInToolbox("looks_say")))
      .toEqual(["Bonjour !", "dire"]);
    await expect
      .poll(() => page.fieldTexts(page.getBlockInToolbox("sensing_askandwait")))
      .toEqual(["Quel est ton nom ?", "demander", "et attendre"]);
    await expect
      .poll(() => page.fieldTexts(page.getBlockInToolbox("operator_join")))
      .toEqual(["pomme ", "banane", "regrouper", "et"]);
  });

  test("shows the example texts of the current language after changes made with the costumes open", async ({
    page: pwPage,
  }) => {
    const page = ToolboxPage.attach(pwPage);
    const pane = TargetPanePage.attach(pwPage);
    const say = page.getBlockInToolbox("looks_say");

    await sendTask(pwPage, tasks.testTask.file);
    await expect.poll(() => page.fieldTexts(say)).toEqual(["Hello!", "say"]);

    await pane.tab("Costumes").click();
    await sendRpc(pwPage, { id: 50, method: "setLocale", params: "fr" });
    await expect(page.stage).toContainText("Scène");

    // Sprite1 has two costumes, Sprite2 one
    await page.getSpriteSelectorItem("Sprite2").click();
    await expect(pane.assetItems).toHaveCount(1);

    await sendRpc(pwPage, { id: 51, method: "setLocale", params: "en" });
    await expect(page.stage).toContainText("Stage");
    await pane.tab("Code").click();

    await expect.poll(() => page.fieldTexts(say)).toEqual(["Hello!", "say"]);
  });
});

/**
 * A wav file of 80 silent samples. Every byte is below 128, so the file survives being written as
 * text by `changedTask` (`rawFiles`).
 */
const silentWav = (): string => {
  const samples = 80;
  const bytes = [
    ..."RIFF",
    36 + samples,
    0,
    0,
    0,
    ..."WAVEfmt ",
    16,
    0,
    0,
    0,
    1, // PCM
    0,
    1, // mono
    0,
    0x40, // 8000 Hz
    0x1f,
    0,
    0,
    0x40, // 8000 bytes per second
    0x1f,
    0,
    0,
    1, // block align
    0,
    8, // bits per sample
    0,
    ..."data",
    samples,
    0,
    0,
    0,
    ...Array<number>(samples).fill(0x7f),
  ];

  return bytes
    .map((byte) =>
      typeof byte === "string" ? byte : String.fromCharCode(byte),
    )
    .join("");
};

/** test-task with two sounds on Sprite1, "first sound" and then "last sound" (one silent wav file). */
const withTwoSoundsOnSprite1 = () => {
  const assetId = "0123456789abcdef0123456789abcdef";
  const sound = (name: string) => ({
    assetId,
    name,
    dataFormat: "wav",
    format: "",
    rate: 8000,
    sampleCount: 80,
    md5ext: `${assetId}.wav`,
  });

  return changedTask(tasks.testTask, {
    project: (project) => {
      project.targets[1].sounds = [sound("first sound"), sound("last sound")];
    },
    rawFiles: { [`${assetId}.wav`]: silentWav() },
  });
};
