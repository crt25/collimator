import { test, expect } from "playwright-test-coverage";
import {
  defineCustomMessageEvent,
  MockMessageEvent,
} from "./mock-message-event";
import { TestTaskPage } from "./page-objects/test-task";
import { ScratchEditorPage } from "./page-objects/scratch-editor";
import { TargetPanePage } from "./page-objects/target-pane";
import type { Page } from "playwright/test";

declare global {
  interface Window {
    // we store posted messages on the window object instead of actually posting so we can assert on them
    postedMessages: { message: unknown; options: unknown }[];
    MockMessageEvent: typeof MockMessageEvent;
  }
}

const open = async (pwPage: Page, url: string): Promise<void> => {
  await defineCustomMessageEvent(pwPage);

  await pwPage.addInitScript(() => {
    window.postedMessages = [];

    // @ts-expect-error - we mock the parent window
    window.parent = {
      postMessage: (message, options) => {
        window.postedMessages.push({ message, options });
      },
    };
  });

  await pwPage.goto(url);
  await pwPage.waitForSelector(ScratchEditorPage.zoomResetButtonSelector);

  // Hide nextjs portal elements that interfere with visual tests that are shown in development mode
  await pwPage.addStyleTag({ content: "nextjs-portal { display: none; }" });
};

// /show with the stage shows the sprite pane as /solve does; /show without it shows the code only.
test.describe("/show target pane", () => {
  test("shows the sprite tiles and the stage tile with the stage", async ({
    page: pwPage,
    baseURL,
  }) => {
    await open(pwPage, `${baseURL!}/show?showStage`);
    await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);

    await expect(pane.spriteTiles).toHaveCount(2);
    await expect(pane.stage).toHaveCount(1);
    await expect(pane.stage).toContainText("Backdrops");
    // no add or delete controls, and a sprite info that cannot be used
    await expect(pane.deleteButtons).toHaveCount(0);
    await expect(pane.addSpriteMainButton).toHaveCount(0);
    await expect(pane.spriteInfoFields.x).toHaveCSS("pointer-events", "none");
  });

  test("shows no sprite tile and no stage tile without the stage", async ({
    page: pwPage,
    baseURL,
  }) => {
    await open(pwPage, `${baseURL!}/show`);
    await TestTaskPage.load(pwPage);
    const pane = TargetPanePage.attach(pwPage);

    await expect(pane.spriteTiles).toHaveCount(0);
    await expect(pane.stage).toHaveCount(0);
  });
});
