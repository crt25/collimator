import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { comparisonTag } from "./analysis-page-helpers";
import { dragOnChart, nameOf } from "./analysis-filter-state-helpers";
import {
  arcsOnRing,
  clearMarkers,
  filledOf,
  markersSeen,
  openWithLines,
  readPicture,
  referenceAnalysis,
  type Student,
} from "./chart-rendering-helpers";

/** Two plain students which fix the axes: the plot runs from 1 to 7 statements and 0 to 3 tests. */
const frame: Student[] = [
  { statements: 1, tests: [false, false, false] },
  { statements: 7, tests: [true, true, true] },
];

/** The students of the frame and a starred one in the middle of the plot. */
const withStar: Student[] = [
  ...frame,
  { statements: 3, tests: [true, true, false], starred: true },
];

/** The widths of the images the chart drew, once the picture is stable. */
const widths = async (
  page: Parameters<typeof markersSeen>[0],
): Promise<number[]> => [
  ...new Set((await markersSeen(page)).map((marker) => marker.width)),
];

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the star and the reference symbol of the chart", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("draws a starred student as a five-spike star and not as a circle", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openWithLines(page, baseURL!, request, apiURL, withStar);
    await expect
      .poll(async () => (await readPicture(page)).symbols.length)
      .toBe(1);

    const [marker] = (await markersSeen(page)).filter(
      (candidate) => candidate.width === 39,
    );
    expect(marker).toBeDefined();
    expect((await readPicture(page)).circles).toHaveLength(2);
    // the centre is filled, the four corners are empty, and a ring between
    // the inner and the outer radius crosses five spikes
    expect(marker.rows[20][19]).toBe("#");
    for (const [row, column] of [
      [0, 0],
      [0, 38],
      [38, 0],
      [38, 38],
    ]) {
      expect(marker.rows[row][column]).toBe(".");
    }
    expect(arcsOnRing(marker, 11)).toBe(5);
    // the star is drawn inside its image: outer radius a third of the size
    expect(filledOf(marker)).toBeGreaterThan(150);
    expect(filledOf(marker)).toBeLessThan(39 * 39 * 0.4);
  });

  test("draws a reference solution as a glyph image and not as a circle", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openWithLines(page, baseURL!, request, apiURL, frame, (lesson) => [
      referenceAnalysis(lesson, { parts: [{ statements: 4 }] }),
    ]);
    await expect
      .poll(async () => (await readPicture(page)).symbols.length)
      .toBe(1);

    const [marker] = await markersSeen(page);
    // the shape depends on the font of the machine: pin the size and the structure only
    expect(marker.width).toBe(13);
    expect(marker.height).toBe(13);
    expect(filledOf(marker)).toBeGreaterThan(5);
    expect(filledOf(marker)).toBeLessThan(13 * 13 * 0.7);
    expect((await readPicture(page)).circles).toHaveLength(2);
    expect((await readPicture(page)).symbols[0].fill).toBe("green");
  });

  test("draws the glyph and not the star when a reference solution and a starred student share a point", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    // the reference solution passes one test, as the student does: one point
    await openWithLines(
      page,
      baseURL!,
      request,
      apiURL,
      [...frame, { statements: 3, tests: [true, false, false], starred: true }],
      (lesson) => [referenceAnalysis(lesson, { parts: [{ statements: 3 }] })],
    );
    await expect
      .poll(async () => (await readPicture(page)).symbols.length)
      .toBe(1);

    const picture = await readPicture(page);
    // two analyses: 2 * 8 plus the border 5, once for the glyph (a star is three times that)
    expect(picture.symbols[0].width).toBe(21);
    expect(picture.circles).toHaveLength(2);
    expect(await widths(page)).toEqual([21]);
  });

  test("grows the star three times as fast as the glyph with the number of analyses at the point and stops at the cap", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const starred = (statements: number, count: number): Student[] =>
      Array.from({ length: count }, () => ({
        statements,
        tests: [true, true, false],
        starred: true,
      }));
    await openWithLines(page, baseURL!, request, apiURL, [
      ...frame,
      ...starred(2, 1),
      ...starred(4, 3),
      ...starred(6, 6),
    ]);
    await expect
      .poll(async () => (await readPicture(page)).symbols.length)
      .toBe(3);

    // 3 * (8 * n + 5) for 1 and 3 analyses; six analyses stop at 40: 3 * (40 + 5)
    expect(
      (await readPicture(page)).symbols.map((symbol) => symbol.width),
    ).toEqual([39, 87, 135]);
  });

  test("grows the glyph with the number of analyses at the point and stops at the cap", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const references = (
      statements: number,
      count: number,
    ): { statements: number }[] =>
      Array.from({ length: count }, () => ({ statements }));
    await openWithLines(page, baseURL!, request, apiURL, frame, (lesson) =>
      [...references(2, 1), ...references(4, 3), ...references(6, 6)].map(
        ({ statements }) =>
          referenceAnalysis(lesson, { parts: [{ statements }] }),
      ),
    );
    await expect
      .poll(async () => (await readPicture(page)).symbols.length)
      .toBe(3);

    // 8 * n + 5 for 1 and 3 analyses; six analyses stop at 40 + 5
    expect(
      (await readPicture(page)).symbols.map((symbol) => symbol.width),
    ).toEqual([13, 29, 45]);
  });

  test("strokes a selected star far thicker than a selected glyph, and neither when they are not selected (known quirk: the border of a star is much thicker than that of a glyph)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openWithLines(page, baseURL!, request, apiURL, withStar, (lesson) => [
      referenceAnalysis(lesson, { parts: [{ statements: 5 }] }),
    ]);
    await expect
      .poll(async () => (await readPicture(page)).symbols.length)
      .toBe(2);
    const [star, glyph] = (await readPicture(page)).symbols;
    expect(star.width).toBe(39);
    expect(glyph.width).toBe(13);
    expect([star.black, glyph.black]).toEqual([0, 0]);

    await dragOnChart(
      page,
      { x: star.x - 25, y: star.y - 25 },
      { x: glyph.x + 25, y: glyph.y + 25 },
    );

    await expect
      .poll(async () => (await readPicture(page)).symbols[0].black)
      .toBeGreaterThan(0);
    const [selectedStar, selectedGlyph] = (await readPicture(page)).symbols;
    expect(selectedGlyph.black).toBeGreaterThan(0);
    // stroke 10 against stroke 1: the star carries several times the ink
    expect(selectedStar.black).toBeGreaterThan(selectedGlyph.black * 2);
    // the rectangle strokes in black: the yellow pixels are those of the fill, as before
    expect(selectedStar.yellow).toBeLessThan(star.yellow + 20);

    await clearMarkers(page);
    await comparisonTag(page, nameOf(2)).click();

    // the selection of the comparison strokes the star in yellow
    await expect
      .poll(async () => (await readPicture(page)).symbols[0].yellow)
      .toBeGreaterThan(star.yellow + 20);
  });
});
