import { expect, test } from "../../helpers";
import {
  landingPath,
  signedIn,
  startCallback,
  uniqueSuffix,
  waitForSignIn,
  watchLogins,
  watchNavigations,
} from "./oidc-redirect-helpers";

const joinPath = "/class/2/session/3/join";

test.describe("the callback of a student", () => {
  test("signs the student in locally and sends the student on without asking the backend", async ({
    page,
    baseURL,
  }) => {
    const name = `Student ${uniqueSuffix()}`;
    const logins = watchLogins(page);

    await startCallback(
      page,
      baseURL!,
      { isStudent: true, redirectPath: joinPath },
      { claims: { name } },
    );

    await page.waitForURL(`${baseURL}${joinPath}`);
    const state = await waitForSignIn(page);
    expect(state).toMatchObject({
      role: "STUDENT",
      name,
      isAnonymous: false,
      hasIdToken: true,
      hasAuthenticationToken: false,
    });
    expect(logins.bodies()).toEqual([]);
  });

  test("keeps the query and the fragment of a safe stored path", async ({
    page,
    baseURL,
  }) => {
    const path = `${landingPath}?key=abc#top`;

    await startCallback(
      page,
      baseURL!,
      { isStudent: true, redirectPath: path },
      { claims: { name: "Query Student" } },
    );

    await page.waitForURL(`${baseURL}${path}`);
    expect(page.url()).toBe(`${baseURL}${path}`);
    expect((await waitForSignIn(page)).name).toBe("Query Student");
  });
});

/**
 * The page the callback leads to after the sign-in: the second address the
 * main frame has been at (the first is the callback itself).
 */
const firstDestination = async (navigations: {
  urls: () => string[];
}): Promise<string> => {
  await expect.poll(() => navigations.urls().length).toBeGreaterThan(1);

  return navigations.urls()[1];
};

test.describe("the stored path of a student which is not safe", () => {
  const cases: [string, unknown][] = [
    ["is missing", undefined],
    ["is not a text", 42],
    ["names another site by a protocol-relative address", "//evil.example"],
    ["names another site by an absolute address", "https://evil.example/x"],
    ["names another site by a backslash address", "/\\evil.example"],
    ["hides another site behind an encoded line break", "/%0A//evil.example"],
    ["hides another site behind a tab", "/\t//evil.example"],
  ];

  for (const [title, redirectPath] of cases) {
    test(`is replaced by the home address when it ${title}`, async ({
      page,
      baseURL,
    }) => {
      const navigations = watchNavigations(page);
      const foreign: string[] = [];
      await page.route(/evil\.example/, (route) => {
        foreign.push(route.request().url());

        return route.abort();
      });

      await startCallback(
        page,
        baseURL!,
        { isStudent: true, redirectPath },
        { claims: { name: "Unsafe Path" } },
      );

      expect(await firstDestination(navigations)).toBe(`${baseURL}/`);
      expect((await signedIn(page))?.role).toBe("STUDENT");
      expect(foreign).toEqual([]);
      expect(navigations.urls().join(" ")).not.toContain("evil");
    });
  }
});
