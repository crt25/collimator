import { stopBufferingIframeMessages } from "../iframe-message-buffer";
import { Language } from "../iframe-rpc/src";
import { toCrtLocale, toJupyterLocale } from "../languages";
import { getModeFromUrl, Mode } from "../mode";

jest.mock("../iframe-rpc/src", () => ({
  Language: { en: "en", fr: "fr" },
}));

const setUrl = (suffix: string): void => {
  window.history.replaceState({}, "", `/lab/index.html${suffix}`);
};

describe("getModeFromUrl", () => {
  afterEach(() => {
    window.history.replaceState({}, "", "/");
  });

  it.each([
    ["edit", "?crtMode=edit", Mode.edit],
    ["solve", "?crtMode=solve", Mode.solve],
    ["show", "?crtMode=show", Mode.show],
  ])("should return the %s mode when it is requested", (_, query, mode) => {
    setUrl(query);

    expect(getModeFromUrl()).toBe(mode);
  });

  it("should return show without any query string", () => {
    setUrl("");

    expect(getModeFromUrl()).toBe(Mode.show);
  });

  it("should ignore a mode name in the mode parameter", () => {
    setUrl("?mode=edit");
    expect(getModeFromUrl()).toBe(Mode.show);

    setUrl("?mode=solve");
    expect(getModeFromUrl()).toBe(Mode.show);
  });

  it("should read crtMode next to the shell's mode parameter", () => {
    setUrl("?mode=single-document&crtMode=solve");

    expect(getModeFromUrl()).toBe(Mode.solve);
  });

  it("should return show for an unrecognized value", () => {
    setUrl("?crtMode=single-document");
    expect(getModeFromUrl()).toBe(Mode.show);

    setUrl("?crtMode=admin");
    expect(getModeFromUrl()).toBe(Mode.show);
  });

  it("should return show for a value that differs only in case", () => {
    setUrl("?crtMode=Edit");
    expect(getModeFromUrl()).toBe(Mode.show);

    setUrl("?crtMode=EDIT");
    expect(getModeFromUrl()).toBe(Mode.show);
  });

  it("should return show for an empty value", () => {
    setUrl("?crtMode=");

    expect(getModeFromUrl()).toBe(Mode.show);
  });

  it("should return show for a value with surrounding whitespace", () => {
    setUrl("?crtMode=edit%20");
    expect(getModeFromUrl()).toBe(Mode.show);

    setUrl("?crtMode=%20edit");
    expect(getModeFromUrl()).toBe(Mode.show);
  });

  it("should use the first value of a repeated parameter", () => {
    setUrl("?crtMode=solve&crtMode=edit");
    expect(getModeFromUrl()).toBe(Mode.solve);

    setUrl("?crtMode=edit&crtMode=solve");
    expect(getModeFromUrl()).toBe(Mode.edit);
  });

  it("should match the parameter name case sensitively", () => {
    setUrl("?crtmode=edit");

    expect(getModeFromUrl()).toBe(Mode.show);
  });

  it("should ignore a parameter that is only in the hash", () => {
    setUrl("#?crtMode=edit");

    expect(getModeFromUrl()).toBe(Mode.show);
  });

  it("should read the URL again on every call", () => {
    setUrl("?crtMode=edit");
    expect(getModeFromUrl()).toBe(Mode.edit);

    setUrl("?crtMode=solve");
    expect(getModeFromUrl()).toBe(Mode.solve);
  });

  it.each([
    ["edit", Mode.edit],
    ["solve", Mode.solve],
    ["show", Mode.show],
  ])("should read the written-back %s mode as the same mode", (name, mode) => {
    expect(Mode[mode]).toBe(name);

    setUrl(`?crtMode=${Mode[mode]}`);

    expect(getModeFromUrl()).toBe(mode);
  });
});

describe("toJupyterLocale", () => {
  it("should map English to en", () => {
    expect(toJupyterLocale(Language.en)).toBe("en");
  });

  it("should map French to fr_FR", () => {
    expect(toJupyterLocale(Language.fr)).toBe("fr_FR");
  });

  it("should fall back to en for an unsupported language", () => {
    expect(toJupyterLocale("de" as Language)).toBe("en");
  });
});

describe("toCrtLocale", () => {
  it("should map fr_FR to French", () => {
    expect(toCrtLocale("fr_FR")).toBe(Language.fr);
  });

  it("should map en to English", () => {
    expect(toCrtLocale("en")).toBe(Language.en);
  });

  it("should map the default locale to English", () => {
    expect(toCrtLocale("default")).toBe(Language.en);
  });

  it("should fall back to English for an unsupported locale", () => {
    expect(toCrtLocale("de_DE")).toBe(Language.en);
    expect(toCrtLocale("")).toBe(Language.en);
  });

  it("should fall back to English for an inexact French locale", () => {
    expect(toCrtLocale("fr")).toBe(Language.en);
    expect(toCrtLocale("fr-FR")).toBe(Language.en);
    expect(toCrtLocale("fr_fr")).toBe(Language.en);
  });
});

describe("stopBufferingIframeMessages", () => {
  afterEach(() => {
    Reflect.deleteProperty(window, "stopBufferingIframeMessages");
  });

  const createMessages = (...data: string[]): MessageEvent<unknown>[] =>
    data.map((value) => new MessageEvent("message", { data: value }));

  it("should return the buffered messages of the window", () => {
    const messages = createMessages("first", "second");
    const stop = jest.fn(() => messages);
    window.stopBufferingIframeMessages = stop;

    const result = stopBufferingIframeMessages();

    expect(result).toBe(messages);
    expect(result.map((message) => message.data)).toEqual(["first", "second"]);
    expect(stop).toHaveBeenCalledTimes(1);
    expect(stop).toHaveBeenCalledWith();
  });

  it("should ask the window again on every call", () => {
    const first = createMessages("first");
    const second = createMessages("second");
    window.stopBufferingIframeMessages = jest
      .fn<MessageEvent<unknown>[], []>()
      .mockReturnValueOnce(first)
      .mockReturnValueOnce(second);

    expect(stopBufferingIframeMessages()).toBe(first);
    expect(stopBufferingIframeMessages()).toBe(second);
  });

  it("should throw when the buffering script is not loaded", () => {
    Reflect.deleteProperty(window, "stopBufferingIframeMessages");

    expect(() => stopBufferingIframeMessages()).toThrow(TypeError);
  });
});
