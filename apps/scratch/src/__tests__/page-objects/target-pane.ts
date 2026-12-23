/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { Buffer } from "buffer";
import JSZip from "jszip";
import { expect, Locator, Page } from "playwright/test";
import { exportedZip, postedBlobBytes } from "../rpc-helpers";
import { requestSubmissionMessage } from "../submission-helpers";
import { ScratchEditorPage } from "./scratch-editor";

export type TargetJson = {
  name: string;
  isStage: boolean;
  x?: number;
  y?: number;
  size?: number;
  direction?: number;
  visible?: boolean;
  rotationStyle?: string;
  currentCostume: number;
  costumes: { name: string }[];
  sounds: { name: string }[];
  blocks: Record<
    string,
    {
      opcode: string;
      topLevel?: boolean;
      shadow?: boolean;
      x?: number;
      y?: number;
    }
  >;
};

/** A wav file of 800 silent samples (8 bit, 8 kHz, mono). */
export const tinyWav = (): Buffer => {
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + 800, 4);
  header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(8000, 24);
  header.writeUInt32LE(8000, 28);
  header.writeUInt16LE(1, 32);
  header.writeUInt16LE(8, 34);
  header.write("data", 36);
  header.writeUInt32LE(800, 40);

  return Buffer.concat([header, Buffer.alloc(800, 128)]);
};

/** The css-module classes of the states of a tile. The hash after the name is generated at build time. */
export const tileStates = {
  selected: /sprite-selector-item_is-selected/,
  raised: /sprite-selector_raised/,
  receivedBlocks: /sprite-selector_receivedBlocks/,
  placeholder: /sprite-selector_placeholder/,
  stageSelected: /stage-selector_is-selected/,
  stageRaised: /stage-selector_raised/,
  stageReceivedBlocks: /stage-selector_receivedBlocks/,
};

/**
 * The target pane below the stage (sprite tiles, stage tile, sprite info, add-sprite menu) and what a
 * test can read about the targets from the app (the submission in solve, the export in edit).
 * For tests that load their task themselves, in any mode.
 */
export class TargetPanePage extends ScratchEditorPage {
  private nextRequestId = 700;

  private constructor(page: Page) {
    super(page);
  }

  static attach(pwPage: Page) {
    return new TargetPanePage(pwPage);
  }

  // --- tiles ---

  get spriteTiles() {
    return this.page.locator(
      '[class*="sprite-selector_items-wrapper"] [class*="sprite-selector-item_sprite-selector-item"]',
    );
  }

  get spriteNameElements() {
    // scoped to the sprite list: the costume and sound lists use the same tile component
    return this.page.locator(
      '[class*="sprite-selector_items-wrapper"] [class*="sprite-selector-item_sprite-name"]',
    );
  }

  /** The names of the tiles, in list order. */
  spriteNames() {
    return this.spriteNameElements.allTextContents();
  }

  /** The stage tile itself: the child of the `stage-selector` wrapper. */
  get stageTile() {
    return this.stage.locator('[class*="stage-selector_stage-selector"]');
  }

  /** A part of the full stage tile that a click selects the stage with, away from its add button. */
  get stageTileHeader() {
    return this.stageTile.locator('[class*="stage-selector_header_"]');
  }

  get stageBackdropCount() {
    return this.stageTile.locator('[class*="stage-selector_count"]');
  }

  get deleteButtons() {
    return this.page.locator('[class*="delete-button_"][role="button"]');
  }

  /** The highlight box over the stage that a click on a sprite tile starts. */
  get stageHighlight() {
    return this.page.locator('[class*="stage_frame-wrapper"] > div');
  }

  get zoomInButton() {
    return this.page.locator(
      '[*|href="/scratch/static/blocks-media/default/zoom-in.svg"]',
    );
  }

  // --- sprite info ---

  get spriteInfoFields() {
    // name, x, y, size, direction, in this order (the show and hide buttons are not inputs)
    const fields = this.page.locator('[class*="sprite-info"] input');

    return {
      name: fields.nth(0),
      x: fields.nth(1),
      y: fields.nth(2),
      size: fields.nth(3),
      direction: fields.nth(4),
    };
  }

  get showSpriteButton() {
    return this.page.getByTitle("Show sprite");
  }

  get hideSpriteButton() {
    return this.page.getByTitle("Hide sprite");
  }

  /** The rotation style button of the direction popover. */
  rotationStyleButton(title: "All Around" | "Left/Right" | "Do not rotate") {
    return this.page.getByTitle(title);
  }

  // --- add menu, context menu ---

  get addSpriteMainButton() {
    return this.page.locator(
      '[class*="sprite-selector_add-button"] [class*="action-menu_main-button"]',
    );
  }

  /** The upload input of the add-sprite menu. */
  get spriteFileInput() {
    return this.page.locator(
      '[class*="sprite-selector_add-button"] input[type="file"]',
    );
  }

  async addMenuItem(
    title: "Upload Sprite" | "Surprise" | "Paint" | "Choose a Sprite",
  ) {
    await this.addSpriteMainButton.hover();

    return this.page
      .locator('[class*="sprite-selector_add-button"]')
      .getByRole("button", { name: title })
      .last();
  }

  async openContextMenu(spriteName: string) {
    await this.getSpriteSelectorItem(spriteName).click({ button: "right" });
  }

  contextMenuItem(text: "duplicate" | "export" | "delete") {
    return this.page.getByRole("menuitem", { name: text, exact: true });
  }

  /** The upload input of the sounds tab. */
  get soundFileInput() {
    return this.page.locator('input[type="file"][accept=".wav, .mp3"]');
  }

