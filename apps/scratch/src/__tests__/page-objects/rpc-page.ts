/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { Page } from "playwright/test";
import { ScratchEditorPage } from "./scratch-editor";

/**
 * The editor page of any mode, for tests that load their task themselves with `sendTask`
 * (see rpc-helpers.ts) and only look at the result.
 */
export class RpcPage extends ScratchEditorPage {
  private constructor(page: Page) {
    super(page);
  }

  static attach(pwPage: Page) {
    return new RpcPage(pwPage);
  }
}
