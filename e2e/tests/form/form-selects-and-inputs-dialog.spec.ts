import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  createStoredClass,
  createStoredLesson,
  openList,
  unique,
} from "../sessions/copy-lesson-helpers";
import { openList as openSelectList } from "./form-selects-and-inputs-helpers";

test.describe("selects and inputs of dialogs", () => {
  let targetId: number;
  let sourceId: number;
  let sourceName: string;

  test.beforeEach(async ({ context, request, apiURL }) => {
    await useAdminUser(context);
    targetId = await createStoredClass(request, apiURL, unique("fsi target"));
    sourceName = unique("fsi source");
    sourceId = await createStoredClass(request, apiURL, sourceName);
    await createStoredLesson(request, apiURL, {
      classId: sourceId,
      title: unique("fsi lesson"),
    });
  });

  test("opens the list of a select inside the dialog and takes the choice", async ({
    page,
    baseURL,
  }) => {
    const copy = await openList(page, baseURL!, targetId);
    await copy.open();

    await copy.classSelect.trigger.click();

    await expect(openSelectList(page)).toHaveCount(1);
    await expect(
      copy.modal.locator('[data-part="content"][data-state="open"]'),
    ).toHaveCount(1);
    // not in a layer at the end of the page, where the dialog traps focus
    await expect(
      page.locator('body > [data-scope="select"][data-part="positioner"]'),
    ).toHaveCount(0);

    await copy.classSelect.option(sourceId).click();

    await expect(copy.classSelect.text).toHaveText(sourceName);
    await expect(openSelectList(page)).toHaveCount(0);
  });

  test("shows a clear button next to a placeholder, also while nothing is chosen, and empties the choice with it", async ({
    page,
    baseURL,
  }) => {
    const copy = await openList(page, baseURL!, targetId);
    await copy.open();

    // the button is there from the start (known quirk: it has nothing to clear yet)
    await expect(copy.classSelect.clearTrigger).toBeVisible();
    await expect(copy.classSelect.text).toHaveText("Select a class");

    await copy.classSelect.choose(sourceId);
    await expect(copy.classSelect.text).toHaveText(sourceName);
    await expect(copy.classSelect.root.locator("select")).toHaveValue(
      String(sourceId),
    );

    await copy.classSelect.clearTrigger.click();

    await expect(copy.classSelect.text).toHaveText("Select a class");
    await expect(copy.classSelect.clearTrigger).toBeVisible();
  });
});
