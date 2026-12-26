import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  afterNextFrames,
  askToDelete,
  classStatus,
  deleteItem,
  emptyCorner,
  filterItem,
  filterLabels,
  filterTrigger,
  makeClass,
  menuItems,
  mixedTasks,
  modal,
  openClassPage,
  openFilterMenu,
  openMenu,
  openMenuContent,
  openTaskBank,
  routeTaskList,
  titles,
  trigger,
  unique,
} from "./dialogs-and-menus-helpers";

test.describe("the dropdown menu of the task bank filter", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("shows only its trigger with the current label and a chevron while it is closed", async ({
    page,
    baseURL,
  }) => {
    await routeTaskList(page, mixedTasks(unique("closed")).all);

    await openTaskBank(page, baseURL!);

    await expect(filterTrigger(page)).toHaveText(filterLabels.all);
    await expect(filterTrigger(page)).toHaveAttribute("data-state", "closed");
    await expect(filterTrigger(page).locator("svg")).toHaveCount(1);
    await expect(menuItems(page)).toHaveCount(0);
    await expect(openMenuContent(page)).toHaveCount(0);
  });

  test("opens with all items in order and turns the chevron up", async ({
    page,
    baseURL,
  }) => {
    await routeTaskList(page, mixedTasks(unique("open")).all);
    await openTaskBank(page, baseURL!);
    const chevron = filterTrigger(page).locator("svg path");
    await expect(chevron).toHaveAttribute("d", "m6 9 6 6 6-6");

    await openFilterMenu(page);

    await expect(menuItems(page)).toHaveText([
      filterLabels.all,
      filterLabels.public,
      filterLabels.private,
    ]);
    await expect(filterTrigger(page)).toHaveAttribute("data-state", "open");
    await expect(chevron).toHaveAttribute("d", "m18 15-6-6-6 6");
  });

  test("runs the action of the chosen item, closes the menu and shows the choice on the trigger", async ({
    page,
    baseURL,
  }) => {
    const tasks = mixedTasks(unique("choose"));
    await routeTaskList(page, tasks.all);
    await openTaskBank(page, baseURL!);
    await openFilterMenu(page);

    await filterItem(page, "public").click();

    await expect(menuItems(page)).toHaveCount(0);
    await expect(filterTrigger(page)).toHaveText(filterLabels.public);
    await expect(filterTrigger(page)).toHaveAttribute("data-state", "closed");
    await expect(titles(page)).toHaveText(tasks.publicTitles);
  });

  test("closes again when the trigger is clicked while the menu is open, and chooses nothing", async ({
    page,
    baseURL,
  }) => {
    const tasks = mixedTasks(unique("toggle"));
    await routeTaskList(page, tasks.all);
    await openTaskBank(page, baseURL!);
    await openFilterMenu(page);
    await afterNextFrames(page);

    await filterTrigger(page).click();

    await expect(menuItems(page)).toHaveCount(0);
    await expect(filterTrigger(page)).toHaveAttribute("data-state", "closed");
    await expect(filterTrigger(page)).toHaveText(filterLabels.all);
    await expect(titles(page)).toHaveText(tasks.titles);
  });

  test("closes on Escape and chooses nothing", async ({ page, baseURL }) => {
    const tasks = mixedTasks(unique("escape"));
    await routeTaskList(page, tasks.all);
    await openTaskBank(page, baseURL!);
    await openFilterMenu(page);

    await page.keyboard.press("Escape");

    await expect(menuItems(page)).toHaveCount(0);
    await expect(filterTrigger(page)).toHaveText(filterLabels.all);
    await expect(titles(page)).toHaveText(tasks.titles);
  });

  test("closes on a click beside the menu and chooses nothing", async ({
    page,
    baseURL,
  }) => {
    const tasks = mixedTasks(unique("outside"));
    await routeTaskList(page, tasks.all);
    await openTaskBank(page, baseURL!);
    await openFilterMenu(page);
    await afterNextFrames(page);

    await emptyCorner(page);

    await expect(menuItems(page)).toHaveCount(0);
    await expect(filterTrigger(page)).toHaveText(filterLabels.all);
    await expect(titles(page)).toHaveText(tasks.titles);
  });

  test("opens from the keyboard, moves the highlight with the arrow keys and chooses with Enter", async ({
    page,
    baseURL,
  }) => {
    const tasks = mixedTasks(unique("keys"));
    await routeTaskList(page, tasks.all);
    await openTaskBank(page, baseURL!);
    await filterTrigger(page).focus();

    await page.keyboard.press("Enter");

    await expect(menuItems(page)).toHaveCount(3);
    await expect(openMenuContent(page)).toBeFocused();

    // the first item is highlighted as soon as the menu is open
    await expect(menuItems(page).nth(0)).toHaveAttribute(
      "data-highlighted",
      "",
    );
    await page.keyboard.press("ArrowDown");
    await expect(menuItems(page).nth(1)).toHaveAttribute(
      "data-highlighted",
      "",
    );
    await expect(menuItems(page).nth(0)).not.toHaveAttribute(
      "data-highlighted",
      "",
    );

    await page.keyboard.press("Enter");

    await expect(menuItems(page)).toHaveCount(0);
    await expect(filterTrigger(page)).toHaveText(filterLabels.public);
    await expect(titles(page)).toHaveText(tasks.publicTitles);
  });
});

test.describe("the dropdown menu of the class actions", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("gives its item the test id, the label and an icon in front of the label", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const klass = await makeClass(request, apiURL, "menu item");
    await openClassPage(page, baseURL!, klass.id);

    await openMenu(page, klass.id);

    await expect(deleteItem(page, klass.id)).toHaveText("Delete Class");
    await expect(deleteItem(page, klass.id).locator("svg")).toHaveCount(1);
    const iconFirst = await deleteItem(page, klass.id).evaluate((element) => {
      const icon = element.querySelector("svg");

      return (
        icon !== null &&
        Boolean(
          icon.compareDocumentPosition(element.lastChild as Node) &
            Node.DOCUMENT_POSITION_FOLLOWING,
        )
      );
    });
    expect(iconFirst).toBe(true);
  });

  test("closes the menu when its item opens the dialog", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const klass = await makeClass(request, apiURL, "menu closes");
    await openClassPage(page, baseURL!, klass.id);

    await askToDelete(page, klass.id);

    await expect(modal(page)).toBeVisible();
    await expect(menuItems(page)).toHaveCount(0);
    await expect(trigger(page, klass.id)).toHaveAttribute(
      "data-state",
      "closed",
    );
    expect(await classStatus(request, apiURL, klass.id)).toBe(200);
  });
});
