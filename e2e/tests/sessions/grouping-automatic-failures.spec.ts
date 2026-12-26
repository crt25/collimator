import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  computingNote,
  family,
  groupHeadings,
  openGroups,
  toggleGrouping,
  groupingCheckbox,
} from "./grouping-automatic-helpers";

test.describe("/class/{id}/session/{id}/task/{id}/analysis: the automatic groups when a program cannot be read", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("keeps the note on and the manual group on the page when the distance of a program cannot be computed (known quirk: the error is not caught)", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await openGroups(
      page,
      baseURL!,
      request,
      apiURL,
      [
        {
          program: JSON.stringify([
            {
              nodeType: "actor",
              eventListeners: [],
              functionDeclarations: [{ nodeType: "unknown" }],
            },
          ]),
        },
      ],
      [{ program: family("aa", 4) }],
    );
    await expect(groupHeadings(page)).toHaveCount(1);
    expect(errors).toEqual([]);

    await toggleGrouping(page);

    await expect(groupingCheckbox(page)).toBeChecked();
    await expect(computingNote(page)).toBeVisible();
    // the groups of before stay, no automatic group is made
    await expect(groupHeadings(page)).toHaveText(["Group: A"]);
    await expect.poll(() => errors.length).toBeGreaterThan(0);
    expect(errors[0]).toContain("Pattern matching error");
  });
});
