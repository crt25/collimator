import { useAdminUser } from "../../authentication-helpers";
import { expect, test } from "../../helpers";
import {
  chooseFrench,
  leaveModal,
  openFromList,
  uniqueName,
} from "./unsaved-changes-guard-helpers";

test.describe("the question of the guard", () => {
  test.beforeEach(async ({ context }) => {
    await useAdminUser(context);
  });

  test("is asked in the language of the header", async ({ page, baseURL }) => {
    const form = await openFromList(page, baseURL!);
    await chooseFrench(page);
    await form.inputs.className.fill(uniqueName());

    await page.getByRole("link", { name: "Classes", exact: true }).click();

    await expect(leaveModal(page).getByRole("heading")).toHaveText(
      "Attention : vous pourriez perdre votre travail !",
    );
    await expect(leaveModal(page)).toContainText(
      "Vous êtes sur le point de quitter sans enregistrer vos modifications.",
    );
    await expect(leaveModal(page).getByTestId("confirm-button")).toHaveText(
      "Oui, quitter sans sauvegarder",
    );
  });
});
