import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import { unique } from "./task-form-fields-helpers";
import {
  afterNextFrames,
  badges,
  choose,
  emptyListText,
  filterLabels,
  item,
  items,
  menu,
  mixedTasks,
  openMenu,
  openTaskBank,
  rows,
  routeTaskList,
  stubTask,
  titles,
  trigger,
} from "./task-visibility-helpers";

test.describe("the visibility filter of the task bank", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("starts unfiltered and lists public and private tasks", async ({
    page,
    baseURL,
  }) => {
    const tasks = mixedTasks(unique("start"));
    await routeTaskList(page, tasks.all);

    await openTaskBank(page, baseURL!);

    await expect(trigger(page)).toHaveText(filterLabels.all);
    await expect(titles(page)).toHaveText(tasks.titles);
  });

  test("lists the three choices in the order all, public, private", async ({
    page,
    baseURL,
  }) => {
    await routeTaskList(page, mixedTasks(unique("menu")).all);
    await openTaskBank(page, baseURL!);
    await expect(item(page, "all")).toBeHidden();

    await openMenu(page);

    await expect(items(page)).toHaveText([
      filterLabels.all,
      filterLabels.public,
      filterLabels.private,
    ]);
    await expect(item(page, "public")).toBeVisible();
    await expect(item(page, "private")).toBeVisible();
  });

  test("keeps only the public tasks under public only and closes the menu", async ({
    page,
    baseURL,
  }) => {
    const tasks = mixedTasks(unique("public"));
    await routeTaskList(page, tasks.all);
    await openTaskBank(page, baseURL!);

    await choose(page, "public");

    await expect(trigger(page)).toHaveText(filterLabels.public);
    await expect(titles(page)).toHaveText(tasks.publicTitles);
    await expect(items(page).first()).toBeHidden();
  });

  test("keeps only the private tasks under private only", async ({
    page,
    baseURL,
  }) => {
    const tasks = mixedTasks(unique("private"));
    await routeTaskList(page, tasks.all);
    await openTaskBank(page, baseURL!);

    await choose(page, "private");

    await expect(trigger(page)).toHaveText(filterLabels.private);
    await expect(titles(page)).toHaveText(tasks.privateTitles);
  });

  test("brings every task back under all tasks after a filter", async ({
    page,
    baseURL,
  }) => {
    const tasks = mixedTasks(unique("back"));
    await routeTaskList(page, tasks.all);
    await openTaskBank(page, baseURL!);
    await choose(page, "public");
    await expect(titles(page)).toHaveText(tasks.publicTitles);
    await choose(page, "private");
    await expect(titles(page)).toHaveText(tasks.privateTitles);

    await choose(page, "all");

    await expect(trigger(page)).toHaveText(filterLabels.all);
    await expect(titles(page)).toHaveText(tasks.titles);
  });

  test("changes nothing when the choice shown is chosen again", async ({
    page,
    baseURL,
  }) => {
    const tasks = mixedTasks(unique("again"));
    const list = await routeTaskList(page, tasks.all);
    await openTaskBank(page, baseURL!);
    await choose(page, "public");
    await expect(titles(page)).toHaveText(tasks.publicTitles);
    const requests = list.requests;

    await choose(page, "public");

    await expect(trigger(page)).toHaveText(filterLabels.public);
    await expect(titles(page)).toHaveText(tasks.publicTitles);
    expect(list.requests).toBe(requests);
  });

  test("marks every row under public only and no row under private only", async ({
    page,
    baseURL,
  }) => {
    const tasks = mixedTasks(unique("badges"));
    await routeTaskList(page, tasks.all);
    await openTaskBank(page, baseURL!);
    await expect(badges(page)).toHaveCount(tasks.publicTitles.length);

    await choose(page, "public");
    await expect(rows(page)).toHaveCount(tasks.publicTitles.length);
    await expect(badges(page)).toHaveCount(tasks.publicTitles.length);

    await choose(page, "private");
    await expect(rows(page)).toHaveCount(tasks.privateTitles.length);
    await expect(badges(page)).toHaveCount(0);
  });

  test("shows the empty state when the filter matches nothing and restores the rows (known quirk?)", async ({
    page,
    baseURL,
  }) => {
    const tasks = [
      stubTask(unique("only private one"), false),
      stubTask(unique("only private two"), false),
    ];
    await routeTaskList(page, tasks);
    await openTaskBank(page, baseURL!);
    await expect(titles(page)).toHaveCount(2);

    await choose(page, "public");

    // Quirk: the wording says that there are no tasks at all, though two exist.
    await expect(page.getByTestId("empty-state-content")).toHaveText(
      emptyListText,
    );
    await expect(titles(page)).toHaveCount(0);
    await expect(trigger(page)).toHaveText(filterLabels.public);
    await openMenu(page);
    await item(page, "all").click();
    await expect(titles(page)).toHaveText(tasks.map((task) => task.title));
    await expect(page.getByTestId("empty-state-content")).toHaveCount(0);
  });

  test("shows the filter and the empty state when there is no task at all", async ({
    page,
    baseURL,
  }) => {
    await routeTaskList(page, []);

    await openTaskBank(page, baseURL!);

    await expect(trigger(page)).toHaveText(filterLabels.all);
    await expect(page.getByTestId("empty-state-content")).toHaveText(
      emptyListText,
    );

    await choose(page, "public");

    await expect(trigger(page)).toHaveText(filterLabels.public);
    await expect(page.getByTestId("empty-state-content")).toHaveText(
      emptyListText,
    );
  });

  test("can be operated with the keyboard and keeps the choice on escape", async ({
    page,
    baseURL,
  }) => {
    const tasks = mixedTasks(unique("keys"));
    await routeTaskList(page, tasks.all);
    await openTaskBank(page, baseURL!);

    await trigger(page).focus();
    await page.keyboard.press("Enter");
    await expect(item(page, "all")).toBeVisible();
    await expect(menu(page)).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(item(page, "public")).toHaveAttribute("data-highlighted", "");
    await page.keyboard.press("Enter");

    await expect(trigger(page)).toHaveText(filterLabels.public);
    await expect(titles(page)).toHaveText(tasks.publicTitles);
    await expect(item(page, "public")).toBeHidden();

    await trigger(page).focus();
    await page.keyboard.press("Enter");
    await expect(menu(page)).toBeFocused();
    await expect(item(page, "all")).toHaveAttribute("data-highlighted", "");
    await page.keyboard.press("ArrowDown");
    await expect(item(page, "public")).toHaveAttribute("data-highlighted", "");
    await page.keyboard.press("ArrowDown");
    await expect(item(page, "private")).toHaveAttribute("data-highlighted", "");
    await page.keyboard.press("Escape");

    await expect(item(page, "all")).toBeHidden();
    await expect(trigger(page)).toHaveText(filterLabels.public);
    await expect(titles(page)).toHaveText(tasks.publicTitles);
  });

  test("closes on escape and on a click outside and keeps the current choice", async ({
    page,
    baseURL,
  }) => {
    const tasks = mixedTasks(unique("close"));
    await routeTaskList(page, tasks.all);
    await openTaskBank(page, baseURL!);
    await choose(page, "public");
    await expect(titles(page)).toHaveText(tasks.publicTitles);

    await openMenu(page);
    await page.keyboard.press("Escape");
    await expect(item(page, "all")).toBeHidden();
    await expect(trigger(page)).toHaveText(filterLabels.public);
    await expect(titles(page)).toHaveText(tasks.publicTitles);

    await openMenu(page);
    await afterNextFrames(page);
    await page.mouse.click(2, 2);
    await expect(item(page, "all")).toBeHidden();
    await expect(trigger(page)).toHaveText(filterLabels.public);
    await expect(titles(page)).toHaveText(tasks.publicTitles);
  });

  test("shows a chevron which follows the state of the menu", async ({
    page,
    baseURL,
  }) => {
    await routeTaskList(page, mixedTasks(unique("chevron")).all);
    await openTaskBank(page, baseURL!);
    const icon = trigger(page).locator("svg");
    const closed = await icon.innerHTML();

    await openMenu(page);

    await expect(trigger(page)).toHaveAttribute("data-state", "open");
    await expect.poll(() => icon.innerHTML()).not.toBe(closed);

    await page.keyboard.press("Escape");

    await expect(trigger(page)).toHaveAttribute("data-state", "closed");
    await expect.poll(() => icon.innerHTML()).toBe(closed);
  });

  test("names the trigger by its value only and shows no label of what is filtered (known quirk?)", async ({
    page,
    baseURL,
  }) => {
    await routeTaskList(page, mixedTasks(unique("label")).all);
    await openTaskBank(page, baseURL!);

    // Quirk: the message "Filter by visibility" exists but is never shown.
    await expect(trigger(page)).toHaveAccessibleName(filterLabels.all);
    await expect(trigger(page)).not.toHaveAttribute("aria-label", /.+/);
    await expect(trigger(page)).not.toHaveAttribute("title", /.+/);
    await expect(page.getByText("Filter by visibility")).toHaveCount(0);
    await expect(page.getByLabel("Filter by visibility")).toHaveCount(0);
  });
});