  /** The alerts shown over the editor (importing, errors). */
  get alerts() {
    return this.page.locator('[class*="alerts_alerts-inner-container"] > *');
  }

  /** The anchor elements that were added to the body of the page. */
  get bodyAnchors() {
    return this.page.locator("body > a");
  }

  /** The modal of the sprite library. */
  get spriteLibrary() {
    return this.page.locator(".ReactModalPortal");
  }

  /** The selected tab of the editor: Code, Costumes (Backdrops for the stage) or Sounds. */
  get selectedTab() {
    return this.page.getByRole("tab", { selected: true });
  }

  /** The items of the list of the open asset tab (costumes or sounds), in list order. */
  get assetItems() {
    return this.page.locator(
      '[class*="selector_list-area"] [class*="selector_list-item"]',
    );
  }

  tab(name: "Code" | "Costumes" | "Backdrops" | "Sounds") {
    return this.page.getByRole("tab", { name });
  }

  /**
   * Answers the requests for the assets of the sprite library with small files, so a test neither needs
   * a network nor depends on it. The thumbnails come from the CDN host, the costumes and sounds of a
   * sprite that is added from the host without "cdn.".
   */
  async serveLibraryAssets() {
    const png = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
      "base64",
    );
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 20 20"><rect width="20" height="20" fill="#f90"/></svg>';

    await this.page.route(
      /^https:\/\/(cdn\.)?assets\.scratch\.mit\.edu\//,
      (route) => {
        const url = route.request().url();

        if (/\.svg\//.test(url)) {
          return route.fulfill({ body: svg, contentType: "image/svg+xml" });
        }

        if (/\.png\//.test(url)) {
          return route.fulfill({ body: png, contentType: "image/png" });
        }

        return route.fulfill({ body: tinyWav(), contentType: "audio/wav" });
      },
    );
  }

  // --- drags ---

  /** The point on the top block of a stack where the pointer takes it: left part of its own shape. */
  private async grabPoint(block: Locator) {
    const box = (await block.locator(".blocklyPath").first().boundingBox())!;

    return {
      x: box.x + Math.min(12, box.width / 2),
      y: box.y + box.height / 2,
    };
  }

  /**
   * Takes the block (the whole stack when it is the top block) and moves it in steps over the target
   * without the mouse up: a single jump does not register as a drag. Use `dropBlock` to let go.
   */
  async startBlockDragOver(
    block: Locator,
    target: Locator,
    /** the state class that the target shows once the editor has seen the block over the pane */
    until?: RegExp,
  ) {
    await this.scrollBlockIntoView(block);

    const grab = await this.grabPoint(block);

    await this.page.mouse.move(grab.x, grab.y);
    await this.page.mouse.down();
    await this.page.mouse.move(grab.x + 100, grab.y + 100, { steps: 5 });
    await target.hover({ force: true });
    // rest on the target with a few small moves: the editor decides at the end of the drag from the
    // last move event whether the block is over the pane
    const rest = await this.centerOf(target);
    await this.page.mouse.move(rest.x + 2, rest.y + 2, { steps: 4 });

    if (until) {
      await expect(target).toHaveClass(until);
    }
  }

  async dropBlock() {
    await this.page.mouse.up();
  }

  /** Drags a block onto a locator of the pane and lets go. */
  async dragBlockOnto(block: Locator, target: Locator, until?: RegExp) {
    await this.startBlockDragOver(block, target, until);
    await this.dropBlock();
  }

  /** The center of a locator in page coordinates. */
  private async centerOf(locator: Locator) {
    const box = (await locator.boundingBox())!;

    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  }

  /** Presses on `from` and moves in steps over `to`, without the mouse up: a single jump is no drag. */
  async startDrag(from: Locator, to: Locator) {
    const start = await this.centerOf(from);
    const end = await this.centerOf(to);

    await this.page.mouse.move(start.x, start.y);
    await this.page.mouse.down();
    await this.page.mouse.move(start.x + 10, start.y + 10, { steps: 3 });
    await this.page.mouse.move(end.x, end.y, { steps: 12 });
    // rest on the target: a small move inside it, so that the pane has seen the pointer over it
    await this.page.mouse.move(end.x + 2, end.y + 2, { steps: 2 });
  }

  /** A complete drag of a tile or an asset item onto another locator. */
  async drag(from: Locator, to: Locator) {
    await this.startDrag(from, to);
    await this.page.mouse.up();
  }

  // --- state the app gives when asked ---

  private requestId() {
    this.nextRequestId += 1;

    return this.nextRequestId;
  }

  private parseProject(json: string): TargetJson[] {
    const project = JSON.parse(json) as {
      targets: (Omit<TargetJson, "isStage"> & { isStage: boolean })[];
    };

    return project.targets;
  }

  /** The targets of the project as the student's submission has them (solve). */
  async submittedTargets(): Promise<TargetJson[]> {
    const id = this.requestId();
    const message = await requestSubmissionMessage(this.page, id);

    expect(message.error).toBeUndefined();

    return this.parseProject(
      (await postedBlobBytes(this.page, id, "getSubmission")).toString("utf-8"),
    );
  }

  /** The targets of the project of the exported task (edit). */
  async exportedTargets(): Promise<TargetJson[]> {
    const zip: JSZip = await exportedZip(this.page, this.requestId());

    return this.parseProject(await zip.file("project.json")!.async("string"));
  }

  /** The top blocks and their positions of a target of a project, shadows left out. */
  static blocksOf(target: TargetJson) {
    return Object.values(target.blocks).filter((block) => !block.shadow);
  }
}
