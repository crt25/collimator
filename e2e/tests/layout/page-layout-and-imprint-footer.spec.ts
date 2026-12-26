import { Page } from "@playwright/test";
import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { adminUser } from "../../setup/seeding/user";
import { makeClass } from "../classes/class-actions-helpers";
import { openLogin } from "../app-shell/app-shell-helpers";
import { JoinAnonymousSessionPageModel } from "../sessions/join-anonymous-session-page-model";
import {
  closeStudents,
  getLesson,
  joinAsStudent,
} from "../task/solve-submit-helpers";
import {
  boxOf,
  chooseFrench,
  documentHeights,
  footerBand,
  footerHrefs,
  footerLinks,
  footerRoot,
  imprintPath,
  openImprint,
  sections,
  styleOf,
} from "./page-layout-and-imprint-helpers";

/** The three links of the footer, with the target each one has. */
const expectFooter = async (page: Page): Promise<void> => {
  const links = footerLinks(page);

  await expect(links).toHaveCount(3);
  await expect(links.nth(0)).toHaveAttribute("href", footerHrefs.imprint);
  await expect(links.nth(1)).toHaveAttribute("href", footerHrefs.terms);
  await expect(links.nth(2)).toHaveAttribute("href", footerHrefs.school);
};

test.describe("the footer", () => {
  test.describe("for a visitor", () => {
    test("has three links in a fixed order, with their targets", async ({
      page,
      baseURL,
    }) => {
      await openLogin(page, baseURL!);

      await expectFooter(page);
      await expect(footerLinks(page).nth(0)).toHaveText("Impressum");
      await expect(footerLinks(page).nth(1)).toHaveText("Terms of Use");
    });

    test("is the same on the imprint", async ({ page, baseURL }) => {
      await openImprint(page, baseURL!);

      await expectFooter(page);
      await expect(footerLinks(page).nth(0)).toHaveText("Impressum");
      await expect(footerLinks(page).nth(1)).toHaveText("Terms of Use");
    });

    test("follows the language in the link to the terms, not in the link to the imprint, and names a different document in French (known quirk?)", async ({
      page,
      baseURL,
    }) => {
      await openLogin(page, baseURL!);
      await chooseFrench(page);

      await expect(footerLinks(page).nth(0)).toHaveText("Impressum");
      await expect(footerLinks(page).nth(1)).toHaveText("Mentions légales");
      await expectFooter(page);
    });

    test("opens the imprint from another page with a new page load", async ({
      page,
      baseURL,
    }) => {
      await openLogin(page, baseURL!);
      const loaded = page.waitForEvent("load");

      await footerLinks(page).nth(0).click();
      await loaded;

      await page.waitForURL((url) => url.pathname === imprintPath);
      await expect(sections(page).first()).toBeVisible();
    });

    test("opens the external links in the same tab, with no rel", async ({
      page,
      baseURL,
    }) => {
      await openLogin(page, baseURL!);

      for (const index of [0, 1, 2]) {
        await expect(footerLinks(page).nth(index)).not.toHaveAttribute(
          "target",
          /.*/,
        );
        await expect(footerLinks(page).nth(index)).not.toHaveAttribute(
          "rel",
          /.*/,
        );
      }
    });

    test("keeps the language of the choice after the link to the imprint", async ({
      page,
      baseURL,
    }) => {
      await openLogin(page, baseURL!);
      await chooseFrench(page);

      await footerLinks(page).nth(0).click();
      await page.waitForURL((url) => url.pathname === imprintPath);

      await expect(sections(page).first()).toHaveText("Informations générales");
      await expect(sections(page)).toHaveCount(4);
    });
  });

  test.describe("on the pages of the admin", () => {
    test.beforeEach(async ({ context }) => {
      await useAdminUser(context);
    });

    for (const path of [
      "/",
      "/class",
      "/task",
      "/user",
      "/class/create",
      "/task/create",
      "/user/create",
    ]) {
      test(`is on ${path}`, async ({ page, baseURL }) => {
        await page.goto(`${baseURL}${path}`);

        await expectFooter(page);
      });
    }

    test("is on the pages of a class, of a user and of a lesson", async ({
      page,
      baseURL,
      request,
      apiURL,
    }) => {
      const klass = await makeClass(request, apiURL, "footer class");

      for (const path of [
        `/class/${klass.id}/detail`,
        `/class/${klass.id}/session/create`,
        `/user/${adminUser.id}/detail`,
      ]) {
        await page.goto(`${baseURL}${path}`);
        await expectFooter(page);
      }
    });
  });

  test.describe("on the pages of a student", () => {
    test.afterEach(async () => {
      await closeStudents();
    });

    test("is on the join page", async ({
      browser,
      baseURL,
      page,
    }, testInfo) => {
      const lesson = await getLesson(browser, baseURL!, testInfo);
      await page.goto(lesson.link);
      await JoinAnonymousSessionPageModel.create(page);

      await expectFooter(page);
    });

    test("is not on the solve page", async ({ browser, baseURL }, testInfo) => {
      const lesson = await getLesson(browser, baseURL!, testInfo);
      const page = await joinAsStudent(browser, lesson, { waitForApp: false });

      await expect(
        page.getByTestId("toggle-session-menu-button"),
      ).toBeVisible();
      await expect(page.locator("a[href='/impressum']")).toHaveCount(0);
    });
  });

  test.describe("the position", () => {
    test("is at the bottom edge of the window on a short page", async ({
      page,
      baseURL,
    }) => {
      await page.setViewportSize({ width: 1280, height: 1000 });
      await openLogin(page, baseURL!);

      const footer = await boxOf(footerRoot(page));
      const heights = await documentHeights(page);

      expect(footer.y + footer.height).toBeCloseTo(1000, 0);
      expect(heights.scroll).toBe(1000);
    });

    test("follows the content on a long page, which scrolls", async ({
      page,
      baseURL,
    }) => {
      await page.setViewportSize({ width: 1280, height: 500 });
      await openImprint(page, baseURL!);

      const last = await boxOf(sections(page).last());
      const footer = await boxOf(footerRoot(page));
      const heights = await documentHeights(page);

      expect(heights.scroll).toBeGreaterThan(500);
      expect(footer.y).toBeGreaterThan(last.y + last.height);
      expect(footer.y + footer.height).toBeCloseTo(heights.scroll, 0);
    });

    test("is made of a flex column which is at least as high as the window", async ({
      page,
      baseURL,
    }) => {
      await page.setViewportSize({ width: 1280, height: 900 });
      await openLogin(page, baseURL!);

      const root = footerRoot(page).locator("xpath=..");
      const style = await styleOf(root, [
        "min-height",
        "display",
        "flex-direction",
      ]);

      expect(style).toEqual({
        "min-height": "900px",
        display: "flex",
        "flex-direction": "column",
      });
    });
  });

  test.describe("the band", () => {
    test("is 6rem high and lays the links in a row to the right on a wide window", async ({
      page,
      baseURL,
    }) => {
      await page.setViewportSize({ width: 1280, height: 900 });
      await openLogin(page, baseURL!);

      const band = await boxOf(footerBand(page));
      const links = footerLinks(page);
      const boxes = [
        await boxOf(links.nth(0)),
        await boxOf(links.nth(1)),
        await boxOf(links.nth(2)),
      ];
      const container = await boxOf(footerBand(page).locator("xpath=./*[1]"));

      expect(band.height).toBe(96);
      expect(boxes[1].y).toBe(boxes[0].y);
      expect(boxes[2].y).toBe(boxes[0].y);
      expect(boxes[1].x).toBeGreaterThan(boxes[0].x + boxes[0].width);
      expect(boxes[2].x).toBeGreaterThan(boxes[1].x + boxes[1].width);
      expect(boxes[2].x + boxes[2].width).toBeLessThanOrEqual(
        container.x + container.width,
      );
      expect(
        container.x + container.width - (boxes[2].x + boxes[2].width),
      ).toBeLessThan(40);
    });

    test("keeps the row and the height from 480 px wide, and stacks the links below", async ({
      page,
      baseURL,
    }) => {
      await page.setViewportSize({ width: 480, height: 900 });
      await openLogin(page, baseURL!);
      const rowBand = await boxOf(footerBand(page));
      const rowLinks = [
        await boxOf(footerLinks(page).nth(0)),
        await boxOf(footerLinks(page).nth(2)),
      ];

      await page.setViewportSize({ width: 479, height: 900 });
      const stackedBand = await boxOf(footerBand(page));
      const stackedLinks = [
        await boxOf(footerLinks(page).nth(0)),
        await boxOf(footerLinks(page).nth(2)),
      ];

      expect(rowBand.height).toBe(96);
      expect(rowLinks[1].y).toBe(rowLinks[0].y);
      expect(stackedBand.height).toBeGreaterThan(96);
      expect(stackedLinks[1].y).toBeGreaterThan(stackedLinks[0].y);
    });

    test("stacks the links on a narrow window", async ({ page, baseURL }) => {
      await page.setViewportSize({ width: 400, height: 900 });
      await openLogin(page, baseURL!);

      const links = footerLinks(page);
      const boxes = [
        await boxOf(links.nth(0)),
        await boxOf(links.nth(1)),
        await boxOf(links.nth(2)),
      ];

      expect(boxes[1].y).toBeGreaterThan(boxes[0].y + boxes[0].height);
      expect(boxes[2].y).toBeGreaterThan(boxes[1].y + boxes[1].height);
      expect(boxes[1].x).toBe(boxes[0].x);
      expect(boxes[2].x).toBe(boxes[0].x);
    });
  });
});
