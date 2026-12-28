import { JupyterFrontEnd } from "@jupyterlab/application";
import { Spinner } from "@jupyterlab/apputils";
import { setIntlLocale } from "../i18n/intl";
import { Language } from "../iframe-rpc/src";
import { blockUserInterface } from "../ui-blocker";

jest.mock("../iframe-rpc/src", () => ({
  Language: { en: "en", fr: "fr" },
}));

jest.mock("@jupyterlab/apputils", () => ({
  Spinner: jest.fn().mockImplementation(() => ({
    node: document.createElement("div"),
    dispose: jest.fn(),
  })),
}));

const OVERLAY_ID = "notebook-runner-ui-blocker";

const overlays = (): HTMLElement[] =>
  Array.from(document.querySelectorAll<HTMLElement>(`[id="${OVERLAY_ID}"]`));

const getOverlay = (): HTMLElement => {
  const overlay = document.getElementById(OVERLAY_ID);
  if (!overlay) {
    throw new Error("no overlay on the page");
  }
  return overlay;
};

const getLabel = (): HTMLElement => getOverlay().children[1] as HTMLElement;

const getSpinners = (): { node: HTMLElement; dispose: jest.Mock }[] =>
  jest.mocked(Spinner).mock.results.map((result) => result.value);

describe("blockUserInterface", () => {
  let node: HTMLElement;
  let app: JupyterFrontEnd;

  beforeEach(() => {
    jest.clearAllMocks();
    node = document.createElement("div");
    node.inert = false;
    document.body.appendChild(node);
    app = { shell: { node } } as unknown as JupyterFrontEnd;
  });

  afterEach(() => {
    document.body.replaceChildren();
    setIntlLocale(Language.en);
  });

  describe("while blocking", () => {
    it("should make the shell inert", () => {
      blockUserInterface(app);

      expect(node.inert).toBe(true);
    });

    it("should put one overlay directly into the document body", () => {
      blockUserInterface(app);

      expect(overlays()).toHaveLength(1);
      expect(overlays()[0].parentElement).toBe(document.body);
    });

    it("should cover the whole viewport on top of the page", () => {
      blockUserInterface(app);

      const { style } = getOverlay();
      expect(style.position).toBe("fixed");
      expect(style.getPropertyValue("inset")).toMatch(/^0(px)?$/);
      expect(style.zIndex).toBe("10000");
    });

    it("should show a spinner in the overlay", () => {
      blockUserInterface(app);

      expect(getSpinners()).toHaveLength(1);
      expect(getOverlay().firstElementChild).toBe(getSpinners()[0].node);
    });

    it("should show the saving message in English by default", () => {
      blockUserInterface(app);

      expect(getLabel().textContent).toBe(
        "Saving the task and generating the student version...",
      );
    });

    it("should show the saving message in the locale set before blocking", () => {
      setIntlLocale(Language.fr);

      blockUserInterface(app);

      expect(getLabel().textContent).toBe(
        "Enregistrement de l'activité et génération de la version pour les élèves...",
      );
    });

    it("should layer the message above the spinner, centred below the middle", () => {
      blockUserInterface(app);

      const { style } = getLabel();
      expect(style.position).toBe("absolute");
      expect(style.top).toBe("calc(50% + 3.5rem)");
      expect(style.left).toBe("50%");
      expect(style.transform).toBe("translateX(-50%)");
      expect(style.zIndex).toBe("11");
      expect(style.textAlign).toBe("center");
    });

    it("should make only the shell inert so a later dialog stays usable", () => {
      const sibling = document.createElement("div");
      document.body.appendChild(sibling);

      blockUserInterface(app);

      // Dialogs attach to the body, so neither it nor its other children may be
      // inert.
      expect(node.inert).toBe(true);
      expect(document.body.inert).not.toBe(true);
      expect(getOverlay().inert).not.toBe(true);
      expect(sibling.inert).not.toBe(true);
    });

    it("should place the overlay after a dialog that is already open", () => {
      const dialog = document.createElement("div");
      dialog.className = "jp-Dialog";
      document.body.appendChild(dialog);

      blockUserInterface(app);

      const children = Array.from(document.body.children);
      expect(children.indexOf(getOverlay())).toBeGreaterThan(
        children.indexOf(dialog),
      );
    });
  });

  describe("cleanup", () => {
    it("should remove the overlay and leave the rest of the page", () => {
      const sibling = document.createElement("div");
      document.body.appendChild(sibling);
      const cleanup = blockUserInterface(app);

      cleanup();

      expect(overlays()).toHaveLength(0);
      expect(Array.from(document.body.children)).toEqual([node, sibling]);
    });

    it("should make the shell interactive again", () => {
      const cleanup = blockUserInterface(app);

      cleanup();

      expect(node.inert).toBe(false);
    });

    it("should keep a shell inert that was inert before blocking", () => {
      node.inert = true;
      const cleanup = blockUserInterface(app);

      cleanup();

      expect(node.inert).toBe(true);
    });

    it("should dispose the spinner", () => {
      const cleanup = blockUserInterface(app);
      expect(getSpinners()[0].dispose).not.toHaveBeenCalled();

      cleanup();

      expect(getSpinners()[0].dispose).toHaveBeenCalledTimes(1);
    });

    it("should do nothing on a second call", () => {
      const cleanup = blockUserInterface(app);
      cleanup();
      node.inert = true;

      cleanup();

      expect(node.inert).toBe(true);
      expect(getSpinners()[0].dispose).toHaveBeenCalledTimes(1);
    });

    it("should not undo a later block when an old cleanup is called again", () => {
      const first = blockUserInterface(app);
      first();
      blockUserInterface(app);
      const secondOverlay = getOverlay();

      first();

      expect(overlays()).toEqual([secondOverlay]);
      expect(node.inert).toBe(true);
    });

    it("should allow blocking again after a full block and cleanup", () => {
      blockUserInterface(app)();

      const cleanup = blockUserInterface(app);
      expect(overlays()).toHaveLength(1);
      expect(node.inert).toBe(true);

      cleanup();
      expect(overlays()).toHaveLength(0);
      expect(node.inert).toBe(false);
    });
  });

  describe("overlapping blocks", () => {
    it("should restore the shell when released in reverse order", () => {
      const first = blockUserInterface(app);
      const firstOverlay = getOverlay();
      const second = blockUserInterface(app);
      expect(overlays()).toHaveLength(2);

      second();
      expect(overlays()).toEqual([firstOverlay]);
      expect(node.inert).toBe(true);

      first();
      expect(overlays()).toHaveLength(0);
      expect(node.inert).toBe(false);
    });

    it("should leave the shell inert when released in starting order", () => {
      const first = blockUserInterface(app);
      const second = blockUserInterface(app);
      const secondOverlay = overlays()[1];

      // Each cleanup restores the value seen by its own block.
      first();
      expect(overlays()).toEqual([secondOverlay]);
      expect(node.inert).toBe(false);

      second();
      expect(overlays()).toHaveLength(0);
      expect(node.inert).toBe(true);
    });
  });
});
