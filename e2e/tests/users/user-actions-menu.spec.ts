import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  adminId,
  chooseFrench,
  cancelButton,
  confirmButton,
  createStoredAccount,
  deleteItem,
  modal,
  openMenu,
  openUserPage,
  tab,
  tokenItem,
  trigger,
} from "./user-actions-helpers";

test.describe("the Actions menu and the tab on /user/{id}/detail", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("offers deleting and the registration link for a user who has not signed in", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const user = await createStoredAccount(request, apiURL);
    expect(user.oidcSub).toBeNull();
    await openUserPage(page, baseURL!, user.id);
    await expect(trigger(page, user.id)).toHaveText("Actions");
    await expect(deleteItem(page, user.id)).toHaveCount(0);

    await openMenu(page, user.id);

    await expect(deleteItem(page, user.id)).toHaveText("Delete User");
    await expect(tokenItem(page, user.id)).toHaveText("Get registration link");
    await expect(modal(page)).toHaveCount(0);
  });

  test("offers only deleting for a user who has signed in", async ({
    page,
    baseURL,
  }) => {
    await openUserPage(page, baseURL!, adminId);

    await openMenu(page, adminId);

    await expect(deleteItem(page, adminId)).toHaveText("Delete User");
    await expect(tokenItem(page, adminId)).toHaveCount(0);
  });

  test("shows one tab, User Details, which is selected and leads to the detail page", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const user = await createStoredAccount(request, apiURL);
    await openUserPage(page, baseURL!, user.id);

    const detailsTab = tab(page, "User Details");

    await expect(page.getByRole("tab")).toHaveCount(1);
    await expect(detailsTab).toHaveAttribute("aria-selected", "true");
    await expect(page.locator(`a[href="/user/${user.id}/detail"]`)).toHaveText(
      "User Details",
    );
  });

  test("shows the same tab for a user who has signed in", async ({
    page,
    baseURL,
  }) => {
    await openUserPage(page, baseURL!, adminId);

    await expect(page.getByRole("tab")).toHaveCount(1);
    await expect(tab(page, "User Details")).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  test("follows the language of the header in the menu, the question and the tab", async ({
    page,
    baseURL,
    request,
    apiURL,
  }) => {
    const user = await createStoredAccount(request, apiURL);
    await openUserPage(page, baseURL!, user.id);
    await chooseFrench(page);

    await expect(trigger(page, user.id)).toHaveText("Actions");
    await expect(tab(page, "Détails de l'utilisateur")).toHaveCount(1);
    await openMenu(page, user.id);
    await expect(deleteItem(page, user.id)).toHaveText(
      "Supprimer l'utilisateur",
    );
    await expect(tokenItem(page, user.id)).toHaveText(
      "Obtenir le lien d'inscription",
    );
    await deleteItem(page, user.id).click();

    await expect(modal(page)).toBeVisible();
    await expect(modal(page).getByRole("heading")).toHaveText(
      "Supprimer l'utilisateur",
    );
    await expect(modal(page)).toContainText(
      "Êtes-vous sûr ? Cette action ne peut pas être annulée ensuite.",
    );
    await expect(confirmButton(page)).toHaveText("Supprimer l'utilisateur");
    await expect(cancelButton(page)).toHaveCount(0);
    await expect(
      modal(page).getByRole("button", { name: "Annuler", exact: true }),
    ).toBeVisible();
  });
});
