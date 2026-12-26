import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  addFilter,
  cardOf,
  cards,
  clickNameInTooltip,
  comparisonTag,
  criteria,
  dragOnChart,
  looks,
  nameOf,
  openStudents,
  press,
  readDrawn,
  removeCard,
  removeFilter,
  tagClass,
  tagNames,
  thumbs,
  toggleGrouping,
  type Student,
} from "./analysis-filter-state-helpers";

/** Four students: 1 to 4 statements and 3 to 0 passed tests, one point each. */
const four: Student[] = [
  { statements: 1, tests: [true, true, true] },
  { statements: 2, tests: [true, true, false] },
  { statements: 3, tests: [true, false, false] },
  { statements: 4, tests: [false, false, false] },
];

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the selections", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("selects a student for the comparison with the tag and shows the card of the student", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openStudents(page, baseURL!, request, apiURL, four);
    const before = await tagClass(page, nameOf(0));

    await comparisonTag(page, nameOf(0)).click();

    await expect(cards(page)).toHaveCount(1);
    await expect(cardOf(page, 9001)).toBeVisible();
    await expect(page.getByRole("heading", { name: nameOf(0) })).toBeVisible();
    expect(await tagClass(page, nameOf(0))).not.toBe(before);
    expect(await tagClass(page, nameOf(1))).toBe(before);
  });

  test("clears the selection of a student when the selected tag is clicked again", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openStudents(page, baseURL!, request, apiURL, four);
    const before = await tagClass(page, nameOf(0));
    await comparisonTag(page, nameOf(0)).click();
    await expect(cards(page)).toHaveCount(1);

    await comparisonTag(page, nameOf(0)).click();

    await expect(cards(page)).toHaveCount(0);
    expect(await tagClass(page, nameOf(0))).toBe(before);
  });

  test("keeps the other students selected when one of several selected students is taken out", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openStudents(page, baseURL!, request, apiURL, four);
    const before = await tagClass(page, nameOf(1));
    await comparisonTag(page, nameOf(0)).click();
    await comparisonTag(page, nameOf(1)).click();
    await comparisonTag(page, nameOf(2)).click();
    await expect(cards(page)).toHaveCount(3);

    await comparisonTag(page, nameOf(1)).click();

    await expect(cards(page)).toHaveCount(2);
    await expect(cardOf(page, 9001)).toBeVisible();
    await expect(cardOf(page, 9003)).toBeVisible();
    await expect(cardOf(page, 9002)).toHaveCount(0);
    expect(await tagClass(page, nameOf(1))).toBe(before);
    expect(await tagClass(page, nameOf(0))).not.toBe(before);
    expect(await tagClass(page, nameOf(2))).not.toBe(before);
  });

  test("takes a student out of the comparison with the cross of the card and keeps the others", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openStudents(page, baseURL!, request, apiURL, four);
    const before = await tagClass(page, nameOf(0));
    await comparisonTag(page, nameOf(0)).click();
    await comparisonTag(page, nameOf(1)).click();
    await expect(cards(page)).toHaveCount(2);

    await removeCard(page, 9001);

    await expect(cards(page)).toHaveCount(1);
    await expect(cardOf(page, 9002)).toBeVisible();
    expect(await tagClass(page, nameOf(0))).toBe(before);
    expect(await tagClass(page, nameOf(1))).not.toBe(before);
  });

  test("adds the student of a name in the tooltip of the chart to the comparison and keeps the earlier selection", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openStudents(page, baseURL!, request, apiURL, four);
    await comparisonTag(page, nameOf(3)).click();
    await expect(cards(page)).toHaveCount(1);
    const points = await readDrawn(page);

    await clickNameInTooltip(page, [points[1].x, points[1].y], nameOf(1));

    await expect(cards(page)).toHaveCount(2);
    await expect(cardOf(page, 9002)).toBeVisible();
    await expect(cardOf(page, 9004)).toBeVisible();
  });

  test("hides the card and the tag of a selected student while the filters of the automatic groups leave the student out, and shows them again afterwards (known quirk)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openStudents(page, baseURL!, request, apiURL, four);
    await comparisonTag(page, nameOf(3)).click();
    await expect(cardOf(page, 9004)).toBeVisible();
    const form = await addFilter(page, criteria.test);
    await press(page, thumbs(form).nth(0), "ArrowRight");
    await expect(cardOf(page, 9004)).toBeVisible();

    await toggleGrouping(page);

    await expect(cards(page)).toHaveCount(0);
    await expect
      .poll(() => tagNames(page))
      .toEqual([nameOf(0), nameOf(1), nameOf(2)]);

    await removeFilter(page, criteria.test);

    await expect(cardOf(page, 9004)).toBeVisible();
    await expect.poll(() => tagNames(page)).toContain(nameOf(3));
  });

  test("marks the points inside a rectangle dragged over the chart and replaces the earlier selection with the next drag", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openStudents(page, baseURL!, request, apiURL, four);
    await expect
      .poll(async () => (await looks(page)).map(({ ring }) => ring))
      .toEqual(["none", "none", "none", "none"]);
    const first = (await readDrawn(page))[1];

    await dragOnChart(
      page,
      { x: first.x - 25, y: first.y - 25 },
      { x: first.x + 25, y: first.y + 25 },
    );

    await expect
      .poll(async () => (await looks(page)).map(({ ring }) => ring))
      .toEqual(["none", "black", "none", "none"]);
    const second = (await readDrawn(page))[2];

    await dragOnChart(
      page,
      { x: second.x - 25, y: second.y - 25 },
      { x: second.x + 25, y: second.y + 25 },
    );

    await expect
      .poll(async () => (await looks(page)).map(({ ring }) => ring))
      .toEqual(["none", "none", "black", "none"]);
  });

  test("adds the points of a rectangle to the earlier selection when the shift key is held", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openStudents(page, baseURL!, request, apiURL, four);
    const first = (await readDrawn(page))[1];
    await dragOnChart(
      page,
      { x: first.x - 25, y: first.y - 25 },
      { x: first.x + 25, y: first.y + 25 },
    );
    await expect
      .poll(async () => (await looks(page)).map(({ ring }) => ring))
      .toEqual(["none", "black", "none", "none"]);
    const second = (await readDrawn(page))[2];

    await dragOnChart(
      page,
      { x: second.x - 25, y: second.y - 25 },
      { x: second.x + 25, y: second.y + 25 },
      { shift: true },
    );

    await expect
      .poll(async () => (await looks(page)).map(({ ring }) => ring))
      .toEqual(["none", "black", "black", "none"]);
  });

  test("keeps the selection of the chart apart from the selection of the comparison", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    await openStudents(page, baseURL!, request, apiURL, four);
    const before = await tagClass(page, nameOf(1));
    const first = (await readDrawn(page))[1];

    await dragOnChart(
      page,
      { x: first.x - 25, y: first.y - 25 },
      { x: first.x + 25, y: first.y + 25 },
    );

    await expect
      .poll(async () => (await looks(page)).map(({ ring }) => ring))
      .toEqual(["none", "black", "none", "none"]);
    await expect(cards(page)).toHaveCount(0);
    expect(await tagClass(page, nameOf(1))).toBe(before);

    await comparisonTag(page, nameOf(2)).click();

    await expect(cards(page)).toHaveCount(1);
    await expect
      .poll(async () => (await looks(page)).map(({ ring }) => ring))
      .toEqual(["none", "black", "yellow", "none"]);
    expect(await tagClass(page, nameOf(1))).toBe(before);
  });
});
